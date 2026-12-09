import { createServer } from "node:http";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const port = Number(process.env.E2E_WA_MOCK_PORT ?? 18088);

const server = createServer((req, res) => {
  const path = req.url?.split("?")[0];
  if (path === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ready: false }));
    return;
  }
  if (path === "/qr") {
    res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    res.end(png);
    return;
  }
  if (path === "/conversations") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ chats: [] }));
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