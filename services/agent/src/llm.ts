import { ChatOpenAI } from "@langchain/openai";

function unifiedKey(): string {
  return (
    process.env.FREELLMAPI_UNIFIED_KEY
    || process.env.OPENROUTER_API_KEY
    || ""
  );
}

/** Normalize FreeLLMAPI / OpenRouter-style base to `…/v1` for ChatOpenAI. */
export function freellmBaseUrl(): string {
  const raw =
    process.env.OPENROUTER_BASE_URL
    || process.env.FREELLMAPI_BASE_URL
    || "https://api.litiger.ai/freellm/v1/chat/completions";
  return raw
    .replace(/\/chat\/completions\/?$/i, "")
    .replace(/\/$/, "");
}

export function fastModelId(): string {
  return process.env.FREELLMAPI_MODEL_FAST || "auto:fast";
}

export function smartModelId(): string {
  return process.env.FREELLMAPI_MODEL_SMART || "auto:max";
}

export function createFastLlm(): ChatOpenAI {
  return new ChatOpenAI({
    model: fastModelId(),
    apiKey: unifiedKey() || "missing-key",
    configuration: { baseURL: freellmBaseUrl() },
    temperature: 0.3,
    maxTokens: 512,
  });
}

export function createSmartLlm(): ChatOpenAI {
  return new ChatOpenAI({
    model: smartModelId(),
    apiKey: unifiedKey() || "missing-key",
    configuration: { baseURL: freellmBaseUrl() },
    temperature: 0.4,
    maxTokens: 1024,
    // FreeLLMAPI models that support reasoning pick this up when present.
    modelKwargs: { reasoning_effort: "medium" },
  });
}

export function llmConfigured(): boolean {
  return Boolean(unifiedKey());
}
