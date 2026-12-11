import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

type Region = {
  name: string;
  sizeClass: string;
  files: string[];
  skeleton: string;
  filled: string;
  minCount?: number;
};

const regions: Region[] = [
  {
    name: "kanban board",
    sizeClass: "board",
    files: ["components/board.tsx"],
    skeleton: 'className="board skeleton',
    filled: 'className="board"',
  },
  {
    name: "kanban column",
    sizeClass: "column",
    files: ["components/board.tsx", "components/kanban.tsx"],
    skeleton: '"column"',
    filled: 'className="column"',
    minCount: 1,
  },
  {
    name: "kanban column list",
    sizeClass: "column-cards",
    files: ["components/board.tsx"],
    skeleton: 'className="column-cards',
    filled: 'className="column-cards"',
    minCount: 1,
  },
  {
    name: "kanban card",
    sizeClass: "card",
    files: ["components/board.tsx", "components/kanban.tsx"],
    skeleton: 'className="card"',
    filled: 'className="card"',
    minCount: 2,
  },
  {
    name: "candidate dialog",
    sizeClass: "dialog-candidate",
    files: ["components/board.tsx"],
    skeleton: 'className="dialog dialog-candidate"',
    filled: 'className="dialog dialog-candidate"',
  },
  {
    name: "candidate dialog body",
    sizeClass: "dialog-candidate-body",
    files: ["components/board.tsx"],
    skeleton: 'className="dialog-candidate-body"',
    filled: 'className="dialog-candidate-body"',
    minCount: 2,
  },
  {
    name: "discard dialog",
    sizeClass: "dialog-discard",
    files: ["components/board.tsx"],
    skeleton: 'className="dialog dialog-discard"',
    filled: 'className="dialog dialog-discard"',
  },
  {
    name: "invite dialog",
    sizeClass: "dialog-invite",
    files: ["components/board.tsx"],
    skeleton: 'className="dialog dialog-invite"',
    filled: 'className="dialog dialog-invite"',
  },
  {
    name: "invite dialog body",
    sizeClass: "dialog-invite-body",
    files: ["components/board.tsx"],
    skeleton: 'className="dialog-invite-body"',
    filled: 'className="dialog-invite-body"',
    minCount: 2,
  },
  {
    name: "public chat shell",
    sizeClass: "chat-shell",
    files: ["app/chat/page.tsx"],
    skeleton: 'className="chat-shell"',
    filled: 'className="chat-shell"',
  },
  {
    name: "public chat thread",
    sizeClass: "thread",
    files: ["app/chat/page.tsx"],
    skeleton: 'className="thread"',
    filled: 'className="thread"',
  },
  {
    name: "public chat bubble",
    sizeClass: "bubble",
    files: ["app/chat/page.tsx"],
    skeleton: 'className="bubble assistant skeleton"',
    filled: "bubble ${row.item.role}",
  },
  {
    name: "recruiter chat panel",
    sizeClass: "side",
    files: ["components/recruiter-chat.tsx"],
    skeleton: 'className="side"',
    filled: 'className="side"',
  },
  {
    name: "recruiter chat thread",
    sizeClass: "side-thread",
    files: ["components/recruiter-chat.tsx"],
    skeleton: 'className="side-thread"',
    filled: 'className="side-thread"',
  },
  {
    name: "recruiter chat skeleton",
    sizeClass: "side-skeleton",
    files: ["components/recruiter-chat.tsx"],
    skeleton: 'className="side-skeleton"',
    filled: 'className="side-thread"',
  },
  {
    name: "recruiter chat bubble",
    sizeClass: "bubble",
    files: ["components/recruiter-chat.tsx"],
    skeleton: 'className="bubble"',
    filled: "bubble ${row.item.role}",
  },
  {
    name: "login panel",
    sizeClass: "login",
    files: ["app/login/page.tsx"],
    skeleton: 'className="login"',
    filled: 'className="login"',
  },
  {
    name: "login action",
    sizeClass: "login-action",
    files: ["app/login/page.tsx"],
    skeleton: 'className="login-action"',
    filled: 'className="login-action"',
    minCount: 2,
  },
  {
    name: "profile form",
    sizeClass: "ficha",
    files: ["app/perfil/page.tsx"],
    skeleton: 'className="ficha skeleton"',
    filled: 'className="ficha"',
  },
  {
    name: "graph canvas",
    sizeClass: "langgraph-canvas",
    files: ["app/graph/page.tsx", "components/langgraph-diagram.tsx"],
    skeleton: 'className="langgraph-canvas skeleton"',
    filled: 'className="langgraph-canvas"',
  },
  {
    name: "graph node",
    sizeClass: "langgraph-node",
    files: ["app/graph/page.tsx", "components/langgraph-diagram.tsx"],
    skeleton: "langgraph-node kind-",
    filled: "langgraph-node kind-",
  },
  {
    name: "shell bar",
    sizeClass: "bar",
    files: ["components/shell.tsx"],
    skeleton: 'className="bar"',
    filled: 'className="bar"',
  },
  {
    name: "shell main",
    sizeClass: "wrap",
    files: ["components/shell.tsx"],
    skeleton: 'className="wrap"',
    filled: 'className="wrap"',
  },
  {
    name: "desk",
    sizeClass: "desk",
    files: ["components/board.tsx"],
    skeleton: 'className="desk"',
    filled: 'className="desk"',
  },
];

function read(rel: string) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function subjectHasClass(part: string, className: string) {
  if (part.includes("::")) return false;
  const compounds = part.trim().split(/[\s>+~]+/).filter(Boolean);
  const subject = compounds[compounds.length - 1] ?? "";
  const classes = subject.match(/\.([A-Za-z0-9_-]+)/g)?.map((item) => item.slice(1)) ?? [];
  return classes.includes(className);
}

function classBody(css: string, className: string) {
  const bodies: string[] = [];
  const re = /([^{}@]+)\{([^{}]*)\}/g;
  for (const match of css.matchAll(re)) {
    const selector = match[1] ?? "";
    if (selector.split(",").some((part) => subjectHasClass(part, className))) bodies.push(match[2] ?? "");
  }
  return bodies.join("\n");
}

function lastDecl(body: string, property: string) {
  const re = new RegExp(`${property}\\s*:\\s*([^;]+)`, "gi");
  let value: string | undefined;
  for (const match of body.matchAll(re)) value = match[1]?.trim();
  return value;
}

test("each region caps its box and shares that cap with its skeleton", () => {
  const css = read("app/globals.css");
  const shell = css.match(/html,\s*body\s*\{([^}]*)\}/)?.[1] ?? "";
  expect(shell, "html/body overflow-x").toMatch(/overflow-x:\s*clip/);
  expect(shell, "html/body").not.toMatch(/overflow\s*:\s*hidden/);
  expect(shell, "html/body").not.toMatch(/overflow-y\s*:\s*hidden/);

  for (const match of css.matchAll(/transition\s*:\s*([^;]+)/g)) {
    expect(match[1], "size is not animated").not.toMatch(/(^|[\s,])(width|height)([\s,]|$)/);
  }
  const motion = read("lib/motion.ts");
  expect(motion, "motion.ts").not.toMatch(/\b(width|height)\s*:/);

  for (const region of regions) {
    const body = classBody(css, region.sizeClass);
    expect(body, `${region.name} is missing a CSS rule for .${region.sizeClass}`).not.toBe("");
    const maxHeight = lastDecl(body, "max-height");
    const maxWidth = lastDecl(body, "max-width");
    expect(Boolean(maxHeight || maxWidth), `${region.name} needs max-height or max-width`).toBeTruthy();
    if (maxHeight) expect(maxHeight, `${region.name} max-height`).not.toBe("none");
    if (maxWidth) expect(maxWidth, `${region.name} max-width`).not.toBe("none");
    const overflow = lastDecl(body, "overflow");
    expect(["auto", "clip"], `${region.name} overflow`).toContain(overflow);

    const source = region.files.map((file) => read(file)).join("\n");
    expect(source, `${region.name} skeleton`).toContain(region.skeleton);
    expect(source, `${region.name} filled`).toContain(region.filled);
    if (region.minCount) {
      const count = source.split(region.filled).length - 1;
      expect(count, `${region.name} shared class count`).toBeGreaterThanOrEqual(region.minCount);
    }
  }
});

async function metrics(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return {
      maxHeight: style.maxHeight,
      maxWidth: style.maxWidth,
      overflowX: style.overflowX,
      overflowY: style.overflowY,
      height: Math.round(box.height),
      width: Math.round(box.width),
    };
  });
}

test("kanban skeleton column matches the filled column box", async ({ page }) => {
  await page.route("**/api/candidates", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 900));
    await route.continue();
  });
  const session = await page.request.post("/api/session", { data: { e2e: true } });
  expect(session.ok()).toBeTruthy();
  await page.goto("/candidatos");
  const skeleton = page.locator(".board.skeleton .column").first();
  await expect(skeleton, "kanban column skeleton").toBeVisible();
  const loading = await metrics(page, ".board.skeleton .column");
  const filled = page.locator(".board:not(.skeleton) .column").first();
  await expect(filled, "kanban column filled").toBeVisible();
  const ready = await metrics(page, ".board:not(.skeleton) .column");
  expect(ready.maxHeight, "kanban column max-height").toBe(loading.maxHeight);
  expect(ready.maxWidth, "kanban column max-width").toBe(loading.maxWidth);
  expect(ready.overflowX, "kanban column overflow-x").toBe(loading.overflowX);
  expect(ready.overflowY, "kanban column overflow-y").toBe(loading.overflowY);
  expect(ready.height, "kanban column height").toBe(loading.height);
  expect(["auto", "clip", "scroll"], "kanban column overflow").toContain(ready.overflowY);
});

test("capped regions scroll inside the box", async ({ page }) => {
  await page.goto("/login");
  const root = await page.evaluate(() => {
    const html = getComputedStyle(document.documentElement);
    const body = getComputedStyle(document.body);
    return { htmlX: html.overflowX, htmlY: html.overflowY, bodyX: body.overflowX, bodyY: body.overflowY };
  });
  expect(root.htmlX, "html overflow-x").toBe("clip");
  expect(root.bodyX, "body overflow-x").toBe("clip");
  expect(root.htmlY, "html overflow-y").not.toBe("hidden");
  expect(root.bodyY, "body overflow-y").not.toBe("hidden");

  const login = await page.locator(".login").evaluate((el) => {
    const before = el.getBoundingClientRect().height;
    const extra = document.createElement("p");
    extra.textContent = "linea ".repeat(400);
    el.appendChild(extra);
    const after = el.getBoundingClientRect().height;
    const style = getComputedStyle(el);
    return {
      before: Math.round(before),
      after: Math.round(after),
      scrolls: el.scrollHeight > el.clientHeight + 1,
      overflowY: style.overflowY,
      maxHeight: style.maxHeight,
    };
  });
  expect(login.maxHeight, "login panel max-height").not.toBe("none");
  expect(["auto", "clip", "scroll"], "login panel overflow").toContain(login.overflowY);
  expect(login.after, "login panel grew").toBe(login.before);
  expect(login.scrolls, "login panel scrolls inside").toBeTruthy();

  const session = await page.request.post("/api/session", { data: { e2e: true } });
  expect(session.ok()).toBeTruthy();
  await page.goto("/candidatos");
  await expect(page.locator(".column-cards").first()).toBeVisible();
  const column = await page.locator(".column").first().evaluate((el) => {
    const before = Math.round(el.getBoundingClientRect().height);
    const cards = el.querySelector(".column-cards");
    if (!cards) return { before, after: before, scrolls: false };
    for (let index = 0; index < 24; index += 1) {
      const extra = document.createElement("li");
      extra.className = "px-2 py-1";
      extra.textContent = `tarjeta ${index} `.repeat(8);
      cards.appendChild(extra);
    }
    return {
      before,
      after: Math.round(el.getBoundingClientRect().height),
      scrolls: cards.scrollHeight > cards.clientHeight + 1,
    };
  });
  expect(column.after, "kanban column grew").toBe(column.before);
  expect(column.scrolls, "kanban column list scrolls inside").toBeTruthy();

  await page.goto("/chat");
  const thread = await page.locator(".thread").evaluate((el) => {
    const before = Math.round(el.getBoundingClientRect().height);
    for (let index = 0; index < 12; index += 1) {
      const extra = document.createElement("p");
      extra.className = "bubble";
      extra.textContent = "mensaje ".repeat(80);
      el.appendChild(extra);
    }
    const bubble = el.lastElementChild as HTMLElement;
    const bubbleStyle = getComputedStyle(bubble);
    return {
      before,
      after: Math.round(el.getBoundingClientRect().height),
      scrolls: el.scrollHeight > el.clientHeight + 1,
      bubbleScrolls: bubble.scrollHeight > bubble.clientHeight + 1,
      bubbleMax: bubbleStyle.maxHeight,
      bubbleOverflow: bubbleStyle.overflowY,
    };
  });
  expect(thread.after, "public chat thread grew").toBe(thread.before);
  expect(thread.scrolls, "public chat thread scrolls inside").toBeTruthy();
  expect(thread.bubbleScrolls, "public chat bubble scrolls inside").toBeTruthy();
  expect(thread.bubbleMax, "public chat bubble max-height").not.toBe("none");
  expect(["auto", "clip", "scroll"], "public chat bubble overflow").toContain(thread.bubbleOverflow);

  await page.goto("/graph");
  await expect(page.locator(".langgraph-canvas").first()).toBeVisible();
  const canvas = await metrics(page, ".langgraph-canvas");
  expect(canvas.maxHeight, "graph canvas max-height").not.toBe("none");
  expect(["auto", "clip", "scroll"], "graph canvas overflow").toContain(canvas.overflowY);
});
