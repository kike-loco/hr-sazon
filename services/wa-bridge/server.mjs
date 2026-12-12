import { createServer } from "node:http";
import { SessionManager } from "./session-manager.mjs";
import { safeSessionId } from "./normalize-phone.mjs";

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
    req.on("error", reject);
  });
}

function pathOnly(url) {
  return (url ?? "/").split("?")[0];
}

/**
 * @param {object} opts
 * @param {SessionManager} opts.manager
 * @param {string} opts.token
 * @param {number} opts.port
 * @param {string} [opts.host]
 */
export function createBridgeServer({ manager, token, port, host = "0.0.0.0" }) {
  function authorized(req) {
    if (!token) return false;
    return req.headers.authorization === `Bearer ${token}`;
  }

  function rejectAuth(res) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "auth" }));
  }

  const server = createServer(async (req, res) => {
    const path = pathOnly(req.url);

    if (path === "/live") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    if (!authorized(req)) {
      rejectAuth(res);
      return;
    }

    if (path === "/health" && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, sessions: manager.list() }));
      return;
    }

    const sessionMatch = path.match(
      /^\/sessions\/([^/]+)(?:\/(status|qr|qr\.json|pair|conversations|send|presence|logout))?$/,
    );
    if (!sessionMatch) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
      return;
    }

    const recruiterId = safeSessionId(decodeURIComponent(sessionMatch[1]));
    if (!recruiterId) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "bad_session_id" }));
      return;
    }

    const action = sessionMatch[2] ?? "status";

    try {
      if (action === "status" && req.method === "GET") {
        manager.ensure(recruiterId);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(manager.status(recruiterId)));
        return;
      }

      if (action === "qr" && req.method === "GET") {
        const { status, body } = await manager.qrPng(recruiterId);
        if (status === 204 || status === 404) {
          res.writeHead(status);
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
        res.end(body);
        return;
      }

      if (action === "qr.json" && req.method === "GET") {
        const payload = await manager.qrJson(recruiterId);
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        res.end(JSON.stringify(payload));
        return;
      }

      if (action === "pair" && req.method === "GET") {
        const payload = await manager.qrJson(recruiterId);
        const img = payload.dataUrl
          ? `<img src="${payload.dataUrl}" alt="QR WhatsApp"/>`
          : `<p>${payload.ready ? "Sesión ya vinculada." : "Generando QR… recarga en unos segundos."}</p>`;
        const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"/><meta http-equiv="refresh" content="8"/>
<title>Vincular WhatsApp — ${recruiterId}</title>
<style>body{font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;background:#0b1220;color:#e8eefc}
img{background:#fff;padding:12px;border-radius:12px;max-width:320px}p{opacity:.8;max-width:28rem;text-align:center}</style></head>
<body><div style="text-align:center">
<h1>Escanear con WhatsApp</h1>
<p>Dispositivos vinculados → Vincular un dispositivo</p>
${img}
</div></body></html>`;
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
        res.end(html);
        return;
      }

      if (action === "conversations" && req.method === "GET") {
        const status = manager.status(recruiterId);
        manager.ensure(recruiterId);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ...status, chats: manager.conversations(recruiterId) }));
        return;
      }

      if (action === "send" && req.method === "POST") {
        const body = await readBody(req);
        const text = body.body ?? body.text;
        const result = await manager.send(recruiterId, body.to, text);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (action === "presence" && req.method === "POST") {
        const body = await readBody(req);
        const state = body.state ?? body.presence ?? "composing";
        const result = await manager.presence(recruiterId, body.to, state);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      if (action === "logout" && req.method === "POST") {
        const status = await manager.logout(recruiterId);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(status));
        return;
      }

      res.writeHead(405, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "method" }));
    } catch (error) {
      const code = error?.code;
      if (code === "max_sessions") {
        res.writeHead(503, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "max_sessions" }));
        return;
      }
      if (code === "not_ready") {
        res.writeHead(503, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "not_ready", ready: false }));
        return;
      }
      if (code === "bad_request") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "bad_request" }));
        return;
      }
      if (code === "not_whatsapp") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "not_whatsapp" }));
        return;
      }
      console.error(error);
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "server" }));
    }
  });

  server.listen(port, host);
  return server;
}

export function createInboundHook(inboundUrl, token) {
  return async (recruiterId, from, text, audio = null) => {
    if (!inboundUrl) return {};
    const payload = { recruiterId, from, text: text ?? "" };
    if (audio?.base64 && audio?.mime) {
      payload.audio = {
        base64: audio.base64,
        mime: audio.mime,
        ...(audio.seconds != null ? { seconds: audio.seconds } : {}),
      };
    }
    const response = await fetch(inboundUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) return {};
    return (await response.json()) ?? {};
  };
}
