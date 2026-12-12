# Prod live — https://hr-sazon.raggen.ai/

Fecha: 2026-12-12 (inbound complex graph + WA cadence)

## Estado: **UP**

| Check | Resultado (probed) |
|-------|-----------|
| `/lg/ok` + Origin Studio | 200, `Access-Control-Allow-Origin: https://smith.langchain.com` |
| Assistants | `graph_id: inbound` |
| Studio graph nodes | Visible (`ingest`…`finalize`, confirm/humanize/ai_scan/cadence) |
| Studio UI | https://smith.langchain.com/studio/?baseUrl=https://hr-sazon.raggen.ai/lg |
| `/graph` sin sesión | 307 → `/login` |

## Matriz inbound (probed)

| ID | Resultado | Snippet observado |
|----|-----------|-------------------|
| V1 local | PASS | greet/ask nombre; `thinkMs` ≤ 30s |
| V1 prod `/turn` | PASS | `confirmStage=ask` · `¿me pasas tu nombre?` · think=5309 |
| V2–V3,V6–V8 local | PASS | confirm extract / status_ok / ask / refuse |
| V4 | PASS | `Job.requiredFields` + jobs UI checkboxes (first/last locked) |
| V5 local+prod | PASS | `req_delta` · `acabo de darme cuenta… pide tu CV` |
| V7 | PASS | uncheck licencia → no pide licencia |
| V8 prod | PASS | `refuse` safe phrase |
| V9 deploy | PASS | compose rebuild web/langgraph/wa; `/lg/ok` 200; nodes listed |
| cadence | PASS | `thinkMs` ∈ [2s,30s]; bridge `/presence` composing/paused |

## Notas

- Auto-reply WA on: `receiveWhatsAppMessage` usa `/turn` + `bridgeSendWithCadence` (think → composing ~4s → paused → send).
- `seenRequiredFields` vacío = primer contacto (sin copy de delta); snapshot al finalize.
- Host `:4111` = litiger-mastra. HR Agent: `127.0.0.1:4113→4111`, Caddy `/lg*`.
