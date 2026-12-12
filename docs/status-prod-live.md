# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-12 (WA audio STT + confirm_audio)

## Estado: **UP** (re-probed)

| Check | Resultado (probed) |
|-------|-----------|
| `/lg/ok` | **200** + Studio CORS |
| Agent `/health` | `{"ok":true,"engine":"langgraph","api":2024}` |
| web + wa recreate | `transcribe-audio.ts` + `audio-confirm.ts` in web; `downloadInboundAudio` in wa |
| `/api/wa/inbound` sin auth | **401** (esperado) |
| Audio flow | Bridge PTT → STT → `pendingAudioTranscript` → confirm copy → sí aplica grafo |

## Audio / Whisper

- Local: `WHISPER_BIN` / Homebrew `whisper` → `.temp/whisper/`
- Prod: `WHISPER_HTTP_URL` + `WHISPER_FORCE_HTTP=1` (compose.prod); set URL/key in host `.env`
- Confirm: `te escuché así: «…». ¿está bien o me lo corriges?`

## Notas

- Host `:4111` = litiger-mastra. HR Agent: `127.0.0.1:4113→4111`, Caddy `/lg*`.
