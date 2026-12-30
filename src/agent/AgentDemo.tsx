import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import "../App.css";
import "./agent.css";
import { ANNOUNCEMENTS, BOOKING_TOOL, SEARCH_TOOLS } from "./states";
import type { AgentState, Tool } from "./states";
import { useAgentAnnouncer } from "./useAgentAnnouncer";

// A pretend agent that books train tickets. It follows a fixed script on
// timers: no AI, no real train site, no payment. What's real is what it
// announces, where focus goes, and that it can't act without approval.

const EXAMPLE = "Book four train tickets to San Antonio for March 14";
const STILL_WORKING = "Still working.";

const ICONS: Record<AgentState, string> = {
  planning: "M5 6h10M5 10h10M5 14h6",
  usingTool: "M4 10h11M11 6l4 4-4 4",
  needsApproval: "M7.5 7.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M10 14.6v.1",
  done: "M4.5 10.5l3.5 3.5 7.5-8",
  failed: "M10 5v6.5M10 14.6v.1",
  stopped: "M6 6l8 8M14 6l-8 8",
};

export default function AgentDemo() {
  const [state, setState] = useState<AgentState | null>(null); // null = not started
  const [tool, setTool] = useState<Tool>(SEARCH_TOOLS[0]);
  const [request, setRequest] = useState(EXAMPLE);
  const [asked, setAsked] = useState("");
  const [willFail, setWillFail] = useState(false);
  const { politeText, urgentText, announce, interrupt, clearInterrupt } = useAgentAnnouncer();

  const inputRef = useRef<HTMLInputElement>(null);
  const cardRef = useRef<HTMLHeadingElement>(null);
  const stepTimer = useRef<number | undefined>(undefined); // the agent's next move
  const willFailRef = useRef(false); // the script reads the latest choice when it books

  const isWorking = state === "planning" || state === "usingTool";
  const isBooking = state === "usingTool" && tool === BOOKING_TOOL;
  // Once the booking is being made, "Stop" couldn't honestly promise anything
  const canStop = (isWorking && !isBooking) || state === "needsApproval";
  const isRunning = isWorking || state === "needsApproval";

  // Every state change goes through here, so none can skip its announcement
  function enter(next: AgentState) {
    setState(next);
    const spoken = ANNOUNCEMENTS[next];
    if (spoken.how === "interrupt") interrupt(spoken.message);
    if (spoken.how === "polite") announce(spoken.message);
  }

  // Only one next move can be waiting, so a stopped agent can't carry on
  function later(move: () => void, ms: number) {
    window.clearTimeout(stepTimer.current);
    stepTimer.current = window.setTimeout(move, ms);
  }
  useEffect(() => () => window.clearTimeout(stepTimer.current), []);

  // Same rule as the chat: never pull focus from someone who is typing
  function isTyping() {
    const input = inputRef.current;
    return input !== null && document.activeElement === input && input.value.length > 0;
  }

  function focusCard() {
    setTimeout(() => cardRef.current?.focus(), 30);
  }

  // ---------- The agent's script ----------
  function start(text: string) {
    setAsked(text);
    // Clear the box, but never wipe something new they've started typing
    setRequest((current) => (current.trim() === text ? "" : current));
    enter("planning");
    later(() => runTools(0), 1500);
  }

  function runTools(index: number) {
    if (index === SEARCH_TOOLS.length) {
      enter("needsApproval"); // no timer is set here: it waits for an answer
      return;
    }
    setTool(SEARCH_TOOLS[index]);
    enter("usingTool");
    later(() => runTools(index + 1), SEARCH_TOOLS[index].ms);
  }

  function finish() {
    if (willFailRef.current) {
      setRequest((current) => (current.trim() ? current : asked));
      enter("failed");
      return;
    }
    enter("done");
    if (!isTyping()) focusCard();
  }

  // ---------- The person's answers ----------
  function approve() {
    clearInterrupt();
    setTool(BOOKING_TOOL);
    enter("usingTool");
    announce("Approved. Booking now.");
    focusCard(); // the button they pressed is about to disappear
    later(finish, BOOKING_TOOL.ms);
  }

  function stop() {
    window.clearTimeout(stepTimer.current);
    clearInterrupt();
    enter("stopped");
    focusCard();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const text = request.trim();
    if (!text) return;
    if (isRunning) {
      announce(
        isBooking
          ? "The booking is being made. You can ask again when it's finished."
          : "The agent is still busy. Press Escape to stop it first."
      );
      return;
    }
    start(text);
  }

  // After 5 quiet seconds, say it's still working, once
  useEffect(() => {
    if (!isWorking || politeText === STILL_WORKING) return;
    const timer = window.setTimeout(() => announce(STILL_WORKING), 5000);
    return () => window.clearTimeout(timer);
  }, [isWorking, politeText, announce]);

  // ---------- Keyboard ----------
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.altKey && e.code === "KeyA" && state !== null) {
        e.preventDefault();
        cardRef.current?.focus(); // goes to the card; it never approves
      } else if (e.key === "Escape" && canStop) {
        e.preventDefault();
        stop();
      } else if (e.key === "Escape" && isBooking) {
        announce("The booking is already being made, so it can't be stopped.");
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  // ---------- What's on screen ----------
  const cards: Record<AgentState, { title: string; body: ReactNode }> = {
    planning: { title: "Planning", body: "Working out the steps for your trip." },
    usingTool: { title: `Using a tool: ${tool.name}`, body: tool.detail },
    needsApproval: {
      title: "Needs your approval",
      body: "Buy 4 train tickets to San Antonio, March 14 at 9:00 am. Total $112, refundable until March 10.",
    },
    done: { title: "Done", body: "4 train tickets booked for March 14." },
    failed: {
      title: "Nothing was bought",
      body: "The train site didn't respond, so the booking stopped before payment.",
    },
    stopped: { title: "Stopped", body: "Nothing was bought." },
  };

  return (
    <div className="app">
      <div className="visually-hidden" role="status" aria-live="polite">{politeText}</div>
      <div className="visually-hidden" role="alert">{urgentText}</div>

      <header className="top-bar">
        <div className="wordmark">
          <span className="dot" aria-hidden="true" />
          Clearly
        </div>
      </header>

      <main className="conversation agent">
        <h1>Agent demo</h1>
        <p className="muted">
          A pretend agent with a fixed script. It gives the same result whatever you type, and
          nothing is really bought.
        </p>

        {state !== null && (
          <>
            <p className="user-message">
              <span className="visually-hidden">You asked: </span>
              {asked}
            </p>

            <section className={`agent-card ${state}`} aria-labelledby="agent-title">
              <div className="step-header">
                <span className="agent-icon" aria-hidden="true">
                  <svg viewBox="0 0 20 20" width="20" height="20"><path d={ICONS[state]} /></svg>
                </span>
                <h2 id="agent-title" className="agent-title" ref={cardRef} tabIndex={-1}>
                  {cards[state].title}
                </h2>
              </div>
              <p className="agent-body">{cards[state].body}</p>
              {state === "needsApproval" && (
                <div className="agent-actions">
                  <button type="button" className="send" onClick={approve}>Approve and pay $112</button>
                  <button type="button" className="agent-secondary" onClick={stop}>Don't buy</button>
                </div>
              )}
              {state === "failed" && (
                <div className="agent-actions">
                  <button
                    type="button"
                    className="agent-secondary"
                    onClick={() => { start(asked); focusCard(); }}
                  >
                    Try again
                  </button>
                </div>
              )}
            </section>

            <div className="shortcut-bar">
              <button
                type="button"
                className="shortcut"
                onClick={() => cardRef.current?.focus()}
                aria-keyshortcuts="Alt+A"
              >
                <kbd aria-hidden="true">⌥A</kbd> Go to agent status
              </button>
              {canStop && (
                <button type="button" className="shortcut" onClick={stop} aria-keyshortcuts="Escape">
                  <kbd aria-hidden="true">Esc</kbd> Stop
                </button>
              )}
            </div>
          </>
        )}

        <form className="composer" onSubmit={handleSubmit}>
          <label htmlFor="request" className="visually-hidden">Ask the agent to do something</label>
          <input
            id="request"
            ref={inputRef}
            type="text"
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            placeholder={`For example: ${EXAMPLE}`}
            autoComplete="off"
          />
          <button type="submit" className="send">Send</button>
        </form>

        <label className="agent-option">
          <input
            type="checkbox"
            checked={willFail}
            onChange={(e) => {
              setWillFail(e.target.checked);
              willFailRef.current = e.target.checked;
            }}
          />
          Make the booking fail
        </label>
      </main>
    </div>
  );
}
