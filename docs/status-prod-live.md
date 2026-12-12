# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-12 (agent OOM recovery + re-greet >10h)

## Estado: **UP** (re-probed)

| Check | Resultado (probed) |
|-------|-----------|
| Causa caída | `ERR_WORKER_OUT_OF_MEMORY` (Studio schemas + 10 workers @ 384m) → container exited; `/lg` 502; WA sin reply |
| Fix runtime | workers=**2**, mem **768m**, `restart: unless-stopped`, API child auto-restart (no mata `/turn`) |
| WA fallback | Si agent falla/timeout/empty → `runTurn` local + send/outbox (ya no silencia) |
| Re-saludo | Silencio ≥**10h** → prefijo `hola de nuevo…` |
| `/lg/ok` + Origin Studio | **200**, `Access-Control-Allow-Origin: https://smith.langchain.com` |
| Agent `/health` | `{"ok":true,"engine":"langgraph","api":2024}` · logs `Starting 2 workers` |
| `/turn` smoke | `ask` · `¿me pasas tu nombre?` · think=3103 |
| Studio UI | https://smith.langchain.com/studio/?baseUrl=https://hr-sazon.raggen.ai/lg |

## Notas

- Host `:4111` = litiger-mastra. HR Agent: `127.0.0.1:4113→4111`, Caddy `/lg*`.
- Auto-reply WA: `receiveWhatsAppMessage` → `/turn` + `bridgeSendWithCadence`.
