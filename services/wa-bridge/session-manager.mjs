import { mkdirSync, existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";
import { normalizeDigits, toJid } from "./normalize-phone.mjs";

/**
 * @typedef {object} SessionHooks
 * @property {(recruiterId: string, from: string, text: string) => Promise<{ reply?: string, revoke?: string }>} [onInbound]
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
      /** @type {Map<string, string>} LID digits → PN digits */
      lidToPn: new Map(),
      chats: new Map(),
      restartTimer: null,
      generation: 0,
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
      session.chats.clear();
    } else {
      this.ensure(recruiterId);
    }
    const live = this.sessions.get(recruiterId);
    if (live) void this.start(recruiterId);
    return this.status(recruiterId);
  }

  async send(recruiterId, to, text) {
    const session = this.ensure(recruiterId);
    if (!session.ready || !session.socket) {
      const error = new Error("not_ready");
      error.code = "not_ready";
      throw error;
    }
    const jid = toJid(to);
    const body = String(text ?? "").trim();
    if (!jid || !body) {
      const error = new Error("bad_request");
      error.code = "bad_request";
      throw error;
    }
    // Prefer the JID WhatsApp returns (may be LID / alternate) over a guessed @s.whatsapp.net.
    const digits = normalizeDigits(to);
    let target = jid;
    try {
      const checked = await session.socket.onWhatsApp(digits);
      console.log("onWhatsApp", recruiterId, digits, JSON.stringify(checked));
      const hit = Array.isArray(checked) ? checked.find((item) => item?.exists) : null;
      if (hit?.lid && hit?.jid) this.rememberLidMapping(session, hit.lid, hit.jid);
      // Prefer LID when WhatsApp returns one — PN @s.whatsapp.net often fails assertSessions on multi-device.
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

  scheduleRestart(recruiterId, delayMs = 5000) {
    const session = this.sessions.get(recruiterId);
    if (!session) return;
    if (session.restartTimer) clearTimeout(session.restartTimer);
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
        session.socket.ev.on("creds.update", saveCreds);
      }

      const socket = session.socket;
      socket.ev.on("connection.update", async (update) => {
        if (isStale()) return;
        if (update.qr) {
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
          session.phone = socket.user?.id?.split(":")[0] ?? socket.user?.id ?? null;
          console.log("wa open", recruiterId, session.phone ?? "");
        }
        if (update.connection === "close") {
          if (isStale()) return;
          session.ready = false;
          session.starting = false;
          const code = update.lastDisconnect?.error?.output?.statusCode;
          console.log("wa closed", recruiterId, code ?? "unknown");
          if (code === DisconnectReason.loggedOut) {
            session.qr = null;
            this.clearAuth(recruiterId);
          }
          this.scheduleRestart(recruiterId, code === DisconnectReason.loggedOut ? 1500 : 5000);
        }
      });

      socket.ev.on("messages.upsert", async (event) => {
        if (isStale()) return;
        for (const message of event.messages) {
          const text = message.message?.conversation || message.message?.extendedTextMessage?.text;
          const phone = this.resolveInboundPhone(session, message);
          this.remember(session, phone ? `${phone}@s.whatsapp.net` : message.key.remoteJid, text, message.key.fromMe, message.pushName);
        }
        if (event.type !== "notify" || !this.hooks.onInbound) return;
        for (const message of event.messages) {
          if (message.key.fromMe) continue;
          const text = message.message?.conversation || message.message?.extendedTextMessage?.text;
          const from = this.resolveInboundPhone(session, message);
          if (!text || !from) {
            if (text) console.warn("inbound skipped (no phone for LID)", recruiterId, message.key?.remoteJid);
            continue;
          }
          try {
            // Record only — never auto-reply on WhatsApp (recruiters write manually).
            await this.hooks.onInbound(recruiterId, from, String(text));
          } catch (error) {
            console.error("inbound failed", recruiterId, error);
          }
        }
      });
    } catch (error) {
      if (!isStale()) {
        session.starting = false;
        console.error("start failed", recruiterId, error);
        this.scheduleRestart(recruiterId, 2_000);
      }
    }
  }
}
