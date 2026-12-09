// Screenshot a design mockup (docs/design/*.html with Direction/Mode/View toggles) in a few states.
// Usage: npm run shoot:mock -- memo-page-v1   (pictures go to .visual/mock-memo-page-v1/)
// Output must stay inside the repo (.visual/ is git-ignored).
// Toggles are buttons inside [data-g="dir"|"theme"|"view"] with data-v values (Nisat's mockup convention).
const { createRequire } = require("node:module");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const req = createRequire(path.join(os.homedir(), ".cache", "molly-visual", "package.json"));
const { chromium } = req("playwright");

// B-429 emails: `npm run shoot:mock -- emails` renders every email type (render-emails.ts, nothing is sent)
// and screenshots each at 375 and 680 wide, light and dark, plus a Gmail-forward imitation (no <style>,
// 12px page margin). Pictures, the HTML, sizes.txt, widths.txt and wording-check.txt go to .visual/emails/.
async function shootEmails(repo, outArg) {
  const out = path.resolve(outArg || path.join(".visual", "emails"));
  if (!out.startsWith(repo + path.sep)) {
    console.error(`Output must be inside the repo (${repo}); got ${out}`);
    process.exit(2);
  }
  const { execFileSync } = require("node:child_process");
  execFileSync(path.join(repo, "node_modules", ".bin", "tsx"), ["scripts/visual/render-emails.ts", out], { stdio: "inherit" });
  const files = fs.readdirSync(out).filter((f) => f.endsWith(".html")).sort();
  const browser = await chromium.launch();
  const widths = [];
  const errors = [];
  for (const f of files) {
    const name = f.replace(/\.html$/, "");
    const html = fs.readFileSync(path.join(out, f), "utf8");
    const variants = [
      { w: 375, scheme: "light" }, { w: 375, scheme: "dark" }, { w: 680, scheme: "light" }, { w: 680, scheme: "dark" },
      { w: 375, scheme: "light", forward: true },
    ];
    for (const v of variants) {
      const page = await browser.newPage({ viewport: { width: v.w, height: 800 }, colorScheme: v.scheme });
      page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
      let target = "file://" + path.join(out, f);
      if (v.forward) {
        const fwd = html.replace(/<style>[\s\S]*?<\/style>/i, "").replace(/<body([^>]*)>/i, '<body$1><div style="padding:12px;">').replace(/<\/body>/i, "</div></body>");
        const fwdFile = path.join(out, `${name}.forward.tmp.html`);
        fs.writeFileSync(fwdFile, fwd);
        target = "file://" + fwdFile;
      }
      await page.goto(target);
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => {
        const td = document.querySelectorAll("td.px")[1];
        const cs = td ? getComputedStyle(td) : null;
        const text = td ? Math.round(td.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) : -1;
        const btn = document.querySelector("a.btn-a");
        const b = btn ? btn.getBoundingClientRect() : null;
        const lightImg = document.querySelector("img.only-light");
        const darkImg = document.querySelector("img.only-dark");
        const shown = (el) => !!el && getComputedStyle(el).display !== "none" && el.naturalWidth > 0;
        return {
          text,
          scroll: document.documentElement.scrollWidth > window.innerWidth + 1 ? document.documentElement.scrollWidth : 0,
          button: b ? `${Math.round(b.width)}x${Math.round(b.height)}` : "-",
          wordmark: shown(lightImg) ? "light" : shown(darkImg) ? "dark" : "NONE",
        };
      });
      const label = v.forward ? "375-forward" : `${v.w}-${v.scheme}`;
      widths.push(`${name}\t${label}\ttext ${m.text}px\tbutton ${m.button}\twordmark ${m.wordmark}${m.scroll ? `\tSIDEWAYS SCROLL ${m.scroll}px` : ""}`);
      const file = path.join(out, `${name}__${label}.png`);
      await page.screenshot({ path: file, fullPage: true });
      await page.close();
    }
    fs.rmSync(path.join(out, `${name}.forward.tmp.html`), { force: true });
  }
  await browser.close();
  fs.writeFileSync(path.join(out, "widths.txt"), widths.join("\n") + "\n");
  console.log(`${files.length} emails, ${files.length * 5} pictures in ${out}`);
  console.log(widths.filter((l) => /SIDEWAYS|NONE/.test(l)).join("\n") || "No sideways scroll; wordmark visible everywhere.");
  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "No page errors.");
}

// B-429: `npm run shoot:mock -- email-wordmark` exports the transparent 2x email wordmark pair
// (176 x 56, shown at 88 x 28) from the v3 brand SVG into public/brand/. Uses sharp from the repo.
async function exportEmailWordmark(repo) {
  const sharp = require(path.join(repo, "node_modules", "sharp"));
  const svg = fs.readFileSync(path.join(repo, "docs/design/brand-assets/v3/molly/molly-wordmark.svg"), "utf8");
  const pairs = [
    // Light mode: dark letters with a faint white edge, so a client that darkens the page on its own keeps them readable.
    { file: "molly-email-wordmark-light.png", ink: "#15181D", edge: true },
    { file: "molly-email-wordmark-dark.png", ink: "#E9ECF0", edge: false },
  ];
  for (const p of pairs) {
    let s = svg.replace('fill="#14140F"', `fill="${p.ink}"`);
    if (p.edge) {
      // About 1px at the exported size (56px tall from 125.54 units), drawn behind the fill.
      s = s.replace(/<path /g, '<path stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="4.5" stroke-linejoin="round" paint-order="stroke" ');
    }
    const dest = path.join(repo, "public", "brand", p.file);
    await sharp(Buffer.from(s), { density: 300 })
      .resize(176, 56, { fit: "contain", position: "left", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(dest);
    console.log(dest);
  }
}

(async () => {
  // Takes a mockup name (memo-page-v1 → docs/design/memo-page-v1.html), so no paths are needed on the command line.
  const [nameArg, outArg] = process.argv.slice(2);
  const repo = process.cwd();
  if (nameArg === "emails") return shootEmails(repo, outArg);
  if (nameArg === "email-wordmark") return exportEmailWordmark(repo);
  const html = /[\\/]/.test(nameArg || "") ? nameArg : path.join("docs", "design", `${(nameArg || "").replace(/\.html$/, "")}.html`);
  const out = path.resolve(outArg || path.join(".visual", `mock-${path.basename(html, ".html")}`));
  if (!out.startsWith(repo + path.sep)) {
    console.error(`Output must be inside the repo (${repo}); got ${out}`);
    process.exit(2);
  }
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const errors = [];
  // Each shot is a list of [group, value] toggle clicks. Per-mockup lists; the default is the memo mockup's.
  const name = path.basename(html, ".html");
  const t = (dir, theme, view, extra = []) => [["dir", dir], ["theme", theme], ["view", view], ...extra];
  const SHOTS = {
    "page-types-v1": [
      ...["list", "detail", "editor"].flatMap((d) => [
        t(d, "light", "desktop"), t(d, "light", "wide"), t(d, "dark", "wide"), t(d, "light", "phone"),
        t(d, "light", "desktop", [["look", "old"]]), t(d, "light", "desktop", [["look", "now"]]),
      ]),
      t("list", "light", "wide", [["lw", "cap"]]),
      t("list", "light", "desktop", [["state", "filters"]]),
      t("list", "light", "desktop", [["state", "empty"]]),
      t("list", "light", "desktop", [["state", "scrolled"]]),
      t("detail", "light", "desktop", [["state", "long"]]),
      t("editor", "light", "desktop", [["state", "scrolled"]]),
      t("editor", "light", "desktop", [["state", "preview"]]),
      t("list", "light", "desktop", [["guides", "on"]]),
      t("editor", "light", "desktop", [["guides", "on"]]),
    ],
  };
  const shots = SHOTS[name] || [
    t("b", "light", "desktop"), t("b", "dark", "desktop"), t("a", "light", "desktop"),
    t("c", "light", "desktop"), t("b", "light", "phone"), t("b", "light", "print"),
  ];
  for (const clicks of shots) {
    const label = clicks.map(([, v]) => v).join("-");
    const wide = clicks.some(([g, v]) => g === "view" && v === "wide");
    const page = await browser.newPage({ viewport: wide ? { width: 1920, height: 1080 } : { width: 1440, height: 900 } });
    page.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
    await page.goto("file://" + path.resolve(html));
    for (const [g, v] of clicks) {
      await page.click(`[data-g="${g}"] button[data-v="${v}"]`, { timeout: 3000 }).catch((e) => errors.push(`click ${g}=${v}: ${e.message}`));
    }
    await page.waitForTimeout(300);
    const file = path.join(out, `${label}.png`);
    await page.screenshot({ path: file });
    console.log(file);
    await page.close();
  }
  await browser.close();
  console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "No page errors.");
})();
