// checks/journeys.mjs
// Announce Check journeys for Clearly: what a screen reader user hears when
// the answer goes wrong. No Gemini key needed; the answer is faked in the page.
//
//   npm run dev                      (in another terminal)
//   npm run check:journeys
//
// Needs Announce Check next to this repo (../announce_check), or set
// ANNOUNCE_CHECK_DIR. Set ANNOUNCE_CHECK_CHROMIUM to use an installed Chrome.

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, webkit } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const acDir = process.env.ANNOUNCE_CHECK_DIR || path.join(here, "..", "..", "announce_check");
const { watchAnnouncements } = await import(pathToFileURL(path.join(acDir, "lib", "journey.mjs")).href);

const URL = process.env.CLEARLY_URL || "http://localhost:5173/";

// ---------- Fake answers ----------
// Runs inside the page before Clearly loads. It replaces fetch("/api/answer")
// with a stream we control, so each journey can break the answer on purpose.
function fakeAnswer(scenario) {
  localStorage.setItem("clearly-onboarded", "yes"); // skip the welcome screen
  localStorage.setItem("clearly-mode", "Skim");
  const LINES = [
    "TITLE: Cooking a steak at home",
    "STEP: Dry and season it | Pat the steak dry, then salt it well.",
    "STEP: Get the pan very hot | Heat a heavy pan until it just starts to smoke.",
    "STEP: Sear and rest | Cook two to three minutes a side, then rest it five minutes.",
    "SUMMARY: Dry it, salt it, sear it hot, and let it rest.",
  ];
  const realFetch = window.fetch;
  let asks = 0; // how many questions this page has sent
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.fetch = async (input, init) => {
    if (!String(input).includes("/api/answer")) return realFetch(input, init);
    const enc = new TextEncoder();
    asks++;
    if (scenario === "hang" || (scenario === "empty-then-hang" && asks > 1)) {
      // The answer starts but no text ever arrives
      return new Response(new ReadableStream({}), { status: 200 });
    }
    if (scenario === "empty" || scenario === "empty-then-hang") {
      // The server answered "OK" but sent no text at all
      return new Response("", { status: 200 });
    }
    const gap = scenario === "slow" ? 900 : 250;
    const body = new ReadableStream({
      async start(controller) {
        for (let i = 0; i < LINES.length; i++) {
          await wait(gap);
          if (scenario === "drop" && i === 3) {
            // Wi-Fi drops after two steps arrived
            controller.error(new TypeError("network error"));
            return;
          }
          controller.enqueue(enc.encode(LINES[i] + "\n"));
        }
        controller.close();
      },
    });
    return new Response(body, { status: 200 });
  };
}

// Where focus is, in words
const focusName = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "page (nothing focused)";
    if (el.id === "question") return `question box ("${el.value}")`;
    return `${el.tagName.toLowerCase()} "${(el.textContent || "").trim().slice(0, 40)}"`;
  });

const inputValue = (page) => page.inputValue("#question");

// ---------- Journeys ----------
const results = [];
function expect(journey, name, ok, detail) {
  results.push({ journey, name, ok, detail });
}

async function run(scenario, title, body) {
  const exe = process.env.ANNOUNCE_CHECK_CHROMIUM;
  const browser = exe ? await chromium.launch({ executablePath: exe }) : await webkit.launch();
  const page = await browser.newPage();
  await page.addInitScript(fakeAnswer, scenario);
  const watch = await watchAnnouncements(page);
  await page.goto(URL);
  await page.waitForSelector("#question");
  await body(page, watch);
  console.log(`\n=== ${title} ===\n${watch.report()}`);
  await browser.close();
}

const heard = (step) =>
  step.announcements.filter((e) => e.status !== "missed" && e.status !== "issue").map((e) => e.text).join(" | ");

// 1. Dropped connection: two steps arrive, then the stream errors
await run("drop", "Journey 1: connection drops partway through", async (page, watch) => {
  const s = await watch.step("Ask a question, connection drops after 2 steps", async () => {
    await page.fill("#question", "How do I cook a steak?");
    await page.press("#question", "Enter");
  });
  const h = heard(s);
  expect("drop", "says it went wrong and how to retry", /went wrong/i.test(h) && /Enter/i.test(h), h);
  expect("drop", "question is back in the box for retry", (await inputValue(page)) === "How do I cook a steak?", await inputValue(page));
  expect("drop", "the 2 steps that arrived are still on screen", (await page.locator("ol.steps li").count()) === 2, `${await page.locator("ol.steps li").count()} steps`);
});

// 2. Empty reply: the server says OK but sends nothing
await run("empty", "Journey 2: empty reply", async (page, watch) => {
  const s = await watch.step("Ask a question, nothing comes back", async () => {
    await page.fill("#question", "How do I cook a steak?");
    await page.press("#question", "Enter");
  });
  const h = heard(s);
  expect("empty", "does not say \"0 steps\"", !/\b0 steps\b/i.test(h), h);
  expect("empty", "says nothing came back and Enter retries", /nothing came back/i.test(h) && /Enter/i.test(h), h);
  const msg = s.announcements.find((e) => /nothing came back/i.test(e.text));
  expect("empty", "that message is clearly heard, not \"at risk\"", msg?.status === "announced", msg ? `${msg.status} (${msg.rule})` : "not found");
  expect("empty", "question is back in the box for retry", (await inputValue(page)) === "How do I cook a steak?", await inputValue(page));
  expect("empty", "focus stays in the question box", (await focusName(page)).startsWith("question box"), await focusName(page));
});

// 3. Typing while the answer finishes: focus must not be pulled away
await run("slow", "Journey 3: typing the next question while the answer finishes", async (page, watch) => {
  const s = await watch.step("Ask, then start typing a follow-up before the answer finishes", async () => {
    await page.fill("#question", "How do I cook a steak?");
    await page.press("#question", "Enter");
    await page.waitForTimeout(1500);
    await page.type("#question", "what about chick", { delay: 40 });
  });
  await page.keyboard.type("en"); // keep typing after it finished
  const h = heard(s);
  expect("typing", "announces the answer is ready", /Answer ready/i.test(h), h);
  expect("typing", "focus stayed in the question box", (await focusName(page)).startsWith("question box"), await focusName(page));
  expect("typing", "no keystrokes were lost", (await inputValue(page)) === "what about chicken", await inputValue(page));
});

// 4. Control: not typing, so focus should move to the answer as before
await run("ok", "Journey 4 (control): normal answer, not typing", async (page, watch) => {
  const s = await watch.step("Ask a question and wait", async () => {
    await page.fill("#question", "How do I cook a steak?");
    await page.press("#question", "Enter");
  });
  const h = heard(s);
  expect("control", "announces \"Answer ready. 3 steps.\"", /Answer ready\. 3 steps/i.test(h), h);
  expect("control", "focus moves to the answer title", (await focusName(page)).startsWith("h1"), await focusName(page));
});

// 5. Two messages 50 ms apart: only the newest should reach the live region
await run("hang", "Journey 5: two announcements 50 ms apart", async (page, watch) => {
  const s = await watch.step("Press Option M twice, very fast", () =>
    page.evaluate(async () => {
      const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { altKey: true, code: "KeyM" }));
      press();
      await new Promise((r) => setTimeout(r, 50));
      press();
    })
  );
  const all = s.announcements.map((e) => `${e.status}: ${e.text}`).join(" | ");
  expect("burst", "only the newest message is sent, nothing is cut off", s.announcements.length === 1 && /Mode: Quiet/.test(all), all);
});

// 6. Retrying right after an empty reply: the old "Nothing came back" must not
// arrive while the new question is being answered
await run("empty-then-hang", "Journey 6: retry straight after an empty reply", async (page, watch) => {
  const s = await watch.step("Ask, get nothing, press Enter again after 0.4 s", async () => {
    await page.fill("#question", "How do I cook a steak?");
    await page.press("#question", "Enter");
    await page.waitForTimeout(400);
    await page.press("#question", "Enter");
  });
  const h = heard(s);
  expect("retry", "the old \"Nothing came back\" message is cancelled", !/nothing came back/i.test(h), h);
});

// 7. A new question just before the 5 second mark: "Still working" belongs to
// the first question, so it must not cut off the second "Generating answer."
await run("hang", "Journey 7: new question just before \"Still working\"", async (page, watch) => {
  const s = await watch.step("Ask, wait 4.9 s, ask something else", async () => {
    await page.fill("#question", "How do I cook a steak?");
    await page.press("#question", "Enter");
    await page.waitForTimeout(4860);
    await page.fill("#question", "How do I cook rice?");
    await page.press("#question", "Enter");
  });
  const all = s.announcements.map((e) => `${e.status}: ${e.text}`).join(" | ");
  expect("restart", "\"Still working\" does not follow the new question right away", !/Still working/.test(all), all);
});

// ---------- Summary ----------
console.log("\n=== Expectations ===");
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  [${r.journey}] ${r.name}${r.ok ? "" : `\n        got: ${r.detail}`}`);
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} of ${results.length} passed.`);
process.exit(failed ? 1 : 0);
