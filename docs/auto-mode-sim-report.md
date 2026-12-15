# Auto Mode — simulación in-app (prod)

## Lote limpio v2 (2026-12-14)

Tag: **`auto-sim-120-v2-2026-12`**  
Owner: `enry1375@gmail.com` / uid `LkEuV5hfo4Wc7Pr804NR7MyByRF2`  
Host: `https://hr-sazon.raggen.ai`

### Qué se hizo

1. Wipe total del board del recruiter (`wipe-sim.mjs --all-mine`).
2. Runner endurecido: cada path rellena hilo ≥8 msgs y **fuerza** terminal `hired|rejected|on_hold`.
3. Corrida 120/120 + `--verify` live.

### Confirmación live

| Check | Resultado |
|-------|-----------|
| Paths pass | **120/120** |
| Hilos vacíos (tag) | **0** |
| Hilos &lt;8 msgs | **0** |
| No-terminal (tag) | **0** |
| Tagged rows (paths+peers) | 128 |

Terminales paths: hired 80 · rejected 24 · on_hold 16 (peers hired suman al conteo live).

Msgs por path: min **8**, mediana **14**, max **20**.

### Flavors (8 cada uno)

happy_complete, refuse_then_continue, refuse_then_reject, silence_recover, silence_to_hold, typo_confirm_yes, typo_deny_retry, pdf_bad_then_ok, pdf_fail_hold, job_change_mid, hired_other_victim, opt_out_reject, rollback_forward, rollback_then_hire, salary_distract_then_complete.

### Scripts

```bash
export BASE_URL=https://hr-sazon.raggen.ai
export EXPECT_EMAIL=enry1375@gmail.com
export SIM_TAG=auto-sim-120-v2-2026-12
# HR_SESSION = cookie de tu cuenta
node scripts/auto-mode-sim/wipe-sim.mjs --all-mine   # opcional wipe
node scripts/auto-mode-sim/generate-paths.mjs
node scripts/auto-mode-sim/run-full-paths.mjs
node scripts/auto-mode-sim/run-full-paths.mjs --verify
```

Manifest: `.temp/auto-mode-sim/full-results.json` (gitignored).
