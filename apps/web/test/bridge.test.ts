/**
 * WhatsApp bridge client: unreachable hosts must report bridge:false (no infinite QR wait).
 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { bridgeHealth, bridgeQr } from "../lib/bridge.ts";

const originalFetch = globalThis.fetch;
const originalUrl = process.env.WHATSAPP_BRIDGE_URL;
const originalToken = process.env.WHATSAPP_BRIDGE_TOKEN;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.WHATSAPP_BRIDGE_URL;
  else process.env.WHATSAPP_BRIDGE_URL = originalUrl;
  if (originalToken === undefined) delete process.env.WHATSAPP_BRIDGE_TOKEN;
  else process.env.WHATSAPP_BRIDGE_TOKEN = originalToken;
});

test("bridgeHealth: missing URL → bridge false", async () => {
  delete process.env.WHATSAPP_BRIDGE_URL;
  const status = await bridgeHealth("uid_test");
  assert.deepEqual(status, { ready: false, bridge: false, pairing: "unconfigured" });
});

test("bridgeHealth: fetch failures → unreachable, not bridge:true", async () => {
  process.env.WHATSAPP_BRIDGE_URL = "http://wa:8080";
  process.env.WHATSAPP_BRIDGE_TOKEN = "secret";
  globalThis.fetch = (async () => {
    throw new Error("ECONNREFUSED");
  }) as typeof fetch;

  const status = await bridgeHealth("uid_abc-1");
  assert.equal(status.bridge, false);
  assert.equal(status.ready, false);
  assert.equal(status.pairing, "unreachable");
});

test("bridgeHealth: qr.json ok returns payload-safe fields", async () => {
  process.env.WHATSAPP_BRIDGE_URL = "http://wa:8080";
  process.env.WHATSAPP_BRIDGE_TOKEN = "secret";
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        ready: false,
        pairing: "needed",
        qr: true,
        payload: "2@" + "x".repeat(40),
        dataUrl: "data:image/png;base64,abc",
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;

  const status = await bridgeHealth("uid_abc-1");
  assert.equal(status.bridge, true);
  assert.equal(status.qr, true);
  assert.equal(status.payload?.startsWith("2@"), true);
  assert.equal(status.dataUrl?.startsWith("data:image/"), true);
});

test("bridgeQr: non-png / errors → null", async () => {
  process.env.WHATSAPP_BRIDGE_URL = "http://wa:8080";
  process.env.WHATSAPP_BRIDGE_TOKEN = "secret";
  globalThis.fetch = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  assert.equal(await bridgeQr("uid_abc-1"), null);
});
