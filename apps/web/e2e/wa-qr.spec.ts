import { expect, test } from "@playwright/test";

/** Small valid PNG larger than the dummy-size gate (>64 bytes). */
const PNG_QRISH = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
  "base64",
);

/** Opt out of zero-click local WA arm so QR surfaces can be asserted. */
async function optOutSimulatedWa(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("hr-wa-simulated-opt-out", "1");
    sessionStorage.removeItem("hr-wa-simulated-link");
  });
}

async function login(request: import("@playwright/test").APIRequestContext) {
  const response = await request.post("/api/session", { data: { e2e: true } });
  expect(response.ok()).toBeTruthy();
}

test("GET /api/wa/qr proxies PNG from wa-bridge", async ({ request }) => {
  await login(request);
  const response = await request.get("/api/wa/qr");
  expect(response.ok()).toBeTruthy();
  expect(response.headers()["content-type"] ?? "").toContain("image/png");
  const body = await response.body();
  expect(body.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});

test("whatsapp qr image loads with non-zero pixels", async ({ page }) => {
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: false, bridge: true }),
    }),
  );
  await page.route("**/api/wa/qr", (route) =>
    route.fulfill({ contentType: "image/png", body: PNG_QRISH }),
  );

  await page.request.post("/api/session", { data: { e2e: true } });
  await optOutSimulatedWa(page);
  await page.goto("/candidatos");

  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator("#wa-qr [data-qr-surface]")).toBeVisible();
  await expect(page.locator('[data-action="open-whatsapp"]')).toBeVisible();
  const loaded = page.locator("#wa-qr [data-qr-loaded=\"true\"]");
  await expect(loaded).toBeVisible({ timeout: 15_000 });
});

test("waiting qr shows when bridge has no PNG yet; clearing opt-out unlocks inbox", async ({ page }) => {
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: false, bridge: true, dataUrl: null }),
    }),
  );
  await page.route("**/api/wa/qr", (route) => route.fulfill({ status: 404, body: "" }));

  await page.request.post("/api/session", { data: { e2e: true } });
  await optOutSimulatedWa(page);
  await page.goto("/candidatos");

  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator('#wa-qr [data-qr-surface="waiting"]')).toBeVisible();
  await expect(page.locator(".driver-popover-hr")).toBeVisible({ timeout: 15_000 });

  // Local default path: clear opt-out and arm simulated link (no simulate button).
  await page.evaluate(() => {
    sessionStorage.removeItem("hr-wa-simulated-opt-out");
    sessionStorage.setItem("hr-wa-simulated-link", "1");
    window.dispatchEvent(new Event("hr-wa-ready"));
  });
  await page.reload();

  await expect(page.locator("#wa-qr")).toHaveCount(0);
  await expect(page.locator('[data-panel="recruiter-chat"]')).toBeVisible();
  await expect(page.locator(".chat-empty")).toBeVisible();
  await expect(page.locator(".driver-popover-hr")).toHaveCount(0);
});

test("unreachable bridge shows error surface and retry, not infinite generating", async ({ page }) => {
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: false, bridge: false, pairing: "unreachable" }),
    }),
  );
  await page.route("**/api/wa/qr", (route) => route.fulfill({ status: 404, body: "" }));

  await page.request.post("/api/session", { data: { e2e: true } });
  await optOutSimulatedWa(page);
  await page.goto("/candidatos");

  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator('#wa-qr [data-qr-surface="error"]')).toBeVisible();
  await expect(page.locator('[data-action="retry-wa-bridge"]')).toBeVisible();
});
