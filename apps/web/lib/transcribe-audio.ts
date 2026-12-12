import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

export type InboundAudioPayload = {
  base64: string;
  mime: string;
  seconds?: number;
};

export type TranscribeInput = {
  bytes: Buffer;
  mime: string;
  language?: string;
};

const STT_FAIL_ES =
  "no pude escuchar bien el audio, ¿me lo escribes o me mandas otra nota?";

export function sttFailReply(): string {
  return STT_FAIL_ES;
}

function extForMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("mp4") || m.includes("m4a")) return "m4a";
  if (m.includes("wav")) return "wav";
  if (m.includes("webm")) return "webm";
  return "ogg";
}

function whisperOutDir(): string {
  const root = process.env.WHISPER_OUT_DIR?.trim()
    || join(process.cwd(), ".temp", "whisper");
  mkdirSync(root, { recursive: true });
  return root;
}

async function runWhisperCli(filePath: string, language: string): Promise<string> {
  const bin = process.env.WHISPER_BIN?.trim() || "whisper";
  const outDir = whisperOutDir();
  const model = process.env.WHISPER_MODEL?.trim() || "base";
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      bin,
      [
        filePath,
        "--model", model,
        "--language", language,
        "--task", "transcribe",
        "--output_dir", outDir,
        "--output_format", "txt",
        "--verbose", "False",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let err = "";
    child.stderr?.on("data", (chunk: Buffer) => {
      err += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err.trim() || `whisper_exit_${code}`));
    });
  });
  const stem = basename(filePath).replace(/\.[^.]+$/, "");
  const txtPath = join(outDir, `${stem}.txt`);
  if (!existsSync(txtPath)) throw new Error("whisper_no_txt");
  return readFileSync(txtPath, "utf8").trim();
}

async function runWhisperHttp(bytes: Buffer, mime: string, language: string): Promise<string> {
  const url = process.env.WHISPER_HTTP_URL?.trim();
  if (!url) throw new Error("whisper_http_unconfigured");
  const key =
    process.env.WHISPER_API_KEY?.trim()
    || process.env.FREELLMAPI_UNIFIED_KEY?.trim()
    || process.env.OPENROUTER_API_KEY?.trim()
    || "";
  const ext = extForMime(mime);
  const form = new FormData();
  // Node 22 FormData accepts Blob/File; Uint8Array keeps TS happy without DOM File ctor.
  const blob = new Blob([new Uint8Array(bytes)], { type: mime || "audio/ogg" });
  form.append("file", blob, `note.${ext}`);
  form.append("model", process.env.WHISPER_HTTP_MODEL?.trim() || "whisper-1");
  form.append("language", language);
  form.append("response_format", "json");
  const response = await fetch(url, {
    method: "POST",
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: form,
    signal: AbortSignal.timeout(90_000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`whisper_http_${response.status}:${detail.slice(0, 200)}`);
  }
  const body = (await response.json()) as { text?: string };
  const text = body.text?.trim() ?? "";
  if (!text) throw new Error("whisper_http_empty");
  return text;
}

function whisperBinAvailable(): boolean {
  // Prefer explicit env; otherwise try PATH via which-less spawn (local Mac).
  if (process.env.WHISPER_FORCE_HTTP === "1") return false;
  if (process.env.WHISPER_BIN?.trim()) return true;
  // In Docker/prod default to HTTP when configured.
  if (process.env.WHISPER_HTTP_URL?.trim() && process.env.NODE_ENV === "production") {
    return false;
  }
  return Boolean(process.env.WHISPER_PREFER_CLI !== "0");
}

/** Transcribe audio bytes to plain text (es by default). */
export async function transcribeAudio(input: TranscribeInput): Promise<string> {
  const language = input.language || process.env.WHISPER_LANGUAGE?.trim() || "es";
  if (!input.bytes?.length) throw new Error("empty_audio");

  if (whisperBinAvailable() && !process.env.WHISPER_HTTP_URL?.trim()?.startsWith("force:")) {
    try {
      const dir = join(tmpdir(), "hr-whisper");
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `${randomBytes(8).toString("hex")}.${extForMime(input.mime)}`);
      writeFileSync(file, input.bytes);
      const text = await runWhisperCli(file, language);
      if (text) return text;
    } catch (error) {
      // Fall through to HTTP if configured.
      if (!process.env.WHISPER_HTTP_URL?.trim()) throw error;
      console.error(JSON.stringify({
        type: "stt.cli_failed",
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  if (process.env.WHISPER_HTTP_URL?.trim()) {
    return runWhisperHttp(input.bytes, input.mime, language);
  }
  throw new Error("whisper_unconfigured");
}

export async function transcribeInboundAudio(
  audio: InboundAudioPayload,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  try {
    const bytes = Buffer.from(audio.base64, "base64");
    const text = await transcribeAudio({ bytes, mime: audio.mime });
    if (!text.trim()) return { ok: false, error: "empty_transcript" };
    return { ok: true, text: text.trim() };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
