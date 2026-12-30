// The agent's states, and how each one is announced. Every decision about what
// a screen reader is told lives in this one table, so it's easy to check.
//
// One question decides it: is the agent waiting on the person?
//   interrupt = it has stopped and only they can restart it
//   polite    = worth knowing, but it can wait for the end of a sentence
//   silent    = only progress; it's on screen if they want to look
//
// "stopped" is the sixth state: the person said no, or pressed Escape.
export type AgentState =
  | "planning"
  | "usingTool"
  | "needsApproval"
  | "done"
  | "failed"
  | "stopped";

type Announcement = { how: "polite" | "interrupt"; message: string } | { how: "silent" };

export const ANNOUNCEMENTS: Record<AgentState, Announcement> = {
  planning: { how: "polite", message: "Planning your trip. I'll ask before I buy anything." },
  usingTool: { how: "silent" },
  needsApproval: {
    how: "interrupt",
    message:
      "Approval needed. Buy 4 train tickets for $112? Nothing happens until you answer. Press Option A to review.",
  },
  done: { how: "polite", message: "Done. 4 train tickets booked for March 14." },
  failed: {
    how: "polite",
    message: "Nothing was bought. The train site didn't respond. Press Option A to review.",
  },
  stopped: { how: "polite", message: "Stopped. Nothing was bought." },
};

// What the pretend agent does before it asks. No real site is contacted.
export type Tool = { name: string; detail: string; ms: number };

export const SEARCH_TOOLS: Tool[] = [
  { name: "train search", detail: "Looking for 4 seats on March 14.", ms: 2500 },
  { name: "price check", detail: "Comparing 3 morning trains.", ms: 2500 },
  { name: "seat check", detail: "Checking 4 seats on the 9:00 am train.", ms: 2000 },
];

export const BOOKING_TOOL: Tool = { name: "booking", detail: "Buying 4 tickets.", ms: 2500 };
