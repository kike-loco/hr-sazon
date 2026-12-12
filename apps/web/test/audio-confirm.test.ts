import assert from "node:assert/strict";
import { test } from "node:test";
import {
  audioConfirmReply,
  audioDeniedReply,
  isAudioAffirmation,
  isAudioDenial,
} from "../lib/audio-confirm.ts";

test("audio affirmations and denials", () => {
  assert.equal(isAudioAffirmation("sí"), true);
  assert.equal(isAudioAffirmation("esta bien"), true);
  assert.equal(isAudioAffirmation("me llamo Ana"), false);
  assert.equal(isAudioDenial("no"), true);
  assert.equal(isAudioDenial("incorrecto"), true);
  assert.equal(isAudioDenial("sí"), false);
});

test("confirm and deny copy", () => {
  assert.match(audioConfirmReply("me llamo Carla"), /te escuché así/);
  assert.match(audioConfirmReply("me llamo Carla"), /Carla/);
  assert.match(audioDeniedReply(), /escribes|nota/);
});
