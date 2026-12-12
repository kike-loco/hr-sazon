# Inbound complex graph

Studio: `graph_id=inbound` · [LangSmith Studio](https://smith.langchain.com/studio/?baseUrl=https://hr-sazon.raggen.ai/lg)

```mermaid
flowchart TB
  startNode([START]) --> ingest
  ingest --> prompt_guard
  prompt_guard -->|block| safe_refuse
  prompt_guard -->|ok| load_profile
  load_profile --> load_thread --> load_job_reqs --> merge_context
  merge_context --> extract_patch_fast --> apply_patch --> confirm_extract
  confirm_extract --> gap_fast --> req_delta_check
  req_delta_check -->|new_required| draft_req_delta --> confirm_req_delta --> humanize_smart
  req_delta_check -->|missing_no_delta| draft_ask --> confirm_ask --> humanize_smart
  req_delta_check -->|complete| intent_route
  intent_route -->|status| draft_status_ok --> confirm_status_ok --> humanize_smart
  intent_route -->|other| draft_smalltalk --> humanize_smart
  humanize_smart --> ai_scan
  ai_scan -->|fail retries_lt_2| humanize_smart
  ai_scan -->|pass| output_guard
  output_guard -->|fail| safe_refuse
  output_guard -->|ok| cadence_plan
  safe_refuse --> cadence_plan
  cadence_plan --> wa_presence_send --> persist_seen_reqs --> finalize --> endNode([END])
```

Probed Studio nodes (29): `ingest` … `finalize` including confirm_*, humanize_smart, ai_scan, cadence_plan, wa_presence_send.

## Voice notes (STT + confirm_audio)

WhatsApp PTT is handled **before** the graph:

1. Bridge downloads `audioMessage` → POST `/api/wa/inbound` with `audio.base64`.
2. Web transcribes (`WHISPER_BIN` local or `WHISPER_HTTP_URL` in prod).
3. Candidate gets `te escuché así: «…». ¿está bien?` while `pendingAudioTranscript` is set.
4. Affirmation → screening `/turn` with the transcript; denial → ask to type; correction text → screen that text.

Env: `WHISPER_HTTP_URL`, `WHISPER_API_KEY`, `WHISPER_LANGUAGE=es`, `WHISPER_FORCE_HTTP=1` (prod).
