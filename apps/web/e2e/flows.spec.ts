import { expect, test, type Page } from "@playwright/test";

/** Native kanban drag uses HTML5 dataTransfer, which mouse moves do not always start. */
async function dropCard(page: Page, card: ReturnType<Page["locator"]>, lane: ReturnType<Page["locator"]>) {
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await card.dispatchEvent("dragstart", { dataTransfer });
  await lane.dispatchEvent("dragover", { dataTransfer });
  await lane.dispatchEvent("drop", { dataTransfer });
  await card.dispatchEvent("dragend", { dataTransfer });
}

/** Board flows assume WhatsApp is linked so the QR tour does not block the kanban. */
async function login(page: Page) {
  const response = await page.request.post("/api/session", { data: { e2e: true } });
  expect(response.ok()).toBeTruthy();
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: true, bridge: true }),
    }),
  );
  await page.addInitScript(() => sessionStorage.setItem("hr-wa-simulated-link", "1"));
  await page.goto("/candidatos");
  await expect(page.locator('[data-page-title="candidates"]')).toBeVisible();
}

test("graph nav stays disabled on localhost", async ({ page }) => {
  await login(page);
  const graph = page.locator('[data-nav="graph"]');
  await expect(graph).toBeVisible();
  await expect(graph).toHaveAttribute("data-nav-disabled", "true");
  await expect(graph).toHaveAttribute("aria-disabled", "true");
  await expect(graph).toHaveCSS("cursor", "not-allowed");
  await graph.hover();
  await expect(page.getByRole("tooltip")).toHaveText("only available in prod");
  await page.goto("/graph");
  await expect(page).toHaveURL(/\/graph/);
  await expect(page.locator('[data-graph="disabled"]')).toBeVisible();
  await expect(page.locator('[data-graph-disabled="true"]')).toHaveText("only available in prod");
});

test("chat qualifies, drag moves the card, and a bad token stays shut", async ({ page }) => {
  await login(page);
  await page.goto("/chat?instant=1");
  await page.locator('[data-field="message"]').fill("Ana Ruiz, tengo licencia, estoy en Madrid, tiempo completo, turno de mañana, 2 años en Glovo, empiezo mañana");
  await page.locator('[data-action="send"]').click();
  await expect(page.getByText(/entrevista|apartar/)).toBeVisible();
  const listed = await page.request.get("/api/candidates");
  expect(listed.ok()).toBeTruthy();
  const listedBody = (await listed.json()) as { candidates: { token?: string; profile?: { fullName?: string } }[] };
  const token = listedBody.candidates.find((candidate) => candidate.profile?.fullName === "Ana Ruiz")?.token;
  expect(token).toBeTruthy();

  await page.goto("/perfil?t=not-a-real-token");
  await expect(page.locator('[data-alert="profile-token"]')).toBeVisible();

  await page.goto("/candidatos");
  const card = page.locator("button.card[data-candidate]").filter({ hasText: /Ana Ruiz/ }).first();
  await expect(card).toBeVisible();
  const anaId = await card.getAttribute("data-candidate");
  expect(anaId).toBeTruthy();

  const jobRes = await page.request.post("/api/jobs", {
    data: {
      title: "Repartidor Madrid",
      jdUrl: "https://example.com/jd/repartidor",
      contact: "talent@example.com",
      location: "Madrid",
    },
  });
  expect(jobRes.ok()).toBeTruthy();
  const jobBody = await jobRes.json();
  const jobId = jobBody.job.id as string;
  const assign = await page.request.patch(`/api/candidates/${anaId}`, { data: { jobId } });
  expect(assign.ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator("button.card[data-candidate]").filter({ hasText: /Ana Ruiz/ }).first()).toBeVisible();

  const cardAfter = page.locator("button.card[data-candidate]").filter({ hasText: /Ana Ruiz/ }).first();
  await dropCard(page, cardAfter, page.locator('.column[data-status="screening"]'));
  await expect(page.locator('[data-status="screening"] button.card[data-candidate]').filter({ hasText: /Ana Ruiz/ })).toBeVisible();

  await page.goto(`/candidatos?c=${anaId}`);
  await expect(page.locator("aside.side")).toBeVisible();
  await expect(page.locator('[data-action="view-ficha"]').first()).toBeVisible();
  await page.locator('[data-action="view-ficha"]').first().click();
  await expect(page.locator(".dialog-candidate .moves")).toHaveCount(0);
  await expect(page.locator(".dialog-candidate button.status-chip")).toHaveCount(0);
  await page.locator('[data-action="close-ficha"]').click();
  await page.locator('[data-action="close-chat"]').click();
  await expect(page.locator("aside.side")).toHaveCount(0);

  const screeningCard = page
    .locator('[data-status="screening"] button.card[data-candidate]')
    .filter({ hasText: /Ana Ruiz/ });
  const rejectLane = page.locator('[data-status="outcomes"] [data-status="rejected"]');
  await dropCard(page, screeningCard, rejectLane);
  await page.locator('[data-field="discard-reason"]').fill("fuera de perfil");
  await page.locator('[data-action="confirm-discard"]').click();
  await expect(page.locator('[data-status="outcomes"] [data-status="rejected"] button.card[data-candidate]').filter({ hasText: /Ana Ruiz/ })).toBeVisible();

  await page.goto(`/perfil?t=${token}`);
  await expect(page.locator('[data-page-title="profile"]')).toBeVisible();
});

test("ficha can permanently delete a contact after warning", async ({ page }) => {
  await login(page);
  await page.locator('[data-action="invite"]').click();
  await page.locator('[data-field="invite-phone-country"]').selectOption("ES");
  await page.locator('[data-field="invite-phone"]').fill("600444333");
  await page.locator('[data-action="send-invite"]').click();
  await expect(page.getByText(/On the board in Sourcing|En el tablero en Sourcing/)).toBeVisible();
  await page.locator('[data-action="close-invite"]').click();
  await expect(page.locator('[data-dialog="invite"]')).toHaveCount(0);
  const card = page.locator("button.card[data-candidate]").filter({ hasText: /\+34600444333/ }).first();
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.locator("aside.side")).toBeVisible();
  await page.locator('[data-action="view-ficha"]').first().click();
  await expect(page.locator('[data-action="delete-contact"]')).toBeVisible();
  await page.locator('[data-action="delete-contact"]').click();
  await expect(page.locator('[data-dialog="delete-contact"]')).toBeVisible();
  await page.locator('[data-action="confirm-delete-contact"]').click();
  await expect(page.getByRole("button", { name: /\+34600444333/ })).toHaveCount(0);
});

test("moving to screening without a job is rejected", async ({ page }) => {
  await login(page);
  await page.locator('[data-action="invite"]').click();
  await page.locator('[data-field="invite-phone-country"]').selectOption("ES");
  await page.locator('[data-field="invite-phone"]').fill("600777888");
  await page.locator('[data-action="send-invite"]').click();
  await expect(page.getByText(/On the board in Sourcing|En el tablero en Sourcing/)).toBeVisible();
  await page.locator('[data-action="close-invite"]').click();
  await expect(page.locator('[data-dialog="invite"]')).toHaveCount(0);
  const card = page.locator("button.card[data-candidate]").filter({ hasText: /\+34600777888/ }).first();
  await expect(card).toBeVisible();
  const candidateId = await card.getAttribute("data-candidate");
  expect(candidateId).toBeTruthy();

  const blocked = await page.request.patch(`/api/candidates/${candidateId}`, {
    data: { status: "screening" },
  });
  expect(blocked.status()).toBe(400);
  expect((await blocked.json()).error).toBe("job");

  await dropCard(page, card, page.locator('.column[data-status="screening"]'));
  await expect(page.locator('.column[data-status="sourcing"] button.card[data-candidate]').filter({ hasText: /\+34600777888/ })).toBeVisible();
});

test("discard asks for a reason, invite creates a phone, and whatsapp inbound records without auto-reply", async ({ page, request }) => {
  await login(page);
  await page.goto("/chat?instant=1");
  const box = page.locator('[data-field="message"]');
  await box.fill("Luis Mora");
  await page.locator('[data-action="send"]').click();
  await expect(page.getByText(/licencia/)).toBeVisible();
  await box.fill("no tengo licencia");
  await page.locator('[data-action="send"]').click();
  await expect(page.getByText(/es así/)).toBeVisible();
  await box.fill("sí");
  await page.locator('[data-action="send"]').click();
  await expect(page.getByText("sin licencia vigente")).toBeVisible();

  await page.goto("/candidatos");
  await expect(
    page.locator('[data-status="outcomes"] [data-status="rejected"] button.card[data-candidate]').filter({ hasText: /Luis Mora/ }),
  ).toBeVisible();

  await page.locator('[data-action="invite"]').click();
  await page.locator('[data-field="invite-phone-country"]').selectOption("ES");
  await page.locator('[data-field="invite-phone"]').fill("600111222");
  await page.locator('[data-action="send-invite"]').click();
  await expect(page.getByText(/On the board in Sourcing|En el tablero en Sourcing/)).toBeVisible();
  await page.locator('[data-action="close-invite"]').click();
  await expect(page.locator('[data-dialog="invite"]')).toHaveCount(0);
  await expect(page.locator("button.card[data-candidate]").filter({ hasText: /\+34600111222/ })).toBeVisible();

  const inboundDenied = await request.post("/api/wa/inbound", {
    data: { from: "+34600000000", text: "hola, soy Marta Díaz" },
  });
  expect(inboundDenied.status()).toBe(401);

  const inbound = await request.post("/api/wa/inbound", {
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_BRIDGE_TOKEN ?? "local-wa-bridge"}` },
    data: { from: "+34600000000", text: "hola, soy Marta Díaz", recruiterId: "e2e" },
  });
  expect(inbound.ok()).toBeTruthy();
  const body = await inbound.json();
  // WhatsApp inbound is human-driven: store the user text, never auto-reply.
  expect(body.reply).toBe("");
  await page.goto("/candidatos");
  await expect(page.locator("button.card[data-candidate]").filter({ hasText: /Marta Díaz/ })).toBeVisible();
});

test("without WhatsApp, other routes stay navigable and the setup tour sends the recruiter to Candidates", async ({ page }) => {
  await page.request.post("/api/session", { data: { e2e: true } });
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: false, bridge: false }),
    }),
  );
  await page.addInitScript(() => {
    sessionStorage.setItem("hr-wa-simulated-opt-out", "1");
    sessionStorage.removeItem("hr-wa-simulated-link");
  });
  await page.goto("/candidatos");
  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator(".desk")).toHaveAttribute("data-wa-board-locked", "true");
  await expect(page.locator('[data-action="invite"]')).toBeVisible();
  const sidebar = page.locator('[data-slot="sidebar-container"]');
  await expect(sidebar).toHaveCSS("opacity", "1");
  await expect(page.locator('[data-nav="jobs"]')).toHaveCSS("opacity", "1");
  await page.locator('[data-slot="sidebar"] [data-slot="dropdown-menu-trigger"]').click();
  const signOut = page.getByRole("menuitem", { name: /Salir|Sign out/ });
  await expect(signOut).toBeVisible();
  await expect(signOut).toHaveCSS("pointer-events", "auto");
  await page.keyboard.press("Escape");
  await page.locator('[data-nav="jobs"]').click();
  await expect(page).toHaveURL(/\/jobs/);
  await expect(page.locator("#contenido")).toHaveAttribute("data-wa-content", "locked");
  await expect(page.locator(".driver-popover-hr")).toBeVisible();
  await expect(page.locator('[data-action="wa-setup"]')).toBeVisible();
  await expect(page.locator('[data-page-title="jobs"]')).toBeVisible();
  await page.locator('[data-nav="settings"]').click();
  await expect(page).toHaveURL(/\/settings/);
  await expect(page.locator(".driver-popover-hr")).toBeVisible();
  await page.locator('[data-action="wa-setup"]').click();
  await expect(page).toHaveURL(/\/candidatos/);
  await expect(page.locator("#wa-qr")).toBeVisible();
});

test("login is only the mark and Google, and the QR tour cannot be skipped", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("img", { name: "HR" })).toBeVisible();
  await expect(page.locator('[data-action="google-sign-in"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /Oscuro|Dark/i })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);

  await page.request.post("/api/session", { data: { e2e: true } });
  await page.route("**/api/wa/status", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ ready: false, bridge: false }),
    }),
  );
  await page.addInitScript(() => {
    sessionStorage.setItem("hr-wa-simulated-opt-out", "1");
    sessionStorage.removeItem("hr-wa-simulated-link");
  });
  await page.goto("/candidatos");
  await expect(page.locator(".driver-popover-hr")).toBeVisible();
  await expect(page.locator("#wa-qr")).toBeVisible();
  await expect(page.locator("#wa-qr [data-qr-surface]")).toBeVisible();
  await expect(page.locator('[data-action="open-whatsapp"]')).toBeVisible();
  await expect(page.locator(".driver-popover-close-btn")).toBeHidden();
});

test("another recruiter does not see these candidates", async ({ page }) => {
  await page.request.post("/api/session", { data: { e2e: true } });
  await page.goto("/chat?instant=1");
  await page.locator('[data-field="message"]').fill("Ana Ruiz, tengo licencia");
  await page.locator('[data-action="send"]').click();
  await page.request.post("/api/session", { data: { e2e: true, as: "other" } });
  await page.goto("/candidatos");
  await expect(page.getByRole("button", { name: /Ana Ruiz/ })).toHaveCount(0);
});

test("board nav has no Conversaciones link and chat toggles from a card", async ({ page }) => {
  await login(page);
  const nav = page.locator('[data-slot="sidebar"]');
  await expect(nav.getByRole("link", { name: "Chat", exact: true })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Conversaciones" })).toHaveCount(0);
  await expect(nav.locator('[data-nav="candidates"]')).toBeVisible();
  await expect(nav.locator('[data-nav="jobs"]')).toBeVisible();
  await expect(nav.locator('[data-nav="graph"]')).toBeVisible();
  await expect(nav.locator('[data-nav="prefills"]')).toBeVisible();
  await expect(nav.locator('[data-nav="settings"]')).toBeVisible();

  await page.locator('[data-action="invite"]').click();
  await page.locator('[data-field="invite-phone-country"]').selectOption("ES");
  await page.locator('[data-field="invite-phone"]').fill("600999888");
  await page.locator('[data-action="send-invite"]').click();
  await expect(page.getByText(/On the board in Sourcing|En el tablero en Sourcing/)).toBeVisible();
  await page.locator('[data-action="close-invite"]').click();
  await expect(page.locator('[data-dialog="invite"]')).toHaveCount(0);
  const card = page.locator("button.card[data-candidate]").filter({ hasText: /\+34600999888/ }).first();
  await expect(card).toBeVisible();
  await card.click();
  const chat = page.locator("aside.side");
  await expect(chat).toBeVisible();
  await card.click();
  await expect(chat).toHaveCount(0);
});

test("theme switch updates color-scheme and persists", async ({ page }) => {
  await login(page);
  const scheme = () => page.evaluate(() => ({
    dark: document.documentElement.classList.contains("dark"),
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
  }));

  async function openProfileTheme() {
    await page.getByRole("button", { name: /Reclutador|Recruiter/i }).click();
    return page.getByRole("switch", { name: /Tema oscuro|Dark theme/i });
  }

  const darkToggle = await openProfileTheme();
  await darkToggle.click();
  await expect.poll(scheme).toEqual({ dark: true, colorScheme: "dark" });
  await page.keyboard.press("Escape");
  await page.reload();
  await expect.poll(scheme).toEqual({ dark: true, colorScheme: "dark" });

  const lightToggle = await openProfileTheme();
  await lightToggle.click();
  await expect.poll(scheme).toEqual({ dark: false, colorScheme: "light" });
});
