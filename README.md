# Clearly

Clearly is an AI chat built for people who use screen readers. It makes AI answers easy to follow by ear: it tells you when an answer starts and finishes, how many steps it has, and lets you move through it one step at a time.

Most AI chats stream text into the page a few words at a time. Screen readers either stay silent, read every fragment, or drop sentences. Clearly listens for finished sections instead and announces each one once, when it is ready.

## What works today

- **Real answers from Gemini, streamed.** A small server function (`api/answer.ts`) sends your question to Gemini and streams the reply back. The API key stays on the server.
- **Answers in a fixed shape.** Gemini is asked to reply as a `TITLE`, 2 to 6 `STEP` lines, and a `SUMMARY`. Clearly reads the stream line by line, so it knows exactly when each step is finished.
- **Three listening modes**, chosen on a welcome screen and changed anytime with Option M:
  - **Skim:** the summary and step titles first, details on request.
  - **Study:** each step read in full, one at a time.
  - **Quiet:** only says when an answer starts and finishes.
- **Keyboard control for everything:**

  | Keys | Action |
  | --- | --- |
  | Option N / Option B | Next / previous step |
  | Option D | Hear the current step's details |
  | Option R | Repeat the summary |
  | Option P | Pause or resume while an answer is being written |
  | Esc | Stop the answer |
  | Option M | Change mode |
  | / | Jump to the question box |
  | ? or Option / | Open or close the shortcuts panel |

- **Pause, resume, and stop.** Pausing holds new steps back so they don't interrupt you, then tells you how many arrived while you were paused.
- **Focus that follows the answer.** When an answer finishes or you move between steps, focus moves to the right heading or paragraph, so the screen reader picks up from there.
- **Errors you can hear.** If the answer fails partway, Clearly says so and puts your question back so Enter tries again. If nothing comes back at all, it says so instead of "0 steps".
- **Focus you keep.** If you start typing your next question while an answer finishes, Clearly announces that it's ready but leaves your cursor where it is.

## How announcements work

Clearly has one polite live region (`role="status"`) that exists from the moment the page loads. To announce something, it empties the region, then adds the new message 100 ms later. This came out of testing six approaches with VoiceOver in Safari; the others went silent, read every fragment, or dropped sentences. The same pattern is the fix inside [Announce Check](https://github.com/shrutinair111/announce_check).

## Run it locally

```bash
npm install
echo "GEMINI_API_KEY=your-key" > .env.local
npm run dev
```

Optional: set `GEMINI_MODEL` to use a different Gemini model. In development, Vite runs `api/answer.ts` for you; on Vercel, it runs as a serverless function.

## Checking what a screen reader hears

`checks/journeys.mjs` runs seven [Announce Check](https://github.com/shrutinair111/announce_check) journeys against a faked answer stream (no Gemini key needed): the connection dropping after two steps, an empty reply, typing a follow-up while the answer finishes, a normal answer as a control, and three about timing (two messages 50 ms apart, a retry straight after an empty reply, and a new question just before "Still working"). They check what gets announced and, where it matters, where focus ends up and whether the question is back in the box for a retry.

```bash
git clone https://github.com/shrutinair111/announce_check ../announce_check
(cd ../announce_check && npm install)
npm run dev                 # in another terminal
npm run check:journeys
```

Announce Check models VoiceOver; it isn't VoiceOver. Confirm changes with a real screen reader.

## Agent demo (in progress)

Add `?view=agent` to the address to open it. A pretend agent plans, uses tools, asks for approval and finishes, on a fixed script: no AI, no real train site, no payment. Only the approval request interrupts; tool use is silent. `src/agent/states.ts` holds every announcement in one table, and `npm run check:agent` checks them. This part has not been checked with VoiceOver yet.

## Built with

React 19, TypeScript, Vite, and the Gemini API.

## Status and limits

- Announcement behavior was tested by hand with VoiceOver on macOS. It has not been tested with NVDA, JAWS, or TalkBack, or with screen reader users.
- Shortcuts use the Option key, so they are designed for Mac first.
- Your chosen mode is saved in this browser only.

## Next

Clearly UI: an accessibility-first React component library for AI interfaces (streaming messages, stream controls, agent status), with Clearly as the reference app that uses it.
