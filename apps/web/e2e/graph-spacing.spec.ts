import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  const response = await page.request.post("/api/session", { data: { e2e: true } });
  expect(response.ok()).toBeTruthy();
  await page.goto("/candidatos");
  await expect(page.locator('[data-page-title="candidates"]')).toBeVisible();
}

/** Ready diagram only — skeleton also uses .langgraph-canvas and vanishes on phase flip. */
async function waitForReadyGraph(page: Page) {
  await expect(page.locator('[data-page="graph"] .lede')).toBeVisible();
  await expect(page.locator(".langgraph-canvas:not(.skeleton)")).toBeVisible({ timeout: 15_000 });
}

async function ledeCanvasGap(page: Page) {
  return page.evaluate(() => {
    const lede = document.querySelector('[data-page="graph"] .lede');
    const canvas = document.querySelector(".langgraph-canvas:not(.skeleton)");
    if (!lede || !canvas) return null;
    return canvas.getBoundingClientRect().top - lede.getBoundingClientRect().bottom;
  });
}

test("graph soft nav: no double stage stack", async ({ page }) => {
  await login(page);
  await page.locator('a[href="/graph"]').click();
  await page.waitForURL("**/graph");
  await waitForReadyGraph(page);

  const maxDivs = await page.evaluate(async () => {
    let max = 0;
    const end = performance.now() + 2000;
    while (performance.now() < end) {
      const pageEl = document.querySelector('[data-page="graph"]');
      if (pageEl) {
        const divs = [...pageEl.children].filter(
          (c): c is HTMLElement => c instanceof HTMLElement && c.tagName === "DIV",
        );
        const totalH = divs.reduce((sum, d) => sum + d.offsetHeight, 0);
        max = Math.max(max, divs.length, totalH > 700 ? totalH : 0);
      }
      await new Promise((r) => requestAnimationFrame(r));
    }
    const pageEl = document.querySelector('[data-page="graph"]');
    const divs = pageEl
      ? [...pageEl.children].filter(
          (c): c is HTMLElement => c instanceof HTMLElement && c.tagName === "DIV",
        )
      : [];
    return {
      divCount: divs.length,
      heights: divs.map((d) => d.offsetHeight),
      maxStacked: max,
    };
  });

  expect(maxDivs.divCount).toBeLessThanOrEqual(2);
  expect(maxDivs.heights.filter((h) => h > 100).length).toBeLessThanOrEqual(2);
});

test("graph soft nav matches hard reload spacing", async ({ page }) => {
  await login(page);
  await page.locator('a[href="/graph"]').click();
  await page.waitForURL("**/graph");
  await waitForReadyGraph(page);
  await expect
    .poll(async () => ledeCanvasGap(page), { timeout: 10_000 })
    .not.toBeNull();
  const soft = await ledeCanvasGap(page);

  await page.reload();
  await waitForReadyGraph(page);
  await expect
    .poll(async () => ledeCanvasGap(page), { timeout: 10_000 })
    .not.toBeNull();
  const hard = await ledeCanvasGap(page);

  expect(soft).not.toBeNull();
  expect(hard).not.toBeNull();
  expect(soft).toBeCloseTo(hard!, 0);
});
