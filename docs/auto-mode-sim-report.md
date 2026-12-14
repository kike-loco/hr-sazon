# Auto Mode + simulación in-app (prod)

Fecha corrida: **2026-12-14T16:30:50Z**  
Host: `https://hr-sazon.raggen.ai`  
Canal: **A** (solo in-app / store; sin bridge WA)  
Tag notes: `auto-sim-2026-12`  
Persistencia: **sin delete** (seed y escenarios quedan en prod)

Verificación: scripts `scripts/auto-mode-sim/seed-prod.mjs` + `run-scenarios.mjs` contra API autenticada (sesión firmada). Sin UI Chrome. Sin mocks de agent/store (solo respuestas de candidato vía `POST .../in-app-message` y `auto-sim` para backdate/sweep).

## Resultado escenarios (7/7 pass)

| Escenario | candidateId | OK |
|-----------|-------------|----|
| happy | `81fcb0aa-5683-4b23-a705-a1df41f63eb7` | pass |
| refuse (2 reasks) | `53bb707a-1299-4665-a9a6-25e53c6585d6` | pass |
| silence 2h/5h → auto off | `d8318d7c-f8e8-4cfb-8344-7a39888fd29f` | pass |
| job change | `1e5a3b50-508a-4839-9b44-68126667b04b` | pass |
| hired other | `f9a074cf-aa05-459a-99c1-3a9120c74cd2` | pass |
| typo email confirm | `9080daff-b870-42b9-9712-674aad47c54c` | pass |
| PDF no-CV | `13dffe6a-5bc4-4868-98cf-ecfece8375a2` | pass |

- Refuse: `attempts.lastName=2`; copy reask + `entiendo… lo dejo pendiente`.
- Typo: `pendingSensitiveConfirm=persona@gmial.com`; reply pide confirmación; no guarda el typo.
- PDF: upload `error=content` / `not_cv_like`.
- Hired other: B → `rejected`, `autoMode=false`, mensaje posición no disponible.

## Seed (lote de esta corrida)

20 jobs + 20 candidatos. Manifest local (gitignored): `.temp/auto-mode-sim/seed.json`.

### Jobs

1. `c16dbd45-38f3-48fc-a5cc-f0ebec3364cc` — Rider CDMX Centro #1
2. `8032f3a4-399c-47b8-a201-0d4466ffe701` — Repartidor Moto Polanco #2
3. `2d60b535-5291-4d45-a7bd-3f6c842ae555` — Almacén Coyoacán #3
4. `15fec018-6457-4147-a4a5-38a32c629bd7` — Picker Dark Kitchen #4
5. `9f8036dc-ce44-4077-aea8-706f132b3618` — Rider Bicicleta Roma #5
6. `ff71c5f8-e9ba-43ad-be9a-f7bcfa073ca2` — Operador CEDIS Norte #6
7. `b34da973-4780-4906-8e65-95125eb41aa6` — Rider Express Sur #7
8. `1a539b48-adc5-43ff-a99c-13b9d0dbd424` — Ayudante General #8
9. `e2bd7b38-2da1-419e-af7e-d320b48f92cf` — Rider Nocturno #9
10. `831bf86b-5be2-4312-b7c4-ad7f7b8ca710` — Empaque Almacén #10
11. `b661d45c-08ea-4e76-b42c-8c3630115986` — Rider CDMX Centro #11
12. `77c2a046-7a90-423f-8eb0-349301c27acf` — Repartidor Moto Polanco #12
13. `7345fc9c-c101-4729-984d-74852156079f` — Almacén Coyoacán #13
14. `f2be672a-78e6-46fe-9b96-b30b69e7906c` — Picker Dark Kitchen #14
15. `c41d2bff-7a70-40f9-823b-58f2c0263ad7` — Rider Bicicleta Roma #15
16. `3a3a4bcb-e823-41d6-a258-2491a175abf3` — Operador CEDIS Norte #16
17. `d4f7dfa2-1d9f-4305-ad7d-54349f96feac` — Rider Express Sur #17
18. `33886753-498a-43bd-9404-9c9441ed28e4` — Ayudante General #18
19. `d346ed30-ffcc-415e-97bd-ed02481ccd40` — Rider Nocturno #19
20. `7226ace7-9163-4321-bef7-f757bd038dc9` — Empaque Almacén #20

### Candidatos

| # | id | nombre | jobId |
|---|-----|--------|-------|
| 0 | `81fcb0aa-5683-4b23-a705-a1df41f63eb7` | Ana Ruiz | `c16dbd45-…` |
| 1 | `53bb707a-1299-4665-a9a6-25e53c6585d6` | Luis López | `8032f3a4-…` |
| 2 | `d8318d7c-f8e8-4cfb-8344-7a39888fd29f` | Carla García | `2d60b535-…` |
| 3 | `1e5a3b50-508a-4839-9b44-68126667b04b` | Pedro Pérez | `15fec018-…` |
| 4 | `fd964b0b-9c2a-406d-b898-477013a7fa0c` | María Sánchez | `9f8036dc-…` |
| 5 | `f9a074cf-aa05-459a-99c1-3a9120c74cd2` | Diego Ramírez | `ff71c5f8-…` |
| 6 | `9080daff-b870-42b9-9712-674aad47c54c` | Sofía Torres | `b34da973-…` |
| 7 | `13dffe6a-5bc4-4868-98cf-ecfece8375a2` | Jorge Flores | `1a539b48-…` |
| 8 | `74d513ff-8590-48d0-8fa7-912935b5d85e` | Elena Vargas | `e2bd7b38-…` |
| 9 | `3883a8ef-c055-4d65-994b-44335408cba0` | Marco Castro | `831bf86b-…` |
| 10 | `23e822f8-b291-488a-a51c-a0c62f345457` | Paula Morales | `b661d45c-…` |
| 11 | `66c6a446-7dd8-4cbb-b1f3-668b12c7a52c` | Iván Reyes | `77c2a046-…` |
| 12 | `a7d0804f-ef96-4c88-b3d7-c71212c2a4cc` | Lucía Ortiz | `7345fc9c-…` |
| 13 | `6399ada6-ac76-4ca4-8809-4c5485661b70` | Héctor Guzmán | `f2be672a-…` |
| 14 | `07b7d156-9f8e-4a34-8da1-f96093d80aa7` | Nora Ríos | `c41d2bff-…` |
| 15 | `0b8de63a-0210-42cf-83e1-d344628026c6` | Raúl Mendoza | `3a3a4bcb-…` |
| 16 | `a175e767-b714-4319-a66c-d106da087f79` | Inés Aguilar | `d4f7dfa2-…` |
| 17 | `724be91f-dfe4-46dd-9ac3-ffd9135cb58e` | Tomás Navarro | `33886753-…` |
| 18 | `c2d9b952-83aa-4c26-9dcc-483252f5ee9a` | Vera Ramos | `d346ed30-…` |
| 19 | `8bcca613-c1d0-4d7f-8e1a-1f6d7f18b2b7` | Bruno Cruz | `7226ace7-…` |

*Nota:* corridas previas del mismo día también dejaron jobs/CDs con el mismo tag (no borrados).

**Owner:** sembrados primero con sesión `auto-sim` (no visibles en tu UI). El **2026-12-14** se reasignaron 60 CDs a tu Firebase uid `LkEuV5hfo4Wc7Pr804NR7MyByRF2` vía `scripts/auto-mode-sim/reassign-owner.mjs` (jobs ya eran visibles; el board filtra candidatos por `recruiterId`).

## Fixes en esta corrida

- PATCH: `autoMode` combinable con `status` / `jobId`.
- Inbound: preservar draft refuse / typo confirm (`confirmExtract` + `afterReqDelta`).
- In-app: no doble-append assistant; local fallback no re-empuja user.

## Cómo repetir

```bash
export BASE_URL=https://hr-sazon.raggen.ai
export HR_SESSION=<hr_session cookie value>
node scripts/auto-mode-sim/seed-prod.mjs
node scripts/auto-mode-sim/run-scenarios.mjs
```

Tests: `npm test -w @sazon/screening`, `npm test -w @sazon/agent`.
