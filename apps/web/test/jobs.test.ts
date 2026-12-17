import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hydrateJob,
  hydrateJobs,
  isEmploymentTypeInput,
  isJobAssignable,
  normalizeEmploymentType,
  normalizeJobStatus,
} from "../lib/jobs.ts";
import { effectiveRequiredFields } from "../lib/job-requirements.ts";

test("normalizeJobStatus defaults missing/invalid to open", () => {
  assert.equal(normalizeJobStatus(undefined), "open");
  assert.equal(normalizeJobStatus("nope"), "open");
  assert.equal(normalizeJobStatus("filled"), "filled");
});

test("isJobAssignable treats missing status as open", () => {
  assert.equal(isJobAssignable({ status: "open" }), true);
  assert.equal(isJobAssignable({ status: undefined }), true);
  assert.equal(isJobAssignable({}), true);
  assert.equal(isJobAssignable({ status: "filled" }), false);
  assert.equal(isJobAssignable({ status: "closed" }), false);
  assert.equal(isJobAssignable({ status: "on_hold" }), false);
});

test("hydrateJobs keeps open rows assignable for ficha picker", () => {
  const jobs = hydrateJobs([
    {
      id: "a",
      title: "Driver MX",
      jdUrl: "https://example.com/jd",
      contact: "hr@example.com",
      location: "CDMX",
      employmentType: "",
      notes: "",
      updatedAt: "2026-12-09T13:45:55.444Z",
      status: "open",
    },
    {
      id: "b",
      title: "Filled role",
      jdUrl: "https://example.com/jd2",
      contact: "hr@example.com",
      location: "",
      employmentType: "",
      notes: "",
      updatedAt: "2026-12-09T13:46:46.889Z",
      status: "filled",
    },
    {
      id: "c",
      title: "Legacy role",
      jdUrl: "https://example.com/jd3",
      contact: "hr@example.com",
      location: "",
      employmentType: "",
      notes: "",
      updatedAt: "2026-12-09T13:52:42.039Z",
    },
  ]);
  assert.equal(jobs.length, 3);
  assert.deepEqual(
    jobs.filter(isJobAssignable).map((job) => job.id).sort(),
    ["a", "c"],
  );
  assert.equal(hydrateJob({ not: "a job" }), null);
  assert.deepEqual(hydrateJobs(null), []);
});

test("normalizeEmploymentType maps aliases onto the stored enum", () => {
  assert.equal(normalizeEmploymentType("full-time"), "full-time");
  assert.equal(normalizeEmploymentType("Tiempo completo"), "full-time");
  assert.equal(normalizeEmploymentType("part_time"), "part-time");
  assert.equal(normalizeEmploymentType("Contrato"), "contract");
  assert.equal(normalizeEmploymentType("prácticas"), "internship");
  assert.equal(normalizeEmploymentType(""), "");
  assert.equal(normalizeEmploymentType("freelance"), "");
  assert.equal(isEmploymentTypeInput("temporary"), true);
  assert.equal(isEmploymentTypeInput(""), true);
  assert.equal(isEmploymentTypeInput("freelance"), false);
});

test("hydrateJob stores a canonical employment type", () => {
  const job = hydrateJob({
    id: "legacy",
    title: "Legacy role",
    jdUrl: "https://example.com/jd",
    contact: "hr@example.com",
    location: "CDMX",
    employmentType: "Tiempo completo",
    notes: "",
    updatedAt: "2026-12-09T13:52:42.039Z",
  });
  assert.equal(job?.employmentType, "full-time");
});

test("effectiveRequiredFields prefers a candidate override over the job list", () => {
  assert.deepEqual(
    effectiveRequiredFields(["cv"], ["firstName", "lastName", "hasLicense", "city"]),
    ["firstName", "lastName", "cv"],
  );
  assert.deepEqual(
    effectiveRequiredFields(undefined, ["city", "hasLicense"]),
    ["firstName", "lastName", "hasLicense", "city"],
  );
});
