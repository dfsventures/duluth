// Scripted smoke test for serve-prod.ts --smoke (Part 51, WS201 step 4): drives the local production
// build headless and reports what worked. Writes only to molly_local (a draft update, a memo section
// edit, a comment), through the app itself. Nothing can leave this Mac (env.ts).
//
// Checks: /login, an admin list, a company record, the update editor (type, bold, link box, paste),
// a chart page, /lp/login, the memo editor (type, paste), posting a comment. Every browser console
// warning or error and every page error is collected; the caller adds the server log.

type Result = { step: string; ok: boolean; note?: string };

export async function runSmoke(opts: {
  chromium: any;
  base: string;
  cookie: { name: string; value: string };
  ids: { companyId: string; fundId: string | null; memoId: string | null; sentUpdateId: string | null };
}): Promise<{ results: Result[]; consoleLines: string[] }> {
  const { chromium, base, cookie, ids } = opts;
  const results: Result[] = [];
  const consoleLines: string[] = [];
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: cookie.name, value: cookie.value, url: base, httpOnly: true, sameSite: "Lax" }]);
  const page = await context.newPage();
  let where = "";
  page.on("console", (m: any) => {
    if (m.type() === "error" || m.type() === "warning") consoleLines.push(`[${where}] ${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e: any) => consoleLines.push(`[${where}] pageerror: ${e.message}`));

  async function step(name: string, fn: () => Promise<string | void>) {
    where = name;
    try {
      const note = await fn();
      results.push({ step: name, ok: true, note: note || undefined });
    } catch (e) {
      results.push({ step: name, ok: false, note: e instanceof Error ? e.message.split("\n")[0] : String(e) });
    }
  }

  async function load(path: string, expectText?: RegExp) {
    const res = await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
    if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()}`);
    if (expectText) await page.getByText(expectText).first().waitFor({ timeout: 10_000 });
    return `HTTP ${res.status()}, landed on ${new URL(page.url()).pathname}`;
  }

  /** Pastes text into the focused element the way a browser does (a paste event with clipboard data). */
  async function pasteText(text: string, html?: string) {
    await page.evaluate(
      ({ text, html }: { text: string; html?: string }) => {
        const dt = new DataTransfer();
        dt.setData("text/plain", text);
        if (html) dt.setData("text/html", html);
        const target = document.activeElement ?? document.body;
        const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
        const handled = !target.dispatchEvent(ev);
        // A plain textarea has no paste handler; insert the text the way the browser's default would.
        if (!handled && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement)) {
          document.execCommand("insertText", false, text);
        }
      },
      { text, html }
    );
  }

  // A fresh context without the session cookie for the signed-out pages.
  const anon = await browser.newContext();
  const anonPage = await anon.newPage();
  anonPage.on("console", (m: any) => {
    if (m.type() === "error" || m.type() === "warning") consoleLines.push(`[${where}] ${m.type()}: ${m.text()}`);
  });
  anonPage.on("pageerror", (e: any) => consoleLines.push(`[${where}] pageerror: ${e.message}`));
  await step("/login (signed out)", async () => {
    const res = await anonPage.goto(`${base}/login`, { waitUntil: "networkidle" });
    if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()}`);
    await anonPage.locator('input[type="email"]').first().waitFor({ timeout: 10_000 });
    return `HTTP ${res.status()}, email field shown`;
  });
  await step("/lp/login (signed out)", async () => {
    const res = await anonPage.goto(`${base}/lp/login`, { waitUntil: "networkidle" });
    if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status()}`);
    await anonPage.locator("input").first().waitFor({ timeout: 10_000 });
    return `HTTP ${res.status()}`;
  });
  await anon.close();

  await step("admin list /admin/companies", () => load("/admin/companies", /Acme Robotics/));
  await step("company record", () => load(`/admin/companies/${ids.companyId}`, /Acme Robotics/));
  await step("chart page", async () => {
    const path = ids.fundId ? `/admin/funds/${ids.fundId}` : `/admin/companies/${ids.companyId}`;
    const note = await load(path);
    const svgs = await page.locator(".recharts-wrapper svg, .recharts-surface").count();
    if (svgs === 0) throw new Error(`${path}: no chart drawn`);
    // Hover the first chart so its tooltip renders (a React 19 risk named in the plan).
    await page.locator(".recharts-wrapper").first().hover();
    await page.waitForTimeout(300);
    return `${path}: ${svgs} chart surface(s); ${note}`;
  });

  // Update editor: type, bold, the link box, paste, then save as draft.
  await step("update editor: load", () => load(`/admin/companies/${ids.companyId}/updates/new`));
  const editor = page.locator(".ProseMirror").first();
  await step("update editor: type", async () => {
    await page.getByLabel("Title").fill("Smoke test draft");
    await page.getByLabel("Period").fill("2026-Q4");
    await editor.click();
    await page.keyboard.type("Plain words then ");
    await page.keyboard.press("Meta+b");
    await page.keyboard.type("bold words");
    await page.keyboard.press("Meta+b");
    await page.keyboard.type(" and back to plain.");
    const html = await editor.innerHTML();
    if (!/<strong>bold words<\/strong>/.test(html)) throw new Error(`bold not applied: ${html.slice(0, 200)}`);
    return "typed; Cmd+B made <strong>bold words</strong>";
  });
  await step("update editor: bold button", async () => {
    await page.keyboard.press("Enter");
    await page.keyboard.type("button bold");
    await page.keyboard.press("Shift+Home");
    await page.locator('button[title="Bold"]').first().click();
    const html = await editor.innerHTML();
    if (!/<strong>button bold<\/strong>/.test(html)) throw new Error(`toolbar Bold did not apply: ${html.slice(0, 300)}`);
    return "toolbar Bold applied";
  });
  await step("update editor: link box", async () => {
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("link me");
    await page.keyboard.press("Shift+Home");
    await page.locator('button[title="Add link"]').first().click();
    const field = page.getByLabel("Web address");
    await field.waitFor({ timeout: 5000 });
    await field.fill("example.org/smoke");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await field.waitFor({ state: "detached", timeout: 5000 });
    const href = await editor.locator("a").first().getAttribute("href");
    if (!href) throw new Error("no link in the editor after Save");
    // Reopen on the link: Remove link must show, then Cancel.
    await editor.locator("a").first().click();
    await page.locator('button[title="Add link"]').first().click();
    const remove = await page.getByRole("button", { name: "Remove link" }).count();
    await page.getByRole("button", { name: "Cancel" }).click();
    return `link saved as ${href}; reopened box ${remove ? "shows" : "does NOT show"} Remove link`;
  });
  await step("update editor: paste", async () => {
    await editor.click();
    await page.keyboard.press("Meta+ArrowDown");
    await page.keyboard.press("Enter");
    await pasteText("Pasted plain line", "<p>Pasted <b>rich</b> line</p>");
    await page.waitForTimeout(200);
    const text = await editor.innerText();
    if (!/Pasted/.test(text)) throw new Error("pasted text did not appear");
    return "pasted HTML clipboard appeared";
  });
  await step("update editor: save as draft", async () => {
    const wait = page.waitForResponse((r: any) => r.request().method() !== "GET" && /\/api\//.test(r.url()), { timeout: 15_000 });
    await page.getByRole("button", { name: "Save as draft" }).first().click();
    const res = await wait;
    if (res.status() >= 400) throw new Error(`save answered HTTP ${res.status()}`);
    await page.waitForLoadState("networkidle");
    return `saved (HTTP ${res.status()}), now on ${new URL(page.url()).pathname}`;
  });
  await step("update editor: image insert", async () => "SKIPPED here: storage is off locally; check on production after release");

  // Memo editor: plain Markdown textarea with Write / Preview.
  if (ids.memoId) {
    await step("memo editor: load", () => load(`/admin/memos/${ids.memoId}`));
    await step("memo editor: type, paste, save", async () => {
      await page.getByRole("button", { name: /^Edit / }).first().click();
      const area = page.locator("textarea").first();
      await area.waitFor({ timeout: 5000 });
      await area.click();
      await page.keyboard.press("Meta+ArrowDown");
      await page.keyboard.type("\n\nSmoke test line with **bold** and [a link](https://example.org).\n");
      await pasteText("Pasted into the memo.");
      const value = await area.inputValue();
      if (!/Smoke test line/.test(value) || !/Pasted into the memo/.test(value)) throw new Error("typed or pasted text missing");
      await page.getByRole("tab", { name: "Preview" }).click();
      await page.locator(".prose strong").first().waitFor({ timeout: 10_000 });
      await page.getByRole("tab", { name: "Write" }).click();
      const wait = page.waitForResponse((r: any) => r.request().method() !== "GET" && /\/api\//.test(r.url()), { timeout: 15_000 });
      await page.getByRole("button", { name: "Save section" }).click();
      const res = await wait;
      if (res.status() >= 400) throw new Error(`save answered HTTP ${res.status()}`);
      return `typed, pasted, preview showed bold, saved (HTTP ${res.status()})`;
    });
  } else {
    results.push({ step: "memo editor", ok: false, note: "no memo in molly_local" });
  }

  // Comment on a published update (email is off: the comment saves; the notification send fails quietly in the server log).
  if (ids.sentUpdateId) {
    await step("post a comment", async () => {
      await load(`/updates/${ids.sentUpdateId}`);
      await page.locator("#newComment").fill("Smoke test comment");
      const wait = page.waitForResponse((r: any) => r.request().method() === "POST" && /\/comments/.test(r.url()), { timeout: 15_000 });
      await page.getByRole("button", { name: /Post Comment/i }).click();
      const res = await wait;
      if (res.status() >= 400) throw new Error(`comment answered HTTP ${res.status()}`);
      await page.getByText("Smoke test comment").first().waitFor({ timeout: 10_000 });
      return `posted (HTTP ${res.status()}) and shown in the list`;
    });
  } else {
    results.push({ step: "post a comment", ok: false, note: "no published update in molly_local" });
  }

  await browser.close();
  return { results, consoleLines };
}
