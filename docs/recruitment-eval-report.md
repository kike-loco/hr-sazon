# Recruitment eval report

Run dir: `.temp/recruitment-eval/fixture-run` (fixture tree; corrida real in-process sin humanize LLM).

| Ronda | Casos | Inappropriate | % | Fixes aplicados |
|-------|-------|---------------|---|-----------------|
| 1 | 200 | 0 | 0.0% | single-token `firstName`, `awaiting=missing` en extract, juez anti-loop afinado |

## Violation types (ronda 1)

Ninguna tras fixes (antes del fix de juez, el tipo `repeated_question_no_progress` marcaba falsos positivos en saludo + estatus con gaps).

## Ejemplo screenshot (path sintético)

1. `hola` → pide nombre  
2. `¿cómo va mi proceso?` → sigue en gap (no `status_ok` con perfil vacío)  
3. `Enrique` → confirma extract + pide **apellido** (`firstName=Enrique`)  

Script: `node --experimental-strip-types scripts/recruitment-eval/verify-screenshot.mjs`

## Pipeline LLM (FreeLLMAPI)

- Modelo pedido: `auto:smart` → en catálogo actual cae a **`auto:max`** con aviso explícito (`scripts/recruitment-eval/llm.mjs`).
- Orquestación: `node scripts/recruitment-eval/run-eval-loop.mjs --dir .temp/recruitment-eval/<run-id>`
- Fixture rápido: `--fixture` (árbol local sin API)
- Fases: `generate-tree.mjs` → `preflight.mjs` → `diversity-sample.mjs` → `simulate-turn.mjs` → juez reglas + `llm-judge.mjs`