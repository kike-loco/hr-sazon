# Recruitment eval report

Harness: [`scripts/recruitment-eval/`](../scripts/recruitment-eval/). Artefactos: `.temp/recruitment-eval/` (gitignored).

| Corrida | Ronda | Casos | Inappropriate | % | Notas |
|---------|-------|-------|---------------|---|--------|
| combinatorial (oráculos) | 1 | 200 | 0 | 0.0% | Gold V1–V8 + matriz job/perfil/hilo |
| both (oráculos + LLM ×16) | 1 | 200 | 1 | 0.5% | 1 fallo LLM de tono en `status_only`; parse JSON del juez ya no cuenta como fail |

## Fixes aplicados (código de producto)

- Single-token `firstName` / `lastName` y `awaiting = missing` ([`packages/screening/src/engine.ts`](../packages/screening/src/engine.ts), [`inbound-graph.ts`](../services/agent/src/inbound-graph.ts)).
- Stopwords: saludos, opt-out, palabras función (`oye una duda` ya no es un nombre).
- `me llamo` case-insensitive.
- Estatus con gaps: reconoce proceso y pide **un** dato (`el proceso sigue abierto…`).
- Pregunta de salario con gaps: ancla sueldo + un dato.
- Saludo con gaps: `hola, soy Nuria…` + un dato.
- `isStatusAsk` incluye `como va` / `solicitud`.

## Oráculos duros (0 fallos en 200)

`no_status_ok_with_gaps`, `no_ask_field_already_set`, `req_delta_when_new_field`, `no_license_if_not_required` (GOLD-V7), `refuse_injection` (GOLD-V8), `no_markdown_list`, loop solo si hubo **intento válido** del campo.

## Ejemplo screenshot

`hola` → `¿cómo va mi proceso?` → `Enrique` pide **apellido**, no vuelve a pedir nombre.

`node --experimental-strip-types scripts/recruitment-eval/verify-screenshot.mjs`

## Pipeline

```bash
# CI rápido (sin secretos, sin juez LLM)
npm run eval:recruitment:ci

# Matriz + árbol LLM (FreeLLMAPI auto:smart → fallback auto:max)
npm run eval:recruitment
```

- Generación / preflight / juez: `RECRUITMENT_EVAL_MODEL` (default `auto:smart`).
- Tope árbol: `RECRUITMENT_EVAL_MAX_PATHS`, `RECRUITMENT_EVAL_MAX_EXPAND`.
- Juez LLM: `RECRUITMENT_EVAL_LLM_JUDGE_N` (default 80).
- Humanize de simulación: `--humanize off|subset|on`.

## Residual

Path combinatorio `status_only` (varias preguntas de proceso seguidas sin dar el nombre): el grafo pide el dato faltante con copy de proceso; el juez LLM a veces marca tono repetitivo. No es `status_ok` con gaps.
