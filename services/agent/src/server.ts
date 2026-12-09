import { createServer } from "node:http";
import { runTurn, type Candidate } from "@sazon/screening";

const port = Number(process.env.PORT ?? 4111);

createServer(async (req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.method === "POST" && req.url === "/turn") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      candidate: Candidate;
      text: string;
      now?: string;
      origin?: string;
    };
    const result = runTurn(body.candidate, body.text, body.now ? new Date(body.now) : new Date(), body.origin);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ candidate: result.candidate, cadence: result.cadence, trace: result.trace }));
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(port, "0.0.0.0");
