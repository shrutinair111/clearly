import { useCallback, useRef, useState } from "react";

// Two live regions: a polite one, and one that interrupts. Both must be in the
// page from the start. Each works like Clearly's announce(): empty the region,
// then set the message 100 ms later.
export function useAgentAnnouncer() {
  const [politeText, setPoliteText] = useState("");
  const [urgentText, setUrgentText] = useState("");
  const politeTimer = useRef<number | undefined>(undefined);
  const urgentTimer = useRef<number | undefined>(undefined);

  const announce = useCallback((message: string) => {
    window.clearTimeout(politeTimer.current);
    setPoliteText("");
    politeTimer.current = window.setTimeout(() => setPoliteText(message), 100);
  }, []);

  // An interruption also cancels a polite message that's still waiting,
  // so "Still working" can't follow "Approval needed".
  const interrupt = useCallback((message: string) => {
    window.clearTimeout(politeTimer.current);
    window.clearTimeout(urgentTimer.current);
    setUrgentText("");
    urgentTimer.current = window.setTimeout(() => setUrgentText(message), 100);
  }, []);

  // Once the request is answered, remove it, so nobody finds an old
  // "Approval needed" while reading through the page.
  const clearInterrupt = useCallback(() => {
    window.clearTimeout(urgentTimer.current);
    setUrgentText("");
  }, []);

  return { politeText, urgentText, announce, interrupt, clearInterrupt };
}
