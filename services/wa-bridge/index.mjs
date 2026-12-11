import { mkdirSync } from "node:fs";
import { SessionManager } from "./session-manager.mjs";
import { createBridgeServer, createInboundHook } from "./server.mjs";

const authDir = process.env.WA_AUTH_DIR ?? "./data/wa-auth";
const port = Number(process.env.PORT ?? 8080);
const inbound = process.env.WEB_INBOUND_URL ?? "http://127.0.0.1:3010/api/wa/inbound";
const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
const maxSessions = Number(process.env.WA_MAX_SESSIONS ?? 20);

if (!token) {
  console.warn("WHATSAPP_BRIDGE_TOKEN is empty — all authenticated routes will return 401");
}

mkdirSync(authDir, { recursive: true });

const manager = new SessionManager({
  authRoot: authDir,
  maxSessions,
  hooks: {
    onInbound: createInboundHook(inbound, token),
  },
});

createBridgeServer({ manager, token, port });
console.log(`wa-bridge listening on :${port} (maxSessions=${maxSessions})`);

/** Baileys noise/crypto bugs can throw outside async handlers and kill Node. Exit so Docker restarts. */
function fatal(kind, error) {
  console.error(kind, error);
  // Flush logs, then exit — compose `restart: unless-stopped` brings the bridge back.
  setTimeout(() => process.exit(1), 50).unref?.();
}

process.on("uncaughtException", (error) => fatal("uncaughtException", error));
process.on("unhandledRejection", (error) => fatal("unhandledRejection", error));
