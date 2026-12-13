#!/usr/bin/env node
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SECRETS = join(homedir(), ".cursor/skills/freellmapi/secrets.env");
const DEFAULT_URL = "https://api.litiger.ai/freellm/v1/chat/completions";

function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

const fileEnv = parseEnvFile(SECRETS);
const evalModelRequested = process.env.RECRUITMENT_EVAL_MODEL || "auto:smart";
let evalModelResolved = evalModelRequested;
export const evalModel = () => evalModelResolved;

export function evalChatUrl() {
  return (
    process.env.OPENROUTER_BASE_URL
    || process.env.FREELLMAPI_BASE_URL
    || DEFAULT_URL
  ).replace(/\/$/, "");
}

export function evalApiKey() {
  return (
    process.env.FREELLMAPI_UNIFIED_KEY
    || process.env.OPENROUTER_API_KEY
    || fileEnv.FREELLMAPI_UNIFIED_KEY
    || fileEnv.OPENROUTER_API_KEY
    || ""
  );
}

function originFromChatUrl(url) {
  return url.replace(/\/v1\/chat\/completions\/?$/i, "").replace(/\/$/, "");
}

export async function smokeEvalLlm() {
  const key = evalApiKey();
  if (!key) {
    throw new Error("FREELLMAPI_UNIFIED_KEY missing (set env or ~/.cursor/skills/freellmapi/secrets.env)");
  }
  const origin = originFromChatUrl(evalChatUrl());
  const ping = await fetch(`${origin}/api/ping`, { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
  if (!ping?.ok) {
    console.warn("ping: unverified (continuing)");
  }
  const modelsUrl = `${origin}/v1/models`;
  const modelsRes = await fetch(modelsUrl, { headers: { Authorization: `Bearer ${key}` } });
  if (modelsRes.ok) {
    const body = await modelsRes.json();
    const ids = (body.data ?? body.models ?? []).map((m) => m.id ?? m);
    if (ids.length && !ids.includes(evalModelResolved)) {
      if (evalModelRequested === "auto:smart" && ids.includes("auto:max")) {
        console.warn("* auto:smart not in catalog; eval LLM using auto:max");
        evalModelResolved = "auto:max";
      } else {
        throw new Error(
          `Model ${evalModelRequested} not in catalog (${ids.slice(0, 8).join(", ")}…)`,
        );
      }
    }
  }
  const probe = await chatCompletion({
    messages: [{ role: "user", content: "ok" }],
    max_tokens: 16,
    temperature: 0,
  });
  if (!probe?.choices?.[0]?.message?.content) {
    throw new Error("eval LLM smoke: empty completion");
  }
  return probe;
}

export async function chatCompletion(body, { retries = 2 } = {}) {
  const key = evalApiKey();
  const url = evalChatUrl().includes("/chat/completions") ? evalChatUrl() : `${evalChatUrl()}/v1/chat/completions`;
  let lastErr;
  for (let i = 0; i <= retries; i += 1) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: evalModelResolved,
          stream: false,
          ...body,
        }),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 400)}`);
      return JSON.parse(text);
    } catch (error) {
      lastErr = error;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

export function parseJsonLoose(raw) {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  let candidate = fence ? fence[1].trim() : trimmed;
  candidate = candidate.replace(/,\s*([}\]])/g, "$1");
  const objStart = candidate.indexOf("{");
  const arrStart = candidate.indexOf("[");
  const start = objStart === -1 ? arrStart : arrStart === -1 ? objStart : Math.min(objStart, arrStart);
  if (start < 0) throw new Error(`no json in: ${candidate.slice(0, 120)}`);
  const closer = candidate[start] === "[" ? "]" : "}";
  const end = candidate.lastIndexOf(closer);
  if (end <= start) throw new Error("unbalanced json");
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    const repaired = candidate.slice(start, end + 1).replace(/[\u201c\u201d]/g, '"');
    return JSON.parse(repaired);
  }
}