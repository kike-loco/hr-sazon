# HR-Sazón — screening de repartidores

Nuria filtra candidatos a reparto para Grupo Sazón (45 locales, España y México). El modelo redacta. El código decide la columna, el descarte y el puntaje.

El orquestador de turnos es **LangGraph** (servicio `langgraph`). Las APIs de producto viven en **FastAPI** (`services/api`) con rewrite desde Next. La decisión de contratar o descartar no la toma el modelo.

## Cómo correrlo

```bash
npm install
# Env: Vercel is the source of truth (kike-loco/hr-sazon). See docs/vercel-env.md
vercel link --yes --project hr-sazon --scope kike-loco
vercel env pull .env.local --yes
npm test
npm run test:contracts -w @sazon/web
npm run dev
```

El tablero entra con Google (proyecto Firebase `hr-challenge-hr`, marca **HR-Sazón**). El chat está en `/chat`. `/graph` abre **LangGraph Studio** contra el Agent Server (`LANGGRAPH_PUBLIC_URL`). Invitar añade un teléfono en Sourcing; **Crear candidato** da de alta sin WhatsApp.

En local, el botón de Google habla con el emulador de Auth (solo el puerto 9099). Producción no define esas variables y sigue con el proyecto real:

```bash
docker compose up auth
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
npm run dev
```

Abre http://127.0.0.1:3010/login y pulsa Continuar con Google. El emulador muestra un selector de cuenta falso.

Compose (`name: Sazon-HR`):

| Servicio | container_name | Puerto host | Rol |
| --- | --- | --- | --- |
| `auth` | `sazon-hr-auth` | 9099 | Firebase Auth emulator |
| `dgraph` | `sazon-hr-dgraph` | 8080 / 9080 | Alpha con ACL |
| `langgraph` | `sazon-hr-langgraph` | 4111 | LangGraph / turnos |
| `api` | `sazon-hr-api` | 8020 | FastAPI |
| `web` | **`Sazon-HR`** | 3010 | Next.js UI (+ rewrite a API) |
| `wa` | `sazon-hr-wa` | 8088 | sesión viva WhatsApp Web (Baileys) |

```bash
scripts/docker-pull.sh
docker compose up --build
```

`scripts/docker-pull.sh` baja las imágenes pinneadas: `dgraph/dgraph:v24.1.0`, `node:22-bookworm-slim` y `python:3.12-slim`. Dgraph no se versiona como tarball.

Prod: `https://hr-sazon.raggen.ai` — ver `docs/deploy.md`.

## Qué hay

- `packages/screening` — reglas, guards, cadencia y el corpus.
- `services/agent` — LangGraph (`langgraph` en Compose): el mismo turno, puerto 4111.
- `services/api` — FastAPI (`api`): candidates, invite, perfil, jobs, prefills, chat.
- `apps/web` — kanban, chat, ficha por `?t=`, grafo y shell Next.
- `services/wa-bridge` — Baileys (`wa`): sesión WA Web; no se commitea.
- `services/auth-emulator` — Auth local en 9099.
- `services/dgraph-acl-init` — schema + usuarios/grupos ACL.

## Decisiones

- Knockouts y el enlace salen de plantillas. Un typo o un mensaje borrado no los toca.
- El tablero no es anónimo. La ficha del candidato sí, y solo con el token.
- `/graph` redirige a **https** `smith.langchain.com/studio/?baseUrl=https://hr-sazon.raggen.ai/lg` (no uses `http://`).
- Primera conexión en Studio: *Configure connection* → *Advanced Settings* → permitir el dominio `hr-sazon.raggen.ai`.
- Opcional: `LANGSMITH_API_KEY` en el `.env` del host (compose → `langgraph`) para el historial de runs de LangSmith.
- Colores de status: naranja → amarillo → verde (`hired`); `rejected` rojo; `on_hold` purple.

## Después

Fase 2 (WhatsApp Business): `docs/fase2-wa-business.md`. Auth de recruiters de verdad, un vendor de ATS, y voz. El diseño del ATS está en `docs/ats.md`. El proceso está en `docs/proceso.md`.
