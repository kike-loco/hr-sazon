import { expect, test } from "@playwright/test";

/** Small valid PNG larger than the dummy-size gate (>64 bytes). */
const PNG_QRISH = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC",
  "base64",
);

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
  await page.addInitScript(() => sessionStorage.removeItem("hr-wa-simulated-link"));
  await page.goto("/candidatos");

  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator("#wa-qr [data-qr-surface]")).toBeVisible();
  const img = page.locator('#wa-qr img[data-qr-loaded="true"]');
  await expect(img).toBeVisible({ timeout: 15_000 });
  const width = await img.evaluate((el) => (el as HTMLImageElement).naturalWidth);
  expect(width).toBeGreaterThan(0);
});

test("waiting qr shows when bridge has no PNG yet and simulate unlocks inbox", async ({ page }) => {
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: false, bridge: true, dataUrl: null }),
    }),
  );
  await page.route("**/api/wa/qr", (route) => route.fulfill({ status: 404, body: "" }));

  await page.request.post("/api/session", { data: { e2e: true } });
  await page.addInitScript(() => sessionStorage.removeItem("hr-wa-simulated-link"));
  await page.goto("/candidatos");

  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator('#wa-qr [data-qr-surface="waiting"]')).toBeVisible();
  await expect(page.locator(".driver-popover-hr")).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-action="simulate-wa-link"]').click();
  await expect(page.locator("#wa-qr")).toHaveCount(0);
  await expect(page.locator('[data-panel="recruiter-chat"]')).toBeVisible();
  await expect(page.locator(".chat-empty")).toBeVisible();
  await expect(page.locator(".driver-popover-hr")).toHaveCount(0);
});
