import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseRoute } from "../src/inbound-graph.ts";
import { appendNode, createRunId, finishRun, getRun, listRuns, startRun } from "../src/runs.ts";
import { freellmBaseUrl, fastModelId, smartModelId } from "../src/llm.ts";

test("chooseRoute sends short greetings to fast", () => {
  assert.equal(chooseRoute("hola"), "fast");
  assert.equal(chooseRoute("sí"), "fast");
});

test("chooseRoute sends complex salary asks to smart", () => {
  assert.equal(chooseRoute("¿cuál es tu expectativa salarial y por qué?"), "smart");
  assert.equal(chooseRoute("a".repeat(300)), "smart");
});

test("run store records node path", () => {
  const id = createRunId();
  startRun({ id, input: "hola" });
  appendNode(id, "ingest");
  appendNode(id, "route_complexity", "fast");
  appendNode(id, "llm_fast");
  appendNode(id, "finalize");
  finishRun(id, { route: "fast", model: "auto:fast", output: "ok" });
  const run = getRun(id);
  assert.ok(run);
  assert.equal(run?.route, "fast");
  assert.deepEqual(run?.nodes.map((n) => n.node), [
    "ingest",
    "route_complexity",
    "llm_fast",
    "finalize",
  ]);
  assert.ok(listRuns().some((item) => item.id === id));
});

test("freellm defaults point at fast/smart catalog ids", () => {
  assert.equal(fastModelId(), process.env.FREELLMAPI_MODEL_FAST || "auto:fast");
  assert.equal(smartModelId(), process.env.FREELLMAPI_MODEL_SMART || "auto:max");
  assert.match(freellmBaseUrl(), /\/v1$/);
});
