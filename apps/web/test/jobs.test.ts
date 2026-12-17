import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hydrateJob,
  hydrateJobs,
  isEmploymentTypeInput,
  isJobAssignable,
  isJobJdUrl,
  jobFormIssues,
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

test("isJobJdUrl accepts a real http(s) JD link and rejects placeholders", () => {
  assert.equal(isJobJdUrl("https://example.com/jd/repartidor"), true);
  assert.equal(isJobJdUrl("http://localhost:3010/jd"), true);
  assert.equal(isJobJdUrl(""), false);
  assert.equal(isJobJdUrl("https://…"), false);
  assert.equal(isJobJdUrl("https://..."), false);
  assert.equal(isJobJdUrl("https://.../"), false);
  assert.equal(isJobJdUrl("not-a-url"), false);
  assert.equal(isJobJdUrl("ftp://example.com/jd"), false);
});

test("jobFormIssues flags a missing JD when the rest of the New job form is filled", () => {
  assert.deepEqual(
    jobFormIssues({
      title: "Uber eats driver",
      jdUrl: "",
      contact: "+52554455667788",
    }),
    [{ field: "jdUrl", code: "missing" }],
  );
});

test("jobFormIssues treats the JD placeholder as an invalid link", () => {
  assert.deepEqual(
    jobFormIssues({
      title: "Uber eats driver",
      jdUrl: "https://…",
      contact: "+52554455667788",
    }),
    [{ field: "jdUrl", code: "invalid" }],
  );
});

test("jobFormIssues lists every missing required field", () => {
  assert.deepEqual(jobFormIssues({ title: "  ", jdUrl: "  ", contact: "" }), [
    { field: "title", code: "missing" },
    { field: "jdUrl", code: "missing" },
    { field: "contact", code: "missing" },
  ]);
});

test("jobFormIssues is empty for a complete job with a real JD URL", () => {
  assert.deepEqual(
    jobFormIssues({
      title: "Uber eats driver",
      jdUrl: "https://example.com/jd/uber-eats-driver",
      contact: "+52554455667788",
    }),
    [],
  );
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
