#!/usr/bin/env node
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const agentGraph = pathToFileURL(join(root, "services/agent/src/inbound-graph.ts")).href;
const runsUrl = pathToFileURL(join(root, "services/agent/src/runs.ts")).href;
const { runInboundMessage } = await import(agentGraph);
const { createRunId } = await import(runsUrl);

const base = {
  channel: "whatsapp",
  profile: { attempts: {} },
  requiredFields: ["firstName", "lastName"],
  seenRequiredFields: ["firstName", "lastName"],
  cadenceSalt: 42,
};

const s1 = await runInboundMessage({ ...base, text: "hola", runId: createRunId() });
let messages = [
  { role: "user", body: "hola", at: new Date().toISOString() },
  { role: "assistant", body: s1.reply ?? "", at: new Date().toISOString() },
];
const s2 = await runInboundMessage({
  ...base,
  text: "¿cómo va mi proceso?",
  runId: createRunId(),
  profile: s1.profile ?? base.profile,
  messages,
});
messages = [
  ...messages,
  { role: "user", body: "¿cómo va mi proceso?", at: new Date().toISOString() },
  { role: "assistant", body: s2.reply ?? "", at: new Date().toISOString() },
];
const s3 = await runInboundMessage({
  ...base,
  text: "Enrique",
  runId: createRunId(),
  profile: s2.profile ?? s1.profile ?? base.profile,
  messages,
});

assert.equal(s3.profile?.firstName, "Enrique", "firstName must be Enrique");
assert.match(s3.reply?.toLowerCase() ?? "", /apellido/);
assert.doesNotMatch(s3.reply?.toLowerCase() ?? "", /¿me pasas tu nombre\?/);
console.log("PASS screenshot E2E");