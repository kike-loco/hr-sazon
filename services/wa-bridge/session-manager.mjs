import { mkdirSync, existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import { normalizeDigits, toJid } from "./normalize-phone.mjs";

const MIN_RESTART_MS = 2_000;
const MAX_RESTART_MS = 60_000;
/** After this many consecutive auth/crypto failures, wipe session creds and force a fresh QR. */
const AUTH_CORRUPTION_CLEAR_AFTER = 2;

/**
 * Baileys noise-handler / libsignal failures that leave creds unusable.
 * @param {unknown} error
 */
export function isAuthCorruptionError(error) {
  const message = String(error?.message ?? error ?? "");
  return /unable to authenticate data|unsupported state|bad mac|invalid mac|session error|no session record|failed to decrypt/i.test(
    message,
  );
}

/**
 * @typedef {{ base64: string, mime: string, seconds?: number }} InboundAudio
 * @typedef {object} SessionHooks
 * @property {(recruiterId: string, from: string, text: string, audio?: InboundAudio|null) => Promise<{ reply?: string, revoke?: string }>} [onInbound]
 * @property {(opts: { authDir: string, recruiterId: string }) => Promise<{ socket: any, version?: number[] }>} [createSocket]
 */

export class SessionManager {
  /**
   * @param {object} opts
   * @param {string} opts.authRoot
   * @param {number} [opts.maxSessions]
   * @param {SessionHooks} [opts.hooks]
   */
  constructor({ authRoot, maxSessions = 20, hooks = {} }) {
    this.authRoot = authRoot;
    this.maxSessions = maxSessions;
    this.hooks = hooks;
    /** @type {Map<string, any>} */
    this.sessions = new Map();
    mkdirSync(authRoot, { recursive: true });
  }

  sessionDir(recruiterId) {
    return join(this.authRoot, recruiterId);
  }

  list() {
    return [...this.sessions.entries()].map(([id, session]) => ({
      id,
      ready: session.ready,
      pairing: session.ready ? "connected" : session.qr ? "needed" : session.starting ? "connecting" : "idle",
      phone: session.phone ?? null,
    }));
  }

  status(recruiterId) {
    const session = this.sessions.get(recruiterId);
    if (!session) {
      return { ready: false, pairing: "idle", phone: null };
    }
    return {
      ready: session.ready,
      pairing: session.ready ? "connected" : session.qr ? "needed" : session.starting ? "connecting" : "idle",
      phone: session.phone ?? null,
    };
  }

  ensure(recruiterId) {
    let session = this.sessions.get(recruiterId);
    if (session) return session;
    if (this.sessions.size >= this.maxSessions) {
      const error = new Error("max_sessions");
      error.code = "max_sessions";
      throw error;
    }
    session = {
      id: recruiterId,
      socket: null,
      ready: false,
      starting: false,
      qr: null,
      phone: null,
      /** True between Baileys 515 (restartRequired) and the follow-up open — do not wipe auth. */
      awaitingPairingRestart: false,
      /** @type {Map<string, string>} LID digits → PN digits */
      lidToPn: new Map(),
      chats: new Map(),
      restartTimer: null,
      generation: 0,
      failStreak: 0,
      authFailStreak: 0,
    };
    this.sessions.set(recruiterId, session);
    void this.start(recruiterId);
    return session;
  }

  async disposeSocket(session) {
    if (session.restartTimer) {
      clearTimeout(session.restartTimer);
      session.restartTimer = null;
    }
    const socket = session.socket;
    session.socket = null;
    if (!socket) return;
    try {
      socket.ev?.removeAllListeners?.();
    } catch {
      /* ignore */
    }
    try {
      await socket.end?.(undefined);
    } catch {
      /* ignore */
    }
  }

  rememberLidMapping(session, lid, pn) {
    if (!session.lidToPn) session.lidToPn = new Map();
    const lidDigits = normalizeDigits(String(lid ?? "").split("@")[0]);
    const pnDigits = normalizeDigits(String(pn ?? "").split("@")[0]);
    if (!lidDigits || !pnDigits || lidDigits === pnDigits) return;
    session.lidToPn.set(lidDigits, pnDigits);
  }

  /** Prefer real phone digits over WhatsApp LID ids. */
  resolveInboundPhone(session, message) {
    if (!session.lidToPn) session.lidToPn = new Map();
    const remote = String(message?.key?.remoteJid ?? "");
    const senderPn = message?.key?.senderPn;
    if (senderPn) {
      const pn = normalizeDigits(String(senderPn).split("@")[0]);
      if (remote.endsWith("@lid") && pn) this.rememberLidMapping(session, remote, pn);
      return pn;
    }
    if (remote.endsWith("@s.whatsapp.net")) {
      return normalizeDigits(remote.split("@")[0]);
    }
    if (remote.endsWith("@lid")) {
      const lidDigits = normalizeDigits(remote.split("@")[0]);
      return session.lidToPn.get(lidDigits) || "";
    }
    return normalizeDigits(remote.split("@")[0]);
  }

  remember(session, jid, text, fromMe, name) {
    if (!jid || jid.endsWith("@g.us") || !text) return;
    const id = jid.split("@")[0];
    const row = session.chats.get(id) ?? { id, name: name || id, messages: [] };
    if (name) row.name = name;
    row.messages.push({ fromMe: Boolean(fromMe), text: String(text), at: new Date().toISOString() });
    if (row.messages.length > 80) row.messages.shift();
    session.chats.set(id, row);
  }

  conversations(recruiterId) {
    const session = this.ensure(recruiterId);
    return [...session.chats.values()].map((row) => ({
      id: row.id,
      name: row.name,
      last: row.messages.at(-1)?.text ?? "",
      messages: row.messages,
    }));
  }

  async qrPng(recruiterId) {
    const session = this.ensure(recruiterId);
    if (session.ready) return { status: 204, body: null };
    if (session.qr) {
      const png = await QRCode.toBuffer(session.qr, { type: "png", margin: 1, width: 360 });
      return { status: 200, body: png };
    }
    const file = join(this.sessionDir(recruiterId), "qr.png");
    if (existsSync(file)) {
      return { status: 200, body: readFileSync(file) };
    }
    return { status: 404, body: null };
  }

  async qrJson(recruiterId) {
    const session = this.ensure(recruiterId);
    const status = this.status(recruiterId);
    const pairingNeeded = Boolean(session.qr && !session.ready);
    let dataUrl = null;
    if (pairingNeeded) {
      dataUrl = await QRCode.toDataURL(session.qr, { margin: 2, width: 320, errorCorrectionLevel: "M" });
    }
    return {
      ...status,
      qr: pairingNeeded,
      /** Baileys pairing payload — client must render as QR image, never as plain text. */
      payload: pairingNeeded ? String(session.qr) : null,
      dataUrl,
    };
  }

  clearAuth(recruiterId) {
    const dir = this.sessionDir(recruiterId);
    mkdirSync(dir, { recursive: true });
    for (const name of readdirSync(dir)) {
      rmSync(join(dir, name), { recursive: true, force: true });
    }
  }

  /** True when multi-file auth has a creds.json (pairing or linked). */
  hasSavedCreds(recruiterId) {
    return existsSync(join(this.sessionDir(recruiterId), "creds.json"));
  }

  /** Wipe every recruiter auth dir (used before process exit on fatal crypto corruption). */
  clearAllAuth() {
    mkdirSync(this.authRoot, { recursive: true });
    for (const name of readdirSync(this.authRoot)) {
      rmSync(join(this.authRoot, name), { recursive: true, force: true });
    }
    for (const session of this.sessions.values()) {
      session.ready = false;
      session.starting = false;
      session.qr = null;
      session.phone = null;
      session.failStreak = 0;
      session.authFailStreak = 0;
      session.chats?.clear?.();
    }
    console.warn("cleared all wa auth dirs under", this.authRoot);
  }

  /**
   * Drop corrupted creds for one session so the next start emits a fresh QR.
   * @param {string} recruiterId
   * @param {unknown} [reason]
   */
  recoverCorruptedAuth(recruiterId, reason) {
    console.error("wa auth corruption — clearing session", recruiterId, reason?.message ?? reason ?? "");
    this.clearAuth(recruiterId);
    const session = this.sessions.get(recruiterId);
    if (!session) return;
    session.ready = false;
    session.starting = false;
    session.qr = null;
    session.phone = null;
    session.awaitingPairingRestart = false;
    session.authFailStreak = 0;
    session.failStreak = 0;
  }

  async logout(recruiterId) {
    const session = this.sessions.get(recruiterId);
    if (session?.restartTimer) clearTimeout(session.restartTimer);
    try {
      await session?.socket?.end?.(undefined);
    } catch {
      /* ignore */
    }
    this.clearAuth(recruiterId);
    if (session) {
      session.socket = null;
      session.ready = false;
      session.starting = false;
      session.qr = null;
      session.phone = null;
      session.awaitingPairingRestart = false;
      session.chats.clear();
    } else {
      this.ensure(recruiterId);
    }
    const live = this.sessions.get(recruiterId);
    if (live) void this.start(recruiterId);
    return this.status(recruiterId);
  }

  /**
   * Resolve a phone/JID to the best Baileys target (prefer LID when available).
   * @param {any} session
   * @param {string} to
   * @param {string} recruiterId
   */
  async resolveTarget(session, to, recruiterId) {
    const jid = toJid(to);
    if (!jid) {
      const error = new Error("bad_request");
      error.code = "bad_request";
      throw error;
    }
    const digits = normalizeDigits(to);
    let target = jid;
    try {
      const checked = await session.socket.onWhatsApp(digits);
      console.log("onWhatsApp", recruiterId, digits, JSON.stringify(checked));
      const hit = Array.isArray(checked) ? checked.find((item) => item?.exists) : null;
      if (hit?.lid && hit?.jid) this.rememberLidMapping(session, hit.lid, hit.jid);
      if (hit?.lid) target = hit.lid;
      else if (hit?.jid) target = hit.jid;
      else if (Array.isArray(checked) && checked.length && checked.every((item) => item && item.exists === false)) {
        const error = new Error("not_whatsapp");
        error.code = "not_whatsapp";
        throw error;
      }
    } catch (error) {
      if (error?.code === "not_whatsapp") throw error;
      console.warn("onWhatsApp failed", recruiterId, digits, error?.message ?? error);
    }
    return { digits, jid, target };
  }

  /**
   * @param {string} recruiterId
   * @param {string} to
   * @param {"composing"|"paused"|"available"|"unavailable"} state
   */
  async presence(recruiterId, to, state = "composing") {
    const session = this.ensure(recruiterId);
    if (!session.ready || !session.socket) {
      const error = new Error("not_ready");
      error.code = "not_ready";
      throw error;
    }
    const allowed = new Set(["composing", "paused", "available", "unavailable"]);
    const presenceState = allowed.has(state) ? state : "composing";
    const { target } = await this.resolveTarget(session, to, recruiterId);
    try {
      await session.socket.presenceSubscribe(target);
      await session.socket.sendPresenceUpdate(presenceState, target);
    } catch (error) {
      console.warn("wa presence failed", recruiterId, error?.message ?? error);
      return { ok: false, state: presenceState };
    }
    return { ok: true, state: presenceState };
  }

  /**
   * Download a WA voice note / audio attachment for inbound STT.
   * @param {any} session
   * @param {any} message
   * @param {any} audioMsg
   * @returns {Promise<InboundAudio>}
   */
  async downloadInboundAudio(session, message, audioMsg) {
    if (!session.socket) {
      const error = new Error("not_ready");
      error.code = "not_ready";
      throw error;
    }
    const buffer = await downloadMediaMessage(
      message,
      "buffer",
      {},
      {
        logger: pino({ level: "silent" }),
        reuploadRequest: session.socket.updateMediaMessage?.bind(session.socket),
      },
    );
    const bytes = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer ?? []);
    if (!bytes.length) {
      const error = new Error("empty_audio");
      error.code = "empty_audio";
      throw error;
    }
    // Cap ~2.5MB raw to keep inbound JSON sane.
    if (bytes.length > 2_500_000) {
      const error = new Error("audio_too_large");
      error.code = "audio_too_large";
      throw error;
    }
    const mime = String(audioMsg.mimetype || "audio/ogg; codecs=opus");
    const seconds = Number(audioMsg.seconds);
    return {
      base64: bytes.toString("base64"),
      mime,
      ...(Number.isFinite(seconds) && seconds > 0 ? { seconds } : {}),
    };
  }

  async send(recruiterId, to, text) {
    const session = this.ensure(recruiterId);
    if (!session.ready || !session.socket) {
      const error = new Error("not_ready");
      error.code = "not_ready";
      throw error;
    }
    const body = String(text ?? "").trim();
    if (!body) {
      const error = new Error("bad_request");
      error.code = "bad_request";
      throw error;
    }
    const { digits, jid, target } = await this.resolveTarget(session, to, recruiterId);
    console.log("wa send attempt", recruiterId, { digits, jid, target });
    try {
      const result = await session.socket.sendMessage(target, { text: body });
      this.remember(session, target, body, true);
      return { ok: true, id: result?.key?.id ?? null, sent: true };
    } catch (error) {
      // One retry after forcing a device-list refresh via presence.
      try {
        await session.socket.presenceSubscribe(target);
        await new Promise((resolve) => setTimeout(resolve, 500));
        const result = await session.socket.sendMessage(target, { text: body });
        this.remember(session, target, body, true);
        return { ok: true, id: result?.key?.id ?? null, sent: true };
      } catch (retryError) {
        console.error("wa send failed", recruiterId, { digits, target, err: error?.message, retry: retryError?.message });
        throw error;
      }
    }
  }

  /**
   * Exponential backoff between reconnects to avoid restart storms after flaky WA closes.
   * @param {string} recruiterId
   * @param {number} [baseMs]
   * @param {{ resetStreak?: boolean, authCorruption?: boolean }} [opts]
   */
  scheduleRestart(recruiterId, baseMs = 5_000, opts = {}) {
    const session = this.sessions.get(recruiterId);
    if (!session) return;
    if (opts.authCorruption) {
      session.authFailStreak = (session.authFailStreak ?? 0) + 1;
      if (session.authFailStreak >= AUTH_CORRUPTION_CLEAR_AFTER) {
        this.recoverCorruptedAuth(recruiterId, new Error("repeated auth/crypto failures"));
      }
    }
    if (opts.resetStreak) {
      session.failStreak = 0;
    } else {
      session.failStreak = Math.min((session.failStreak ?? 0) + 1, 8);
    }
    const streak = session.failStreak ?? 1;
    const delayMs = Math.min(
      MAX_RESTART_MS,
      Math.max(MIN_RESTART_MS, baseMs) * 2 ** Math.max(0, streak - 1),
    );
    if (session.restartTimer) clearTimeout(session.restartTimer);
    console.log("wa restart scheduled", recruiterId, { delayMs, streak, authFailStreak: session.authFailStreak ?? 0 });
    session.restartTimer = setTimeout(() => {
      void this.start(recruiterId);
    }, delayMs);
  }

  async resolveBaileysVersion() {
    try {
      const result = await Promise.race([
        fetchLatestBaileysVersion(),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error("version_timeout")), 15_000);
        }),
      ]);
      return result?.version;
    } catch (error) {
      console.warn("fetchLatestBaileysVersion failed; using Baileys default", error?.message ?? error);
      return undefined;
    }
  }

  async start(recruiterId) {
    const session = this.ensure(recruiterId);
    if (session.starting) return;
    session.starting = true;
    session.ready = false;
    await this.disposeSocket(session);
    const generation = (session.generation ?? 0) + 1;
    session.generation = generation;
    const authDir = this.sessionDir(recruiterId);
    mkdirSync(authDir, { recursive: true });

    const isStale = () => session.generation !== generation;

    try {
      if (this.hooks.createSocket) {
        const created = await this.hooks.createSocket({ authDir, recruiterId });
        if (isStale()) return;
        session.socket = created.socket;
      } else {
        const { state, saveCreds } = await useMultiFileAuthState(authDir);
        const version = await this.resolveBaileysVersion();
        if (isStale()) return;
        const socketOpts = {
          auth: state,
          logger: pino({ level: process.env.LOG_LEVEL ?? "warn" }),
          printQRInTerminal: false,
          syncFullHistory: false,
          markOnlineOnConnect: false,
          connectTimeoutMs: 60_000,
          keepAliveIntervalMs: 25_000,
        };
        if (version) socketOpts.version = version;
        session.socket = makeWASocket(socketOpts);
        // Persist pairing keys before the post-scan 515 restart; never fire-and-forget.
        session.socket.ev.on("creds.update", async () => {
          try {
            await saveCreds();
            console.log("wa creds saved", recruiterId);
          } catch (error) {
            console.error("wa creds save failed", recruiterId, error?.message ?? error);
          }
        });
      }

      const socket = session.socket;
      socket.ev.on("connection.update", async (update) => {
        if (isStale()) return;
        if (update.qr) {
          // Fresh QR means prior pairing restart (if any) did not complete.
          session.awaitingPairingRestart = false;
          session.qr = update.qr;
          session.ready = false;
          session.starting = false;
          try {
            await QRCode.toFile(join(authDir, "qr.png"), update.qr, { margin: 1, width: 360 });
          } catch (error) {
            console.error("qr write failed", recruiterId, error);
          }
          console.log("wa qr", recruiterId);
        }
        if (update.connection === "open") {
          session.ready = true;
          session.starting = false;
          session.qr = null;
          session.awaitingPairingRestart = false;
          session.failStreak = 0;
          session.authFailStreak = 0;
          session.phone = socket.user?.id?.split(":")[0] ?? socket.user?.id ?? null;
          console.log("wa open", recruiterId, session.phone ?? "");
        }
        if (update.connection === "close") {
          if (isStale()) return;
          session.ready = false;
          session.starting = false;
          const lastError = update.lastDisconnect?.error;
          const code = lastError?.output?.statusCode;
          console.log("wa closed", recruiterId, code ?? "unknown");
          const corruption = isAuthCorruptionError(lastError);
          const restartRequired = code === DisconnectReason.restartRequired;
          const loggedOut = code === DisconnectReason.loggedOut;

          // After QR scan Baileys closes with 515; creds are on disk — reconnect immediately.
          // A follow-up 401 on the dying stream must NOT wipe those pairing keys.
          if (restartRequired) {
            session.awaitingPairingRestart = true;
            console.log("wa pairing restart required", recruiterId, {
              hasCreds: this.hasSavedCreds(recruiterId),
            });
            this.scheduleRestart(recruiterId, 1_500, { resetStreak: true });
            return;
          }

          if (session.awaitingPairingRestart && !corruption) {
            console.warn("wa close while pairing restart — keeping auth", recruiterId, code ?? "unknown");
            this.scheduleRestart(recruiterId, 1_500, { resetStreak: true });
            return;
          }

          if (loggedOut || corruption) {
            session.qr = null;
            session.awaitingPairingRestart = false;
            this.clearAuth(recruiterId);
            if (corruption) session.authFailStreak = 0;
            this.scheduleRestart(recruiterId, 1_500, { authCorruption: corruption, resetStreak: true });
            return;
          }

          // QR idle timeouts (408) are normal before scan — do not explode backoff.
          const qrIdle =
            !this.hasSavedCreds(recruiterId) &&
            (code === DisconnectReason.connectionLost || code === DisconnectReason.timedOut || code === 408);
          this.scheduleRestart(recruiterId, qrIdle ? 3_000 : 5_000, {
            resetStreak: qrIdle,
            authCorruption: false,
          });
        }
      });

      // Surface decrypt/crypto throws that Baileys emits as 'error' without closing cleanly.
      socket.ev.on("error", (error) => {
        if (isStale()) return;
        console.error("wa socket error", recruiterId, error);
        if (isAuthCorruptionError(error)) {
          void this.disposeSocket(session).then(() => {
            this.recoverCorruptedAuth(recruiterId, error);
            this.scheduleRestart(recruiterId, 2_000, { authCorruption: true });
          });
        }
      });

      socket.ev.on("messages.upsert", async (event) => {
        if (isStale()) return;
        for (const message of event.messages) {
          const text = message.message?.conversation || message.message?.extendedTextMessage?.text;
          const phone = this.resolveInboundPhone(session, message);
          const label = text || (message.message?.audioMessage ? "[audio]" : "");
          this.remember(session, phone ? `${phone}@s.whatsapp.net` : message.key.remoteJid, label, message.key.fromMe, message.pushName);
        }
        if (event.type !== "notify" || !this.hooks.onInbound) return;
        for (const message of event.messages) {
          if (message.key.fromMe) continue;
          const text = message.message?.conversation || message.message?.extendedTextMessage?.text || "";
          const from = this.resolveInboundPhone(session, message);
          if (!from) {
            console.warn("inbound skipped (no phone for LID)", recruiterId, message.key?.remoteJid);
            continue;
          }
          let audio = null;
          const audioMsg = message.message?.audioMessage;
          if (audioMsg) {
            try {
              audio = await this.downloadInboundAudio(session, message, audioMsg);
            } catch (error) {
              console.error("audio download failed", recruiterId, error?.message ?? error);
            }
          }
          if (!String(text).trim() && !audio) continue;
          try {
            await this.hooks.onInbound(recruiterId, from, String(text), audio);
          } catch (error) {
            console.error("inbound failed", recruiterId, error);
          }
        }
      });
    } catch (error) {
      if (!isStale()) {
        session.starting = false;
        console.error("start failed", recruiterId, error);
        if (isAuthCorruptionError(error)) {
          this.recoverCorruptedAuth(recruiterId, error);
        }
        this.scheduleRestart(recruiterId, 2_000, { authCorruption: isAuthCorruptionError(error) });
      }
    }
  }
}
