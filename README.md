# Grupo Sazón — screening de repartidores

Nuria filtra candidatos a reparto para Grupo Sazón (45 locales, España y México). El modelo redacta. El código decide la columna, el descarte y el puntaje.

El enunciado pedía Python. El orquestador es Mastra, en TypeScript, porque el loop, los guards y la cadencia viven en un workflow que se puede mirar. La decisión de contratar o descartar no la toma el modelo.

## Cómo correrlo

```bash
npm install
npm test
npm run dev
```

El tablero entra con Google (proyecto Firebase `hr-challenge-hr`, marca HR-challenge). El chat está en `/chat`. El grafo congelado está en `/workflow`. Invitar crea un candidato con teléfono y le escribe por WhatsApp.

En local, el botón de Google habla con el emulador de Auth (solo el puerto 9099). Producción no define esas variables y sigue con el proyecto real:

```bash
docker compose up auth
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
npm run dev
```

Abre http://127.0.0.1:3010/login y pulsa Continuar con Google. El emulador muestra un selector de cuenta falso.

Con Docker Compose hay cinco servicios de producto:

| Servicio | Puerto host | Rol |
| --- | --- | --- |
| `auth` | 9099 | Firebase Auth emulator (compartido) |
| `dgraph` | 8080 / 9080 | Alpha con ACL |
| `mastra` | 4111 | workflows / turnos |
| `web` | 3010 | Next.js + `app/api/**` como microservicios |
| `wa` | 8088 | sesión viva WhatsApp Web (Baileys) |

Se hablan por DNS (`auth`, `dgraph`, `mastra`, `web`, `wa`). ACL + custom claims: `docs/acl.md`.

```bash
docker compose up --build
```

## Qué hay

- `packages/screening` — reglas, guards, cadencia y el corpus.
- `services/agent` — Mastra (`mastra` en Compose): el mismo turno, puerto 4111.
- `apps/web` — kanban, chat, ficha por `?t=`, grafo y APIs en `app/api/**`.
- `services/wa-bridge` — Baileys (`wa`): sesión WA Web; no se commitea.
- `services/auth-emulator` — Auth local en 9099.
- `services/dgraph-acl-init` — schema + usuarios/grupos ACL.

## Decisiones

- Knockouts y el enlace salen de plantillas. Un typo o un mensaje borrado no los toca.
- El tablero no es anónimo. La ficha del candidato sí, y solo con el token.
- `/workflow` no ejecuta nada. Un POST responde 405.

## Después

Auth de recruiters de verdad, un vendor de ATS, y voz. El diseño del ATS está en `docs/ats.md`. El proceso está en `docs/proceso.md`.
