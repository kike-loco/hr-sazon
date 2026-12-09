import { createServer } from "node:http";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import makeWASocket, { DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";

const authDir = process.env.WA_AUTH_DIR ?? "./data/wa-auth";
const port = Number(process.env.PORT ?? 8080);
const inbound = process.env.WEB_INBOUND_URL ?? "http://127.0.0.1:3010/api/wa/inbound";
const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
mkdirSync(authDir, { recursive: true });

let socket = null;
let ready = false;
const chats = new Map();

function remember(jid, text, fromMe, name) {
  if (!jid || jid.endsWith("@g.us") || !text) return;
  const id = jid.split("@")[0];
  const row = chats.get(id) ?? { id, name: name || id, messages: [] };
  if (name) row.name = name;
  row.messages.push({ fromMe: Boolean(fromMe), text: String(text), at: new Date().toISOString() });
  if (row.messages.length > 80) row.messages.shift();
  chats.set(id, row);
}

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  const { version } = await fetchLatestBaileysVersion();
  socket = makeWASocket({ version, auth: state, logger: pino({ level: "warn" }) });
  socket.ev.on("creds.update", saveCreds);
  socket.ev.on("connection.update", async (update) => {
    console.log("wa", update.connection ?? "update", update.qr ? "qr" : "");
    if (update.qr) {
      await QRCode.toFile(`${authDir}/qr.png`, update.qr, { margin: 1, width: 360 });
      const drawn = await QRCode.toString(update.qr, { type: "terminal", small: true });
      console.log(drawn);
    }
    ready = Boolean(update.connection === "open");
    if (update.connection === "close") {
      const code = update.lastDisconnect?.error?.output?.statusCode;
      const reason = update.lastDisconnect?.error?.message ?? "";
      console.log("wa closed", code ?? "unknown", reason.slice(0, 160));
      if (code !== DisconnectReason.loggedOut) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        void start();
      }
    }
  });
  socket.ev.on("messages.upsert", async (event) => {
    for (const message of event.messages) {
      const text = message.message?.conversation || message.message?.extendedTextMessage?.text;
      remember(message.key.remoteJid, text, message.key.fromMe, message.pushName);
    }
    if (event.type !== "notify") return;
    for (const message of event.messages) {
      if (message.key.fromMe) continue;
      const text = message.message?.conversation || message.message?.extendedTextMessage?.text;
      const from = message.key.remoteJid?.split("@")[0];
      if (!text || !from) continue;
      const response = await fetch(inbound, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ from, text }),
      });
      const body = await response.json();
      if (body.revoke) {
        await socket.sendMessage(`${from}@s.whatsapp.net`, { text: body.revoke });
      }
      if (body.reply) {
        await socket.sendPresenceUpdate("composing", `${from}@s.whatsapp.net`);
        await socket.sendMessage(`${from}@s.whatsapp.net`, { text: body.reply });
        await socket.sendPresenceUpdate("paused", `${from}@s.whatsapp.net`);
      }
    }
  });
}

function authorized(req) {
  return !token || req.headers.authorization === `Bearer ${token}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString() || "{}"));
      } catch (error) {
        reject(error);
      }
    });
  });
}

createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ready }));
    return;
  }
  if (req.url === "/qr") {
    if (!authorized(req)) {
      res.writeHead(401);
      res.end();
      return;
    }
    const file = `${authDir}/qr.png`;
    if (ready || !existsSync(file)) {
      res.writeHead(ready ? 204 : 404);
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    res.end(readFileSync(file));
    return;
  }
  if (req.url === "/conversations") {
    if (!authorized(req)) {
      res.writeHead(401);
      res.end();
      return;
    }
    const list = [...chats.values()].map((row) => ({
      id: row.id,
      name: row.name,
      last: row.messages.at(-1)?.text ?? "",
      messages: row.messages,
    }));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ready, chats: list }));
    return;
  }
  if (req.method === "POST" && req.url === "/send") {
    if (!authorized(req)) {
      res.writeHead(401);
      res.end();
      return;
    }
    if (!ready || !socket) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ ready: false }));
      return;
    }
    const body = await readBody(req);
    const digits = String(body.to ?? "").replace(/\D/g, "");
    if (!digits || !body.text) {
      res.writeHead(400);
      res.end();
      return;
    }
    await socket.sendMessage(`${digits}@s.whatsapp.net`, { text: String(body.text) });
    remember(`${digits}@s.whatsapp.net`, String(body.text), true);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ sent: true }));
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(port, "0.0.0.0");

void start();
