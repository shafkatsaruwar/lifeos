"use client";

import { useRef, useState, type SetStateAction } from "react";
import { agendaLines, findMovable, movableLabel, moveItem, taskIsOpen, whenText, type EventLike, type Movable, type TaskLike } from "@/lib/commands/actions";
import { expandEventsInRange } from "@/lib/recurrence";
import { findByName, parseQuickCommand, type When } from "@/lib/commands/parse";
import { breakLine, readWorkSpot, saveWorkSpot, shiftWindow } from "@/lib/commands/workSpot";
import { toDateKey } from "@/lib/dateKey";
import { emptyKeptHub, executeKeptCommand, normalizeKeptHub, type KeptCommand, type KeptItem } from "@/lib/kept";

export type CommandReply = {
  title: string;
  lines?: string[];
  actions?: { label: string; run: () => void }[];
};

export const COMMAND_EXAMPLES = [
  "Add lunch at noon on Friday",
  "Remind me to call Mom tomorrow at 5pm",
  "What's on Wednesday?",
  "Done with laundry",
  "Move lunch to Thursday at 1pm",
  "Levi's, lunch 5:30-6, break 7-7:20",
  "My passport is in the top drawer",
  "Where's my passport?",
  "Open note chem 204",
];

type NoteLike = { id: string; title: string };
type Setter<T> = (update: SetStateAction<T[]>) => void;
type KeptResult = { ok: boolean; message: string; item?: KeptItem; items?: KeptItem[] };

type Options<E extends EventLike, T extends TaskLike> = {
  events: E[];
  /** Everything on the calendar, work meetings included. Only read, never moved. */
  agendaEvents: EventLike[];
  tasks: T[];
  notes: NoteLike[];
  subscriptionIds: string[];
  setEvents: Setter<E>;
  setTasks: Setter<T>;
  makeEvent: (fields: { id: string; title: string; start: string; end: string }) => E;
  makeTask: (fields: { id: number; title: string; due: string; startTime?: string }) => T;
  /** Finishes the task. Returns false if it had to ask something first. */
  completeTask: (id: number) => boolean;
  openNote: (id: string) => void;
  openCalendar: () => void;
  getIdToken?: () => Promise<string>;
};

/** Same commands as the phone's Now box (lifeos-mobile NowScreen). No AI. */
export function useQuickCommands<E extends EventLike, T extends TaskLike>(options: Options<E, T>) {
  const [reply, setReply] = useState<CommandReply | null>(null);
  // Undo can be clicked much later, so it always works on the latest lists.
  const latest = useRef(options);
  latest.current = options;

  const undo = (run: () => void) => ({
    label: "Undo",
    run: () => {
      run();
      setReply(null);
    },
  });

  const pickOne = <I,>(items: I[], label: (item: I) => string, run: (item: I) => void) => {
    if (items.length === 1) return run(items[0]);
    setReply({ title: "Which one?", actions: items.slice(0, 6).map((item) => ({ label: label(item), run: () => run(item) })) });
  };

  const finish = (task: T) => {
    const { completeTask, setTasks, tasks } = latest.current;
    const existing = new Set(tasks.map((item) => item.id));
    if (!completeTask(task.id)) {
      setReply(null);
      return;
    }
    setReply({
      title: "Done",
      lines: [task.title],
      actions: [
        undo(() =>
          setTasks((items) =>
            items
              // A repeating task makes its next copy when it's finished.
              .filter((item) => existing.has(item.id) || item.title !== task.title)
              .map((item) => (item.id === task.id ? task : item)),
          ),
        ),
      ],
    });
  };

  const move = (item: Movable<E, T>, to: When) => {
    const { events, tasks, setEvents, setTasks, subscriptionIds } = latest.current;
    const result = moveItem(item, to, { calendar: events, tasks }, { subscriptionIds });
    if (!result.ok) {
      setReply({ title: "Not moved", lines: [result.message] });
      return;
    }
    if (item.kind === "event") setEvents(result.calendar);
    else setTasks(result.tasks);
    setReply({
      title: "Moved",
      lines: [item.title, result.when, ...(result.note ? [result.note] : [])],
      actions: [
        undo(() => {
          if (item.kind === "event") setEvents((calendar) => result.undo({ calendar, tasks: [] }).calendar);
          else setTasks((current) => result.undo({ calendar: [], tasks: current }).tasks);
        }),
      ],
    });
  };

  const kept = async (command: KeptCommand): Promise<KeptResult> => {
    const token = await latest.current.getIdToken?.();
    if (!token) {
      // Local-only mode keeps everything in this browser, like the Kept page does.
      const stored = localStorage.getItem("lifeos.kept.v1");
      const result = executeKeptCommand(stored ? normalizeKeptHub(JSON.parse(stored)) : emptyKeptHub(), command, { includePrivate: true });
      if (result.ok && command.kind !== "FIND") localStorage.setItem("lifeos.kept.v1", JSON.stringify(result.hub));
      return result;
    }
    const response = await fetch("/api/kept", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "execute", command }),
    });
    if (!response.ok) throw new Error("Kept request failed");
    return response.json();
  };

  const locate = async (name: string) => {
    const found = await kept({ kind: "FIND", query: name });
    setReply(
      found.ok
        ? { title: "Kept", lines: (found.items ?? []).map((item) => `${item.name}: ${item.location}`) }
        : { title: "Not in Kept", lines: [`I don't know where "${name}" is. Tell me with "my ${name} is in the drawer".`] },
    );
  };

  const keep = async (name: string, location: string) => {
    const saved = await kept({ kind: "SAVE", name, location });
    const item = saved.item;
    if (!saved.ok || !item) {
      setReply({ title: "Kept", lines: [saved.message] });
      return;
    }
    const before = item.locationHistory[0]?.location;
    const restore: KeptCommand = before
      ? { kind: "UPDATE", itemId: item.id, location: before }
      : { kind: "FORGET", itemId: item.id, hard: true };
    setReply({ title: "Saved in Kept", lines: [`${name}: ${location}`], actions: [undo(() => void kept(restore).catch(keptFailed))] });
  };

  const keptFailed = () => setReply({ title: "Kept", lines: ["Couldn't reach Kept. Check your connection and try again."] });

  /** Returns "no" when the text isn't a command, and "fix" when it needs something added. */
  const run = (text: string): "ran" | "fix" | "no" => {
    const command = parseQuickCommand(text);
    if (!command) return "no";
    const { events, agendaEvents, tasks, notes, setEvents, setTasks, makeEvent, makeTask, openNote, openCalendar } = latest.current;
    const missing = (title: string, line: string) => {
      setReply({ title, lines: [line] });
      return "fix" as const;
    };

    switch (command.type) {
      case "incomplete":
        return missing("Almost", command.message);
      case "openNotebook": {
        const matches = findByName(notes, (note) => note.title, command.name);
        if (!matches.length) {
          return missing("No note found", `No typed note matches "${command.name}". Handwritten notebooks only open in the phone app.`);
        }
        pickOne(matches, (note) => note.title, (note) => {
          setReply(null);
          openNote(note.id);
        });
        return "ran";
      }
      case "addEvent": {
        const id = `lifeos-${Date.now()}`;
        setEvents((items) => [...items, makeEvent({ id, title: command.title, start: command.start, end: command.end })]);
        setReply({
          title: "Added to your calendar",
          lines: [command.title, whenText(command.start.slice(0, 10), command.start.slice(11))],
          actions: [undo(() => setEvents((items) => items.filter((item) => item.id !== id)))],
        });
        return "ran";
      }
      case "workSpot": {
        const day = toDateKey(new Date());
        const slip = readWorkSpot(command.text, shiftWindow(expandEventsInRange(agendaEvents, day, day), day));
        const saved = saveWorkSpot(events, day, slip, { color: "#3B82F6", id: String(Date.now()) });
        setEvents(saved.calendar);
        setReply({
          title: slip.spot || "On your calendar",
          lines: slip.breaks.map(breakLine),
          actions: [undo(() => setEvents((items) => saved.undo(items)))],
        });
        return "ran";
      }
      case "remind": {
        if (command.place) return missing("Almost", "I can't do places on the website. Give me a day or a time, like “tomorrow at 5pm”.");
        const id = Date.now();
        setTasks((items) => [...items, makeTask({ id, title: command.title, due: command.due ?? "", startTime: command.startTime })]);
        setReply({
          title: "Added to your tasks",
          lines: [
            command.title,
            command.due ? whenText(command.due, command.startTime) : "No day set, so it's just on your list.",
            ...(command.due ? ["The alert comes from your phone, if notifications are on there."] : []),
          ],
          actions: [undo(() => setTasks((items) => items.filter((item) => item.id !== id)))],
        });
        return "ran";
      }
      case "agenda": {
        const lines = agendaLines(agendaEvents, tasks, command.day);
        setReply({
          title: whenText(command.day),
          lines: lines.length ? lines : ["Nothing planned."],
          actions: [{ label: "Open calendar", run: openCalendar }],
        });
        return "ran";
      }
      case "finish": {
        const matches = findByName(tasks.filter(taskIsOpen), (task) => task.title, command.name);
        if (!matches.length) return missing("No task found", `No open task matches "${command.name}".`);
        pickOne(matches, (task) => task.title, finish);
        return "ran";
      }
      case "move": {
        const matches = findMovable(events, tasks, command.name);
        if (!matches.length) return missing("Nothing to move", `No upcoming event or open task matches "${command.name}".`);
        pickOne(matches, movableLabel, (item) => move(item, command.to));
        return "ran";
      }
      case "keep":
        void keep(command.name, command.location).catch(keptFailed);
        return "ran";
      case "locate":
        void locate(command.name).catch(keptFailed);
        return "ran";
    }
  };

  const showExamples = () => setReply({ title: "Things you can say", lines: COMMAND_EXAMPLES });

  return { run, reply, clearReply: () => setReply(null), showExamples };
}
