// checks/agent.mjs
// Announce Check journeys for the agent demo (?view=agent). Setup is the same
// as checks/journeys.mjs. These check what Clearly sends, not what VoiceOver says.
//
//   npm run dev            (in another terminal)
//   npm run check:agent

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const acDir = process.env.ANNOUNCE_CHECK_DIR || path.join(here, "..", "..", "announce_check");
const { watchAnnouncements } = await import(pathToFileURL(path.join(acDir, "lib", "journey.mjs")).href);
const URL = new globalThis.URL("?view=agent", process.env.CLEARLY_URL || "http://localhost:5173/").href;

const results = [];
const expect = (journey, name, ok, detail) => results.push({ journey, name, ok, detail });
const said = (s) => s.announcements.map((e) => `${e.region.includes("alert") ? "INTERRUPT" : "polite"} ${e.status}: ${e.text}`);
const title = (page) => page.textContent("#agent-title");
const focusId = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

async function run(name, body) {
  const exe = process.env.ANNOUNCE_CHECK_CHROMIUM;
  const browser = exe ? await chromium.launch({ executablePath: exe }) : await webkit.launch();
  const page = await browser.newPage();
  const watch = await watchAnnouncements(page);
  await page.goto(URL);
  await page.waitForSelector("#request");
  await body(page, watch);
  console.log(`\n=== ${name} ===\n${watch.steps.map((s) => `${s.step}\n${said(s).map((l) => `   ${l}`).join("\n")}`).join("\n")}`);
  await browser.close();
}

const ask = (page) => page.press("#request", "Enter");
const waitFor = (page, text) => page.waitForFunction((t) => document.querySelector("#agent-title")?.textContent === t, text, { timeout: 15000 });

await run("Agent 1: ask, approve, done", async (page, watch) => {
  const a = await watch.step("Ask and wait for the request", async () => {
    await ask(page);
    await page.type("#request", "next thing", { delay: 30 }); // typing when it interrupts
    await waitFor(page, "Needs your approval");
  });
  const lines = said(a);
  expect("approve", "planning is announced politely", lines.some((l) => /^polite.*Planning/.test(l)), lines.join(" | "));
  expect("approve", "tools are not announced one by one", !lines.some((l) => /train search|price check|seat check/i.test(l)), lines.join(" | "));
  expect("approve", "\"Still working\" is said once", lines.filter((l) => /Still working/.test(l)).length === 1, lines.join(" | "));
  expect("approve", "only the approval interrupts, and it comes last", lines.filter((l) => l.startsWith("INTERRUPT")).length === 1 && /^INTERRUPT announced: Approval needed/.test(lines.at(-1)), lines.join(" | "));
  expect("approve", "focus stays in the box while typing", (await focusId(page)) === "request" && (await page.inputValue("#request")) === "next thing", await focusId(page));

  await page.waitForTimeout(6000);
  expect("approve", "it waits, and does nothing without an answer", (await title(page)) === "Needs your approval", await title(page));
  await page.keyboard.press("Alt+KeyA");
  expect("approve", "Option A goes to the request without approving", (await focusId(page)) === "agent-title" && (await title(page)) === "Needs your approval", `${await focusId(page)} / ${await title(page)}`);

  const b = await watch.step("Approve", async () => {
    await page.click("text=Approve and pay $112");
    await waitFor(page, "Done");
  });
  const after = said(b).join(" | ");
  expect("approve", "says it's booking, then done, both politely", /polite announced: Approved.*polite announced: Done/.test(after) && !/INTERRUPT/.test(after), after);
  expect("approve", "focus isn't lost when the button goes away", (await focusId(page)) === "agent-title", await focusId(page));
  expect("approve", "the old request is cleared from the page", (await page.textContent('[role="alert"]')) === "", await page.textContent('[role="alert"]'));
});

await run("Agent 2: Escape while it waits", async (page, watch) => {
  await ask(page);
  await waitFor(page, "Needs your approval");
  const s = await watch.step("Press Escape", () => page.keyboard.press("Escape"));
  expect("stop", "says nothing was bought", /Stopped\. Nothing was bought/.test(said(s).join()), said(s).join());
  await page.waitForTimeout(4000);
  expect("stop", "the agent stays stopped", (await title(page)) === "Stopped", await title(page));
});

await run("Agent 3: stopped early, just before the request", async (page, watch) => {
  const s = await watch.step("Ask, then Escape while it searches", async () => {
    await ask(page);
    await page.waitForTimeout(3000);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(7000);
  });
  expect("early", "it never asks for approval after being stopped", !/Approval needed/.test(said(s).join()) && (await title(page)) === "Stopped", said(s).join(" | "));
});

await run("Agent 4: the booking fails", async (page, watch) => {
  await page.check("input[type=checkbox]");
  await ask(page);
  await waitFor(page, "Needs your approval");
  const s = await watch.step("Approve, then the train site fails", async () => {
    await page.click("text=Approve and pay $112");
    await waitFor(page, "Nothing was bought");
  });
  const lines = said(s).join(" | ");
  expect("fail", "says politely that nothing was bought", /polite announced: Nothing was bought/.test(lines) && !/INTERRUPT/.test(lines), lines);
  expect("fail", "the request is back in the box", (await page.inputValue("#request")).startsWith("Book four"), await page.inputValue("#request"));
});

console.log("\n=== Expectations ===");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  [${r.journey}] ${r.name}${r.ok ? "" : `\n        got: ${r.detail}`}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} passed.`);
process.exit(failed ? 1 : 0);
