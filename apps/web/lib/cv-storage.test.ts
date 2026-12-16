import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cvDownloadPath,
  cvObjectPath,
  isAllowedCvFile,
  objectPathFromCvUrl,
} from "./cv-storage.ts";

test("CV object path stays under cvs/{candidateId}", () => {
  assert.equal(cvObjectPath("demo-ana", "demo-ana-cv.pdf"), "cvs/demo-ana/demo-ana-cv.pdf");
});

test("download path is the authenticated Next route", () => {
  assert.equal(cvDownloadPath("abc 1"), "/api/candidates/abc%201/cv");
});

test("objectPathFromCvUrl accepts storage paths and rejects disk URLs", () => {
  assert.equal(objectPathFromCvUrl("cvs/c1/file.pdf"), "cvs/c1/file.pdf");
  assert.equal(objectPathFromCvUrl("storage:cvs/c1/file.pdf"), "cvs/c1/file.pdf");
  assert.equal(objectPathFromCvUrl("/uploads/cvs/file.pdf"), null);
  assert.equal(objectPathFromCvUrl(""), null);
});

test("allowed CV types stay the recruiter dropzone set", () => {
  assert.equal(isAllowedCvFile("cv.pdf", "application/pdf"), true);
  assert.equal(isAllowedCvFile("notes.exe", "application/octet-stream"), false);
});
