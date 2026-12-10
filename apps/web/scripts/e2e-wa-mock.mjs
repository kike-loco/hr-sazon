import { createServer } from "node:http";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
  "base64",
);

const port = Number(process.env.E2E_WA_MOCK_PORT ?? 18088);
const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "local-wa-bridge";

function authorized(req) {
  return req.headers.authorization === `Bearer ${token}`;
}

const server = createServer((req, res) => {
  const path = req.url?.split("?")[0] ?? "";

  if (path === "/live") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (!authorized(req)) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "auth" }));
    return;
  }

  if (path === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, sessions: [] }));
    return;
  }

  const match = path.match(/^\/sessions\/([^/]+)(?:\/(status|qr|qr\.json|conversations|send))?$/);
  if (!match) {
    res.writeHead(404);
    res.end();
    return;
  }

  const action = match[2] ?? "status";
  if (action === "status" || action === "qr.json") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        ready: false,
        pairing: "needed",
        phone: null,
        qr: true,
        payload: "2@e2e-mock-payload,aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa,bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb,cccccccccccccccccccccccccccccccc",
        dataUrl: `data:image/png;base64,${png.toString("base64")}`,
      }),
    );
    return;
  }
  if (action === "qr") {
    res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    res.end(png);
    return;
  }
  if (action === "conversations") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ready: false, chats: [] }));
    return;
  }
  if (action === "send" && req.method === "POST") {
    res.writeHead(503, { "content-type": "application/json" });
    res.end(JSON.stringify({ ready: false }));
    return;
  }
  res.writeHead(404);
  res.end();
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(`e2e wa mock listening on 127.0.0.1:${port}\n`);
});

server.on("error", (error) => {
  if (error && typeof error === "object" && "code" in error && error.code === "EADDRINUSE") {
    process.stdout.write(`e2e wa mock already on 127.0.0.1:${port}\n`);
    return;
  }
  throw error;
});
