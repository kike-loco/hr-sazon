# Auto Mode — simulación in-app (prod)

## Lote ≥120 caminos (2026-12-14)

Fecha verify: **2026-12-14T18:09:25Z**  
Host: `https://hr-sazon.raggen.ai`  
Owner: Firebase uid `LkEuV5hfo4Wc7Pr804NR7MyByRF2` (`enry1375@gmail.com`)  
Tag notes: `auto-sim-120-2026-12`  
Canal: in-app only (sin WA). Agent real; solo turns CD sintetizados.

### Confirmación live

| Métrica | Valor |
|---------|------:|
| Paths assert | **120/120 pass** |
| Hilos vacíos (lote results) | **0** |
| Terminales inválidos | **0** |
| Re-GET `--verify` | **120 pass / 0 empty / 0 badTerminal** |
| API `notes` tag (tu sesión) | 132 filas tag (paths + peers); **0 vacíos** |

Terminales (paths): **hired 80 · rejected 24 · on_hold 16**

### Flavors (8 cada uno)

| Flavor | Sample candidateId | msgs | status |
|--------|-------------------|-----:|--------|
| happy_complete | `7ccaa0da-1211-461a-8e84-24629ec46d2c` | 10 | hired |
| refuse_then_continue | `cbf16997-afaf-4577-9b2a-83f37799373d` | 14 | hired |
| refuse_then_reject | `dc93d09b-68bc-4ce7-a8b1-95709ebf8b70` | 8 | rejected |
| silence_recover | `27796cdd-2412-4109-a30c-f6d57d1a138b` | 15 | hired |
| silence_to_hold | `d181a6c6-9702-4be5-a944-de037e3b3d01` | 9 | on_hold |
| typo_confirm_yes | `fcc48ead-fbf7-42be-9921-39ef3551c99c` | 15 | hired |
| typo_deny_retry | `4a503bb7-e098-458a-9a43-dafc121329ca` | 17 | hired |
| pdf_bad_then_ok | `4f0e3358-da40-4194-af26-eedcc1278ba7` | 13 | hired |
| pdf_fail_hold | `26e1938c-02b2-4310-932b-ba4c32dfcd5b` | 13 | on_hold |
| job_change_mid | `945799d0-c60f-4a3e-92c6-bb5c4d2c97eb` | 13 | hired |
| hired_other_victim | `9164e032-9a9b-4317-b976-7568918f18c0` | 10 | rejected |
| opt_out_reject | `0a00ad7f-403f-400b-a3a4-65d805313659` | 6 | rejected |
| rollback_forward | `a24afb88-8cd7-4da7-9eaf-291ef7aa4576` | 15 | hired |
| rollback_then_hire | `e3ad11eb-4d84-4356-9528-ca1e38e6beed` | 18 | hired |
| salary_distract_then_complete | `eef36d31-bce0-4ab9-b05b-003d7e853127` | 12 | hired |

Lista completa: `.temp/auto-mode-sim/full-results.json` (gitignored).

### Cómo repetir

```bash
node scripts/auto-mode-sim/generate-paths.mjs
# HR_SESSION = cookie de TU cuenta (no auto-sim)
export BASE_URL=https://hr-sazon.raggen.ai EXPECT_EMAIL=enry1375@gmail.com
node scripts/auto-mode-sim/run-full-paths.mjs
node scripts/auto-mode-sim/run-full-paths.mjs --verify
# si Dgraph cae a mitad: --resume
```

---

## Lote previo auto-sim-2026-12 (referencia)

Seed temprano bajo `auto-sim` dejó muchos hilos vacíos (solo ~7 escenarios). Owner reasignado a tu uid; ver `reassign-owner.mjs`. El lote **120** es el que valida conversaciones completas hasta terminal.
