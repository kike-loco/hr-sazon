import assert from "node:assert/strict";
import { test } from "node:test";
import { graphStudioUrl, isLocalGraphHost } from "../lib/graph-access.ts";

test("isLocalGraphHost treats loopback hosts as local", () => {
  assert.equal(isLocalGraphHost("127.0.0.1:3010"), true);
  assert.equal(isLocalGraphHost("localhost"), true);
  assert.equal(isLocalGraphHost("[::1]:3010"), true);
  assert.equal(isLocalGraphHost("hr-sazon.raggen.ai"), false);
});

test("graphStudioUrl never points LangSmith at a local agent", () => {
  const previousPublic = process.env.LANGGRAPH_PUBLIC_URL;
  const previousStudio = process.env.LANGGRAPH_STUDIO_URL;
  process.env.LANGGRAPH_PUBLIC_URL = "http://127.0.0.1:4111";
  process.env.LANGGRAPH_STUDIO_URL = "https://smith.langchain.com/studio";
  try {
    assert.equal(graphStudioUrl("127.0.0.1:3010"), null);
    assert.equal(graphStudioUrl("hr-sazon.raggen.ai"), null);
    process.env.LANGGRAPH_PUBLIC_URL = "https://hr-sazon.raggen.ai/lg";
    assert.equal(
      graphStudioUrl("hr-sazon.raggen.ai"),
      "https://smith.langchain.com/studio/?baseUrl=https%3A%2F%2Fhr-sazon.raggen.ai%2Flg",
    );
    assert.equal(graphStudioUrl("localhost:3010"), null);
  } finally {
    if (previousPublic === undefined) delete process.env.LANGGRAPH_PUBLIC_URL;
    else process.env.LANGGRAPH_PUBLIC_URL = previousPublic;
    if (previousStudio === undefined) delete process.env.LANGGRAPH_STUDIO_URL;
    else process.env.LANGGRAPH_STUDIO_URL = previousStudio;
  }
});
