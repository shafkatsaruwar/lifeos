"use client";

import { CalendarDays, CheckCircle2, Home, Menu, TimerReset } from "lucide-react";

const TABS = [
  { view: "Now", label: "Now", icon: TimerReset },
  { view: "Tasks", label: "Tasks", icon: CheckCircle2 },
  { view: "Calendar", label: "Calendar", icon: CalendarDays },
  { view: "Life", label: "Home", icon: Home },
] as const;

export type PhoneTab = (typeof TABS)[number]["view"];

/** The bottom bar on phones. Everything else is under More. */
export function PhoneBar({ view, homeOn, onGo, onMore }: { view: string; homeOn: boolean; onGo: (view: PhoneTab) => void; onMore: () => void }) {
  const tabs = TABS.filter((tab) => tab.view !== "Life" || homeOn);
  const elsewhere = !tabs.some((tab) => tab.view === view);
  return (
    <nav className="phone-bar" aria-label="Main" style={{ gridTemplateColumns: `repeat(${tabs.length + 1},1fr)` }}>
      {tabs.map(({ view: target, label, icon: Icon }) => (
        <button key={target} type="button" aria-current={view === target ? "page" : undefined} onClick={() => onGo(target)}>
          <Icon size={22} strokeWidth={1.9} aria-hidden />
          {label}
        </button>
      ))}
      <button type="button" aria-current={elsewhere ? "page" : undefined} onClick={onMore}>
        <Menu size={22} strokeWidth={1.9} aria-hidden />
        More
      </button>
    </nav>
  );
}
