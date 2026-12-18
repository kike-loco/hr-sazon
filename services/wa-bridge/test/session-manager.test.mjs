import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import { test, after } from "node:test";
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { SessionManager, isAuthCorruptionError } from "../session-manager.mjs";
import { createBridgeServer } from "../server.mjs";
import { normalizeDigits, safeSessionId } from "../normalize-phone.mjs";

test("isAuthCorruptionError detects Baileys crypto failures", () => {
  assert.equal(isAuthCorruptionError(new Error("Unsupported state or unable to authenticate data")), true);
  assert.equal(isAuthCorruptionError(new Error("Bad MAC")), true);
  assert.equal(isAuthCorruptionError(new Error("Timed Out")), false);
});

test("normalizeDigits applies Mexico 521 mobile prefix", () => {
  assert.equal(normalizeDigits("+52 55 1234 5678"), "5215512345678");
  assert.equal(normalizeDigits("5215512345678"), "5215512345678");
  assert.equal(normalizeDigits("+34 600 111 222"), "34600111222");
  assert.equal(normalizeDigits("+1 415 555 0100"), "14155550100");
});

test("safeSessionId rejects unsafe ids", () => {
  assert.equal(safeSessionId("user_abc-1"), "user_abc-1");
  assert.equal(safeSessionId("../etc"), null);
  assert.equal(safeSessionId("ab"), null);
});

function mockSocketFactory() {
  /** @type {Map<string, EventEmitter & { sendMessage: Function, user?: any }>} */
  const sockets = new Map();
  return {
    sockets,
    async createSocket({ recruiterId }) {
      const ev = new EventEmitter();
      const socket = Object.assign(ev, {
        ev,
        user: null,
        async sendMessage(jid, content) {
          return { key: { id: `msg-${recruiterId}-${jid}`, remoteJid: jid }, content };
        },
        async sendPresenceUpdate() {},
        async end() {},
      });
      sockets.set(recruiterId, socket);
      // Defer until after SessionManager attaches listeners.
      setTimeout(() => {
        ev.emit("connection.update", { qr: `qr-for-${recruiterId}` });
      }, 0);
      return { socket };
    },
  };
}

test("sessions are isolated for QR and send", async () => {
  const root = mkdtempSync(join(tmpdir(), "wa-sess-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const factory = mockSocketFactory();
  const inbound = [];
  const manager = new SessionManager({
    authRoot: root,
    maxSessions: 5,
    hooks: {
      createSocket: factory.createSocket,
      onInbound: async (recruiterId, from, text) => {
        inbound.push({ recruiterId, from, text });
        return { reply: `echo:${text}` };
      },
    },
  });

  manager.ensure("recA");
  manager.ensure("recB");
  await new Promise((r) => setTimeout(r, 20));

  const qrA = await manager.qrJson("recA");
  const qrB = await manager.qrJson("recB");
  assert.equal(qrA.qr, true);
  assert.equal(qrB.qr, true);
  assert.notEqual(qrA.dataUrl, qrB.dataUrl);

  factory.sockets.get("recA").ev.emit("connection.update", { connection: "open" });
  factory.sockets.get("recA").user = { id: "521111111111:0" };
  assert.equal(manager.status("recA").ready, true);
  assert.equal(manager.status("recB").ready, false);

  const sent = await manager.send("recA", "521222222222", "hola");
  assert.equal(sent.ok, true);

  await assert.rejects(() => manager.send("recB", "521222222222", "hola"), (err) => err.code === "not_ready");

  factory.sockets.get("recA").ev.emit("messages.upsert", {
    type: "notify",
    messages: [
      {
        key: { remoteJid: "521333333333@s.whatsapp.net", fromMe: false },
        message: { conversation: "candidato" },
        pushName: "Candi",
      },
    ],
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(inbound.length, 1);
  assert.equal(inbound[0].recruiterId, "recA");
  assert.equal(inbound[0].from, "521333333333");

  // LID remoteJid must resolve via senderPn — never treat LID digits as a phone.
  factory.sockets.get("recA").ev.emit("messages.upsert", {
    type: "notify",
    messages: [
      {
        key: {
          remoteJid: "50839578255488@lid",
          fromMe: false,
          senderPn: "5215546900690@s.whatsapp.net",
        },
        message: { conversation: "hola lid" },
        pushName: "LidUser",
      },
    ],
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(inbound.length, 2);
  assert.equal(inbound[1].from, "5215546900690");
});

test("createInboundHook posts audio payload when present", async () => {
  const { createInboundHook } = await import("../server.mjs");
  /** @type {any} */
  let posted = null;
  const original = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    posted = JSON.parse(String(init?.body ?? "{}"));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const hook = createInboundHook("http://web/api/wa/inbound", "tok");
    await hook("rec1", "5215512345678", "", {
      base64: Buffer.from("ogg").toString("base64"),
      mime: "audio/ogg; codecs=opus",
      seconds: 3,
    });
    assert.equal(posted.recruiterId, "rec1");
    assert.equal(posted.from, "5215512345678");
    assert.equal(posted.text, "");
    assert.equal(posted.audio.mime.includes("ogg"), true);
    assert.equal(posted.audio.seconds, 3);
  } finally {
    globalThis.fetch = original;
  }
});

test("HTTP requires bearer and scopes by session id", async () => {
  const root = mkdtempSync(join(tmpdir(), "wa-http-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const factory = mockSocketFactory();
  const manager = new SessionManager({
    authRoot: root,
    hooks: { createSocket: factory.createSocket },
  });
  const server = createBridgeServer({ manager, token: "secret", port: 0, host: "127.0.0.1" });
  after(() => new Promise((resolve) => server.close(resolve)));
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  const live = await fetch(`http://127.0.0.1:${port}/live`);
  assert.equal(live.status, 200);

  const denied = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(denied.status, 401);

  const health = await fetch(`http://127.0.0.1:${port}/health`, {
    headers: { authorization: "Bearer secret" },
  });
  assert.equal(health.status, 200);

  const status = await fetch(`http://127.0.0.1:${port}/sessions/alice/status`, {
    headers: { authorization: "Bearer secret" },
  });
  assert.equal(status.status, 200);
  await new Promise((r) => setTimeout(r, 20));
  const qr = await fetch(`http://127.0.0.1:${port}/sessions/alice/qr`, {
    headers: { authorization: "Bearer secret" },
  });
  assert.equal(qr.status, 200);
  assert.equal(qr.headers.get("content-type"), "image/png");

  const badId = await fetch(`http://127.0.0.1:${port}/sessions/ab/status`, {
    headers: { authorization: "Bearer secret" },
  });
  assert.equal(badId.status, 400);
});

test("start failure schedules a retry instead of staying idle forever", async () => {
  const root = mkdtempSync(join(tmpdir(), "wa-retry-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  let attempts = 0;
  const manager = new SessionManager({
    authRoot: root,
    hooks: {
      async createSocket() {
        attempts += 1;
        if (attempts === 1) throw new Error("boom");
        const ev = new EventEmitter();
        const socket = Object.assign(ev, {
          ev,
          user: null,
          async sendMessage() {
            return { key: { id: "ok" } };
          },
          async end() {},
        });
        setTimeout(() => {
          ev.emit("connection.update", { qr: "2@" + "y".repeat(40) });
        }, 0);
        return { socket };
      },
    },
  });

  manager.ensure("retry-me");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(attempts, 1);
  assert.equal(manager.status("retry-me").pairing, "idle");

  await new Promise((r) => setTimeout(r, 2200));
  assert.ok(attempts >= 2);
  const qr = await manager.qrJson("retry-me");
  assert.equal(qr.qr, true);
});

test("clearAllAuth removes recruiter creds on disk", () => {
  const root = mkdtempSync(join(tmpdir(), "wa-clear-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const sessionDir = join(root, "rec-crypto");
  mkdirSync(sessionDir, { recursive: true });
  writeFileSync(join(sessionDir, "creds.json"), "{}");
  const manager = new SessionManager({ authRoot: root });
  manager.clearAllAuth();
  assert.equal(existsSync(join(sessionDir, "creds.json")), false);
});

test("auth corruption path clears session and retries with backoff", async () => {
  const root = mkdtempSync(join(tmpdir(), "wa-corrupt-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  let attempts = 0;
  const manager = new SessionManager({
    authRoot: root,
    hooks: {
      async createSocket({ authDir }) {
        attempts += 1;
        writeFileSync(join(authDir, "creds.json"), JSON.stringify({ attempt: attempts }));
        if (attempts === 1) {
          throw new Error("Unsupported state or unable to authenticate data");
        }
        const ev = new EventEmitter();
        const socket = Object.assign(ev, {
          ev,
          user: null,
          async sendMessage() {
            return { key: { id: "ok" } };
          },
          async end() {},
        });
        setTimeout(() => {
          ev.emit("connection.update", { qr: "2@" + "z".repeat(40) });
        }, 0);
        return { socket };
      },
    },
  });

  manager.ensure("corrupt-me");
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(attempts, 1);
  assert.equal(existsSync(join(root, "corrupt-me", "creds.json")), false);

  await new Promise((r) => setTimeout(r, 2500));
  assert.ok(attempts >= 2);
  const qr = await manager.qrJson("corrupt-me");
  assert.equal(qr.qr, true);
});

test("515 pairing restart keeps creds and ignores follow-up 401", async () => {
  const root = mkdtempSync(join(tmpdir(), "wa-515-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  /** @type {Array<EventEmitter & { end: Function }>} */
  const sockets = [];
  let attempts = 0;
  const manager = new SessionManager({
    authRoot: root,
    hooks: {
      async createSocket({ authDir, recruiterId }) {
        attempts += 1;
        mkdirSync(authDir, { recursive: true });
        writeFileSync(join(authDir, "creds.json"), JSON.stringify({ me: null, attempt: attempts }));
        const ev = new EventEmitter();
        const socket = Object.assign(ev, {
          ev,
          user: null,
          async sendMessage() {
            return { key: { id: "ok" } };
          },
          async end() {},
        });
        sockets.push(socket);
        setTimeout(() => {
          if (attempts === 1) {
            ev.emit("connection.update", { qr: `qr-${recruiterId}` });
          } else {
            socket.user = { id: "5215511111111:0" };
            ev.emit("connection.update", { connection: "open" });
          }
        }, 0);
        return { socket };
      },
    },
  });

  manager.ensure("pair-me");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(manager.status("pair-me").pairing, "needed");
  assert.equal(existsSync(join(root, "pair-me", "creds.json")), true);

  // Simulate scan: Baileys stream 515 then a spurious 401 on the dying socket.
  const boom515 = Object.assign(new Error("restart"), { output: { statusCode: 515 } });
  const boom401 = Object.assign(new Error("logged out"), { output: { statusCode: 401 } });
  sockets[0].ev.emit("connection.update", { connection: "close", lastDisconnect: { error: boom515 } });
  sockets[0].ev.emit("connection.update", { connection: "close", lastDisconnect: { error: boom401 } });

  assert.equal(existsSync(join(root, "pair-me", "creds.json")), true, "401 must not wipe pairing creds");
  assert.equal(manager.sessions.get("pair-me").awaitingPairingRestart, true);

  await new Promise((r) => setTimeout(r, 2200));
  assert.ok(attempts >= 2, "must reconnect quickly after 515");
  assert.equal(manager.status("pair-me").ready, true);
  assert.equal(manager.sessions.get("pair-me").awaitingPairingRestart, false);
  assert.equal(existsSync(join(root, "pair-me", "creds.json")), true);
});

test("logout clears only one session auth dir readiness", async () => {
  const root = mkdtempSync(join(tmpdir(), "wa-out-"));
  after(() => rmSync(root, { recursive: true, force: true }));
  const factory = mockSocketFactory();
  const manager = new SessionManager({
    authRoot: root,
    hooks: { createSocket: factory.createSocket },
  });
  manager.ensure("keep");
  manager.ensure("drop");
  await new Promise((r) => setTimeout(r, 20));
  factory.sockets.get("keep").ev.emit("connection.update", { connection: "open" });
  factory.sockets.get("drop").ev.emit("connection.update", { connection: "open" });
  assert.equal(manager.status("keep").ready, true);
  assert.equal(manager.status("drop").ready, true);
  await manager.logout("drop");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(manager.status("keep").ready, true);
  assert.equal(manager.status("drop").ready, false);
});
