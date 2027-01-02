"use client";

import "./Finance.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Bus, Check, ChevronDown, ChevronLeft, ChevronRight, Coffee, CornerUpLeft, Gift, GraduationCap, HeartPulse, Home, Lock, Pencil, Plus, Repeat, ShoppingBag, ShoppingCart, Smartphone,
  Smile, Tag, Upload, X, type LucideIcon,
} from "lucide-react";
import { get, ref } from "firebase/database";
import { AnimatePresence, motion, MotionConfig, useMotionValue, useReducedMotion, useTransform, type HTMLMotionProps } from "framer-motion";
import { LockedFinance, PinEntry, useFinanceLock } from "./FinanceLock";
import { TreasuryOSDashboard } from "./TreasuryOSDashboard";
import { useFinance } from "./useFinance";
import { toDateKey } from "@/lib/dateKey";
import { getClientDatabase } from "@/lib/firebase";
import {
  isRate, monthsOut, owedOn, parseMoney, PLAN_MONTHS, PLAN_REPEATS, planFor, planLine, planProgress, planWords, readPlan, savePlan, startPlan, stopPlan,
  EXTRA_HOURS, hoursText, paycheck, paycheckText, payForm, payPeriods, payShifts, shiftText, stubForm, taxText, WEEK_HOURS, weekOfHours,
  accountForm, addMonths, billForm, BubbleField, categoryForm, clearPending, debtForm, formatMoney, LOG_ANYWAY, notEnough, oneLine, overBudget, HEALTH_TEXT, hintOf, categoryIcon, dropRecord, importRows, KIND_LABELS, looksFlipped, moneyInput, monthOf, monthStart, newId, nextPayday,
  overview, parseQuick, parseStatement, payBillForm, paydayForm, putRecord, quickExample, quietReason, readTap, readTrends, REPEAT_LABELS, reserveForm, reviewStatement, shownBalance, spendingSlices, spentIn, splitMoney, starterCategories, transactionForm, transactionIcon,
  TAP_KINDS, transactionView, treasuryCategories, waitingSlices,
  type Account, type BillDue, type FinanceData, type FinanceIcon, type FinancePatch, type Form, type Pay, type PinTask, type PlanDraft, type ReviewRow, type Short, type Slice, type Warning, type StatementRow, type Tap, type Transaction, type Values,
} from "@/lib/finance";

type Tab = "overview" | "transactions" | "plan";
const TABS: { key: Tab; label: string }[] = [{ key: "overview", label: "Overview" }, { key: "transactions", label: "Activity" }, { key: "plan", label: "Plan" }];

const dayLabel = (day: string, year = false) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

function useToday() {
  const [today, setToday] = useState(() => toDateKey(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(toDateKey(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}

function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (box.current?.querySelector<HTMLElement>("[data-first]") ?? box.current?.querySelector<HTMLElement>("input,button.fin-choice"))?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="modal-layer fin-layer" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={box} className={`fin-dialog${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="fin-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** A quick "nope" shake. */
function jiggle(node: Element | null) {
  if (!node || document.querySelector(".reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  node.animate([0, -12, 12, -9, 9, -5, 5, 0].map((x) => ({ transform: `translateX(${x}px)` })), 420);
}

function FormDialog({ form, onSave, onClose }: { form: Form; onSave: (patch: FinancePatch) => void; onClose: () => void }) {
  const [values, setValues] = useState<Values>(form.initial);
  const [error, setError] = useState("");
  const [warned, setWarned] = useState(false);
  const set = (key: string, value: string | boolean) => {
    setError("");
    setWarned(false);
    setValues((current) => ({ ...current, [key]: value }));
  };
  return (
    <Dialog title={form.title} onClose={onClose}>
      <form
        className="fin-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const result = form.submit(values);
          if ("error" in result) {
            setError(result.error);
            if (result.short) jiggle(event.currentTarget.closest("[role=dialog]"));
            return;
          }
          if (result.warning && !warned) {
            setError(oneLine(result.warning));
            setWarned(true);
            jiggle(event.currentTarget.closest("[role=dialog]"));
            return;
          }
          onSave(result.patch);
          onClose();
        }}
      >
        <div className="fin-fields">
          {form.fields.filter((field) => !field.show || field.show(values)).map((field) => {
            const id = `fin-${field.key}`;
            const hintText = hintOf(field, values);
            const hint = hintText ? <small id={`${id}-hint`}>{hintText}</small> : null;
            const value = values[field.key];
            if (field.type === "toggle") {
              return (
                <label key={field.label} className="fin-toggle">
                  <input type="checkbox" checked={Boolean(value)} onChange={(event) => set(field.key, event.target.checked)} />
                  <span>{field.label}{hint}</span>
                </label>
              );
            }
            if (field.type === "choice" && (field.options?.length ?? 0) <= 4) {
              return (
                <div key={field.label} className="fin-field" role="group" aria-label={field.label}>
                  <span>{field.label}</span>
                  <div className="fin-choices">
                    {field.options?.map((option) => (
                      <button key={option.value} type="button" className="fin-choice" aria-pressed={value === option.value} onClick={() => set(field.key, option.value)}>{option.label}</button>
                    ))}
                  </div>
                  {hint}
                </div>
              );
            }
            return (
              <div key={field.label} className="fin-field">
                <label htmlFor={id}>{field.label}</label>
                {field.type === "choice" ? (
                  <select id={id} value={String(value)} onChange={(event) => set(field.key, event.target.value)}>
                    {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                ) : (
                  <span className={field.type === "money" ? "fin-money" : undefined}>
                    <input
                      id={id}
                      type={field.type === "date" ? "date" : "text"}
                      inputMode={field.type === "money" ? "decimal" : undefined}
                      autoComplete="off"
                      placeholder={field.type === "money" ? "0.00" : field.placeholder}
                      value={String(value ?? "")}
                      onChange={(event) => set(field.key, event.target.value)}
                    />
                  </span>
                )}
                {hint}
              </div>
            );
          })}
        </div>
        {error ? <p className="fin-error" role="alert">{error}</p> : null}
        <footer>
          {form.remove ? (
            <button
              type="button"
              className="fin-quiet danger"
              onClick={() => {
                if (!window.confirm(form.remove!.confirm)) return;
                onSave(form.remove!.patch);
                onClose();
              }}
            >
              {form.remove.label}
            </button>
          ) : null}
          <button type="submit" className="fin-solid">{warned ? LOG_ANYWAY : form.submitLabel}</button>
        </footer>
      </form>
    </Dialog>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="fin-panel">
      <header><h2>{title}</h2>{action}</header>
      {children}
    </section>
  );
}

const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="fin-link" onClick={onClick}><Plus size={15} /> {label}</button>
);

function ImportDialog({ data, onSave, onClose }: { data: FinanceData; onSave: (patch: FinancePatch) => void; onClose: () => void }) {
  const accounts = data.accounts.filter((account) => !account.archived);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [flip, setFlip] = useState(false);
  const [skipped, setSkipped] = useState(0);
  const [review, setReview] = useState<ReviewRow[]>([]);
  const [error, setError] = useState("");
  const account = accounts.find((item) => item.id === accountId);
  const count = review.filter((row) => row.include).length;

  const compare = (target: Account | undefined, next: StatementRow[], flipped: boolean) => {
    setFlip(flipped);
    if (target) setReview(reviewStatement(data, target, next, flipped));
  };
  const read = async (file?: File) => {
    if (!file || !account) return;
    setError("");
    if (file.size > 5_000_000) return setError("That file is too big. Export a shorter time range.");
    const result = parseStatement(await file.text());
    if (!result.ok) return setError(result.error);
    setRows(result.rows);
    setSkipped(result.skipped);
    compare(account, result.rows, looksFlipped(account, result.rows));
  };
  const change = (key: string, next: Partial<ReviewRow>) => setReview((current) => current.map((row) => (row.key === key ? { ...row, ...next } : row)));

  return (
    <Dialog title="Import a statement" onClose={onClose} wide>
      <div className="fin-form">
        <div className="fin-fields">
          <div className="fin-field">
            <label htmlFor="fin-import-account">Which account is it from?</label>
            <select
              id="fin-import-account"
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value);
                const next = accounts.find((item) => item.id === event.target.value);
                if (rows && next) compare(next, rows, looksFlipped(next, rows));
              }}
            >
              {accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
          <div className="fin-field">
            <label htmlFor="fin-import-file">CSV file from your bank</label>
            <input id="fin-import-file" type="file" accept=".csv,text/csv" onChange={(event) => void read(event.target.files?.[0])} />
            <small>The file is read on this device. Only the rows you add are saved.</small>
          </div>
          {rows ? (
            <>
              <label className="fin-toggle">
                <input type="checkbox" checked={flip} onChange={(event) => compare(account, rows, event.target.checked)} />
                <span>Swap plus and minus<small>Use this if spending shows up as money in.</small></span>
              </label>
              <div className="fin-review" role="group" aria-label="Rows found">
                {review.map((row) => (
                  <div key={row.key} className={row.include ? "fin-review-row" : "fin-review-row off"}>
                    <input type="checkbox" aria-label={`Add ${row.description}`} checked={row.include} onChange={(event) => change(row.key, { include: event.target.checked })} />
                    <div>
                      <strong>{row.description}</strong>
                      <small>{dayLabel(row.date, true)}{row.note ? ` · ${row.note}` : ""}</small>
                    </div>
                    {!row.match && !row.bill && row.include ? (
                      <select
                        aria-label={`What is ${row.description}?`}
                        value={row.type === "transfer" ? "transfer" : row.type === "income" ? "income" : `c:${row.categoryId ?? ""}`}
                        onChange={(event) => {
                          const value = event.target.value;
                          change(row.key, value.startsWith("c:") ? { type: "expense", categoryId: value.slice(2) || undefined } : { type: value as ReviewRow["type"], categoryId: undefined, paysId: undefined });
                        }}
                      >
                        {row.cents > 0 ? <option value="income">Money in</option> : null}
                        <option value="transfer">Moved my own money</option>
                        <option value="c:">{row.cents > 0 ? "Refund" : "Spent, no category"}</option>
                        {data.categories.filter((item) => !item.archived).map((item) => <option key={item.id} value={`c:${item.id}`}>{row.cents > 0 ? `Refund: ${item.name}` : item.name}</option>)}
                      </select>
                    ) : <span />}
                    <b className={row.cents > 0 ? "good" : undefined}>{row.cents > 0 ? "+" : ""}{formatMoney(row.cents)}</b>
                  </div>
                ))}
              </div>
              {skipped ? <small>{skipped} {skipped === 1 ? "line" : "lines"} without a date and an amount {skipped === 1 ? "was" : "were"} left out.</small> : null}
            </>
          ) : null}
        </div>
        {error ? <p className="fin-error" role="alert">{error}</p> : null}
        <footer>
          <button
            type="button"
            className="fin-solid"
            disabled={!count || !account}
            onClick={() => {
              if (!account) return;
              onSave(importRows(data, account, review, new Date().toISOString()));
              onClose();
            }}
          >
            {count ? `Add ${count}` : "Nothing new to add"}
          </button>
        </footer>
      </div>
    </Dialog>
  );
}

export function FinanceDashboard({ user, calendar }: { calendar: Parameters<typeof payShifts>[0]; user: { uid: string; email: string | null; displayName?: string | null } | null }) {
  // Without a database (local test login) the page still works, but keeps nothing.
  const uid = user && getClientDatabase() ? user.uid : null;
  const { data, status, error, save } = useFinance(uid);
  const today = useToday();
  const [tab, setTab] = useState<Tab>("overview");
  const [form, setForm] = useState<Form | null>(null);
  const [tapping, setTapping] = useState<TapStart | null>(null);
  const [planning, setPlanning] = useState<Account | null>(null);
  const [importing, setImporting] = useState(false);
  const [pinTask, setPinTask] = useState<PinTask | null>(null);
  const lock = data.settings.lock;
  const { open: unlocked, refresh, lockNow } = useFinanceLock(lock);
  const [treasury, setTreasury] = useState<unknown>(null);
  const [showTreasury, setShowTreasury] = useState(false);
  const view = useMemo(() => overview(data, today), [data, today]);

  // The old Treasury budget is only ever read here, never changed.
  useEffect(() => {
    const database = uid ? getClientDatabase() : null;
    setTreasury(null);
    if (!uid || !database) return;
    let live = true;
    get(ref(database, `users/${uid}/treasuryOS`)).then((snapshot) => live && setTreasury(snapshot.val())).catch(() => {});
    return () => { live = false; };
  }, [uid]);

  if (showTreasury && unlocked) {
    return (
      <div className="fin">
        <button type="button" className="fin-link" onClick={() => setShowTreasury(false)}><ChevronLeft size={16} /> Back to Finance</button>
        <TreasuryOSDashboard lifeosUser={user} />
      </div>
    );
  }

  if (status === "ready" && lock && !unlocked) {
    return (
      <div className="os-dashboard fin">
        <LockedFinance lock={lock} onOpen={refresh} onReset={() => save({ "settings/lock": null })} />
      </div>
    );
  }

  const hasAccounts = data.accounts.some((account) => !account.archived);
  const add = () => setForm(hasAccounts ? transactionForm(data, today) : accountForm(data, today));

  return (
    <div className="os-dashboard fin">
      <section className="fin-glow fin-top">
        <header>
          <h1>Finance</h1>
          {status === "ready" ? (
            <>
              <div className="fin-tabs" role="tablist" aria-label="Finance pages">
                {TABS.map((item) => <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => setTab(item.key)}>{item.label}</button>)}
              </div>
              <div className="fin-tools">
                {lock ? <button type="button" className="fin-glass" onClick={lockNow} aria-label="Lock Finance"><Lock size={18} /></button> : null}
                <button type="button" className="fin-glass" onClick={add} aria-label={hasAccounts ? "Add transaction" : "Add an account"}><Plus size={20} /></button>
              </div>
            </>
          ) : null}
        </header>
        {status === "loading" ? <p role="status">Opening your finances…</p> : null}
        {status === "error" ? <p role="alert">Couldn&apos;t open your finances. Nothing was changed. Check your connection and reload.</p> : null}
        {status === "ready" && tab === "overview" ? <Balance data={data} view={view} today={today} open={setForm} tap={setTapping} save={save} /> : null}
      </section>
      {error ? <p className="fin-error" role="alert">{error}</p> : null}
      {!uid ? <p className="fin-note">Nothing on this page is being saved. Sign in with your account to keep it.</p> : null}
      {status === "ready" ? (
        <>
          {tab === "overview" ? <Overview data={data} view={view} today={today} open={setForm} save={save} plan={setPlanning} goPlan={() => setTab("plan")} goActivity={() => setTab("transactions")} onImport={() => setImporting(true)} /> : null}
          {tab === "transactions" ? <Transactions data={data} today={today} open={setForm} save={save} onImport={() => (hasAccounts ? setImporting(true) : setForm(accountForm(data, today)))} /> : null}
          {tab === "plan" ? <Plan data={data} today={today} open={setForm} save={save} plan={setPlanning} treasury={treasury} calendar={calendar} onOpenTreasury={() => setShowTreasury(true)} onPin={setPinTask} /> : null}
        </>
      ) : null}
      {tapping ? (
        <TapDialog
          data={data}
          today={today}
          start={tapping}
          save={save}
          onNewDebt={() => {
            setTapping(null);
            setForm(debtForm(data, today));
          }}
          onFixBalance={(account) => {
            setTapping(null);
            setForm(accountForm(data, today, account));
          }}
          onClose={() => setTapping(null)}
        />
      ) : null}
      {planning ? <PlanDialog data={data} today={today} account={planning} save={save} onClose={() => setPlanning(null)} /> : null}
      {form ? <FormDialog key={form.title} form={form} onSave={save} onClose={() => setForm(null)} /> : null}
      {pinTask ? (
        <Dialog title={pinTask === "set" ? "Lock Finance" : pinTask === "change" ? "Change your PIN" : "Turn off the PIN"} onClose={() => setPinTask(null)}>
          <PinEntry task={pinTask} lock={lock} onDone={(patch) => { if (patch) save(patch); setPinTask(null); }} />
        </Dialog>
      ) : null}
      {importing ? <ImportDialog data={data} onSave={save} onClose={() => setImporting(false)} /> : null}
    </div>
  );
}

type TapStart = Pick<Tap, "kind" | "toId">;
type PageProps = { data: FinanceData; today: string; open: (form: Form) => void; save: (patch: FinancePatch) => void };

function BillRow({ due, today, onPay }: { due: BillDue; today: string; onPay: () => void }) {
  return (
    <li>
      <Dot icon={due.bill.toAccountId ? "move" : categoryIcon(due.bill.name)} />
      <div>
        <strong>{due.bill.name}</strong>
        <small className={due.overdue ? "late" : undefined}>{due.overdue ? "Was due" : due.date === today ? "Due today," : "Due"} {dayLabel(due.date)}</small>
      </div>
      <b>{formatMoney(due.bill.cents)}</b>
      <button type="button" className="fin-quiet" onClick={onPay} aria-label={`Mark ${due.bill.name} paid`}><Check size={14} /> Paid</button>
    </li>
  );
}

/** Type it like you'd say it. Shows what it understood before you add it. */
function QuickAdd({ data, today, open, save }: PageProps) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [short, setShort] = useState<Short | null>(null);
  const [warning, setWarning] = useState<Warning | null>(null);
  const [added, setAdded] = useState<{ tx: Transaction; summary: string } | null>(null);
  const result = parseQuick(data, text, today);
  const ready = result && "tx" in result ? result : null;
  const current = added && data.transactions.find((tx) => tx.id === added.tx.id);
  return (
    <form
      className="fin-panel fin-add"
      onSubmit={(event) => {
        event.preventDefault();
        if (!result) return;
        if ("error" in result) return setNote(result.error);
        const drat = notEnough(data, result.tx, today);
        if (drat) {
          setShort(drat);
          jiggle(event.currentTarget.querySelector("div"));
          return;
        }
        const warn = warning ? null : overBudget(data, result.tx, today);
        if (warn) {
          setWarning(warn);
          jiggle(event.currentTarget.querySelector("div"));
          return;
        }
        setWarning(null);
        save(putRecord("transactions", result.tx));
        setAdded(result);
        setText("");
      }}
    >
      <label htmlFor="fin-quick">Quick add</label>
      <div>
        <input id="fin-quick" autoComplete="off" placeholder="12.50 coffee" value={text} onChange={(event) => { setText(event.target.value); setNote(""); setShort(null); setWarning(null); setAdded(null); }} />
        <button type="submit" className="fin-solid" disabled={!text.trim()}>Add</button>
      </div>
      <p role="status">
        {short ? (
          <>
            <span className="late">{short.title}. {short.detail}</span>{" "}
            <button type="button" className="fin-link" onClick={() => { setShort(null); open(accountForm(data, today, short.account)); }}>Fix balance</button>
          </>
        ) : warning ? (
          <>
            <span className="late">{oneLine(warning)}</span>{" "}
            <button type="submit" className="fin-link">{LOG_ANYWAY}</button>{" "}
            <button type="button" className="fin-link" onClick={() => { setWarning(null); setText(""); }}>Never mind</button>
          </>
        ) : note ? <span className="late">{note}</span> : ready ? ready.summary : added && current ? (
          <>
            Added. {added.summary}{" "}
            <button type="button" className="fin-link" onClick={() => open(transactionForm(data, today, current))}>Edit</button>{" "}
            <button type="button" className="fin-link" onClick={() => { save(dropRecord("transactions", added.tx.id)); setAdded(null); }}>Undo</button>
          </>
        ) : `Try “+500 paycheck”, “43 groceries yesterday” or “${quickExample(data)}”.`}
      </p>
    </form>
  );
}

const ICONS: Record<FinanceIcon, LucideIcon> = {
  cart: ShoppingCart, coffee: Coffee, ride: Bus, phone: Smartphone, health: HeartPulse, fun: Smile, home: Home, family: Gift, school: GraduationCap, clothes: ShoppingBag,
  income: ArrowDownLeft, move: Repeat, other: Tag,
};
function Dot({ icon, good }: { icon: FinanceIcon; good?: boolean }) {
  const Icon = ICONS[icon];
  return <i className={good ? "fin-dot good" : "fin-dot"} aria-hidden><Icon size={17} /></i>;
}
function Big({ cents }: { cents: number }) {
  const [dollars, rest] = splitMoney(cents);
  return <strong className="fin-big">{dollars}<small>{rest}</small></strong>;
}

type OverviewProps = PageProps & { view: ReturnType<typeof overview> };

/** The number and your cards, on the glow. */
const CARD_COLORS = ["#F8CFA8", "#D58F68", "#B4644A"];

/** Log money by tapping. Number, who, done. */
function TapDialog({ data, today, start, save, onNewDebt, onFixBalance, onClose }: { data: FinanceData; today: string; start: TapStart; save: PageProps["save"]; onNewDebt: () => void; onFixBalance: (account: Account) => void; onClose: () => void }) {
  const [tap, setTap] = useState<Tap>({ amount: "", day: today, ...start });
  const [done, setDone] = useState<{ id: string; title: string; after: string } | null>(null);
  const [short, setShort] = useState<Short | null>(null);
  const [warning, setWarning] = useState<Warning | null>(null);
  const set = (more: Partial<Tap>) => {
    setShort(null);
    setWarning(null);
    setTap((now) => ({ ...now, ...more }));
  };
  const view = readTap(data, tap, today);
  if (done) {
    return (
      <Dialog title="Done" onClose={onClose}>
        <div className="fin-tap done">
          <i><Check size={34} aria-hidden /></i>
          <strong role="status">{done.title}</strong>
          <p>{done.after}</p>
          <footer>
            <button type="button" className="fin-quiet" onClick={() => { save(dropRecord("transactions", done.id)); setDone(null); }}>Undo</button>
            <button type="button" className="fin-quiet" onClick={() => { setTap({ amount: "", day: today, kind: tap.kind }); setDone(null); }}>Add another</button>
            <button type="button" className="fin-solid" autoFocus onClick={onClose}>Done</button>
          </footer>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Log money" onClose={onClose}>
      <form
        className="fin-tap"
        onSubmit={(event) => {
          event.preventDefault();
          const tx = view.make?.();
          if (!tx) return;
          const drat = notEnough(data, tx, today);
          if (drat) {
            setShort(drat);
            jiggle(event.currentTarget.querySelector(".fin-tap-amount"));
            return;
          }
          const warn = warning ? null : overBudget(data, tx, today);
          if (warn) {
            setWarning(warn);
            jiggle(event.currentTarget.querySelector(".fin-tap-amount"));
            return;
          }
          setWarning(null);
          save(putRecord("transactions", tx));
          setDone({ id: tx.id, title: view.button, after: view.after });
        }}
      >
        <div className="fin-choices" role="group" aria-label="What happened?">
          {TAP_KINDS.map(({ kind, label }) => <button key={kind} type="button" className="fin-choice" aria-pressed={tap.kind === kind} onClick={() => set({ kind, toId: undefined })}>{label}</button>)}
        </div>
        <label className="fin-tap-amount">
          <span>$</span>
          <input data-first aria-label="Amount" inputMode="decimal" autoComplete="off" placeholder="0" value={tap.amount} onChange={(event) => /^\d{0,6}(\.\d{0,2})?$/.test(event.target.value) && set({ amount: event.target.value })} />
        </label>
        {short ? (
          <p role="alert" className="fin-drat">
            <strong>{short.title}</strong>
            {short.detail} <button type="button" className="fin-link" onClick={() => onFixBalance(short.account)}>Balance off? Fix it</button>
          </p>
        ) : warning ? (
          <p role="alert" className="fin-drat">
            <strong>{warning.title}</strong>
            {warning.detail} <button type="button" className="fin-link" onClick={onClose}>Never mind</button>
          </p>
        ) : <p>{view.owes && !tap.amount ? <button type="button" className="fin-link" onClick={() => set({ amount: moneyInput(view.owes) })}>Pay all {formatMoney(view.owes, true)}</button> : view.after}</p>}
        {tap.kind === "got" ? null : (
          <div className="fin-choices" role="group" aria-label={tap.kind === "spent" ? "Category" : "Who or where"}>
            {view.choices.map((choice) => {
              const on = choice.id === (tap.kind === "spent" ? view.category?.id : view.to?.id);
              return <button key={choice.id} type="button" className="fin-choice" aria-pressed={on} onClick={() => set(tap.kind === "spent" ? { categoryId: on ? undefined : choice.id } : { toId: choice.id })}>{choice.label}{choice.note ? <small> {choice.note}</small> : null}</button>;
            })}
            {tap.kind === "paid" ? <button type="button" className="fin-choice" onClick={onNewDebt}><Plus size={15} /> {view.choices.length ? "Someone else" : "Who do you owe?"}</button> : null}
          </div>
        )}
        <div className="fin-tap-small">
          {view.from ? (
            <select aria-label={tap.kind === "got" ? "Into" : "From"} value={view.from.id} onChange={(event) => set({ accountId: event.target.value })}>
              {view.sources.map((account) => <option key={account.id} value={account.id}>{tap.kind === "got" ? "Into" : "From"} {account.name}</option>)}
            </select>
          ) : null}
          <input type="date" aria-label="Day" value={tap.day} max={today} onChange={(event) => event.target.value && set({ day: event.target.value })} />
        </div>
        <button type="submit" className="fin-solid" disabled={!view.make}>{warning ? LOG_ANYWAY : view.button}</button>
      </form>
    </Dialog>
  );
}

/** How you'll pay something off. Pick a number or a month, and it shows you the other one. */
function PlanDialog({ data, today, account, save, onClose }: { data: FinanceData; today: string; account: Account; save: PageProps["save"]; onClose: () => void }) {
  const [draft, setDraft] = useState<PlanDraft>(() => startPlan(data, account, today));
  const [typed, setTyped] = useState(draft.amount ? String(draft.amount / 100) : "");
  const [rate, setRate] = useState(draft.rate ? String(draft.rate) : "");
  const [done, setDone] = useState<{ title: string; text: string } | null>(null);
  const set = (more: Partial<PlanDraft>) => setDraft((now) => ({ ...now, ...more }));
  const old = planFor(data, account.id);
  const read = readPlan(data, account, draft, today);
  const words = planWords(account, draft, read);
  if (done) {
    return (
      <Dialog title="Done" onClose={onClose}>
        <div className="fin-tap done">
          <i><Check size={34} aria-hidden /></i>
          <strong role="status">{done.title}</strong>
          <p>{done.text}</p>
          <footer><button type="button" className="fin-solid" autoFocus onClick={onClose}>Done</button></footer>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title={`Paying off ${account.name}`} onClose={onClose}>
      <form
        className="fin-tap"
        onSubmit={(event) => {
          event.preventDefault();
          if (!read.result) return;
          save(savePlan(data, account, draft, today, new Date().toISOString()));
          setDone({ title: words.doneTitle, text: words.doneText });
        }}
      >
        <div className="fin-choices" role="group" aria-label="Plan by">
          <button type="button" className="fin-choice" aria-pressed={draft.by === "amount"} onClick={() => set({ by: "amount" })}>By amount</button>
          <button type="button" className="fin-choice" aria-pressed={draft.by === "date"} onClick={() => set({ by: "date" })}>By month</button>
        </div>
        {draft.by === "amount" ? (
          <label className="fin-tap-amount">
            <span>$</span>
            <input
              data-first
              aria-label="Each payment"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={typed}
              onChange={(event) => {
                if (!/^\d{0,6}(\.\d{0,2})?$/.test(event.target.value)) return;
                setTyped(event.target.value);
                set({ amount: Math.max(0, parseMoney(event.target.value) ?? 0) });
              }}
            />
          </label>
        ) : (
          <div className="fin-choices fin-months">
            {PLAN_MONTHS.map(({ months, label }) => {
              const month = monthsOut(today, months);
              return <button key={months} type="button" className="fin-choice" aria-pressed={month === draft.month} onClick={() => set({ month })}>{label}</button>;
            })}
            <input type="month" aria-label="Done by" min={monthOf(today)} value={draft.month} onChange={(event) => /^\d{4}-\d{2}$/.test(event.target.value) && event.target.value >= monthOf(today) && set({ month: event.target.value })} />
          </div>
        )}
        <p className="fin-plan-says" aria-live="polite"><strong>{words.main}</strong>{words.more}</p>
        <div className="fin-tap-small">
          <select aria-label="How often" value={draft.repeat} onChange={(event) => set({ repeat: event.target.value as PlanDraft["repeat"] })}>
            {PLAN_REPEATS.map(({ repeat, label }) => <option key={repeat} value={repeat}>{label}</option>)}
          </select>
          <input type="date" aria-label="First payment" min={today} value={draft.first} onChange={(event) => event.target.value >= today && set({ first: event.target.value })} />
          <label>
            <input aria-label="Interest a year, percent" inputMode="decimal" autoComplete="off" placeholder="0" value={rate} onChange={(event) => { if (isRate(event.target.value)) { setRate(event.target.value); set({ rate: Number(event.target.value) || 0 }); } }} />% interest
          </label>
        </div>
        <button type="submit" className="fin-solid" disabled={!read.result}>{old ? "Save the plan" : "Start the plan"}</button>
        {old ? <button type="button" className="fin-link" onClick={() => { save(stopPlan(old)); onClose(); }}>Stop this plan</button> : null}
      </form>
    </Dialog>
  );
}

/** Leans the way it's pulled. */
/** About what the next check will be, from the shifts on your calendar. */
function PaycheckPanel({ data, today, open, calendar }: Pick<PageProps, "data" | "today" | "open"> & { calendar: Parameters<typeof payShifts>[0] }) {
  const [showing, setShowing] = useState(false);
  const { pay, payday } = data.settings;
  if (!pay || !payday) {
    return (
      <Panel title="Next paycheck" action={<button type="button" className="fin-link" onClick={() => open(payForm(today, data.settings))}>Set up</button>}>
        <p className="fin-empty">Say what you make an hour. It counts the shifts on your calendar and does the rest.</p>
      </Panel>
    );
  }
  const [next] = payPeriods(payday, pay, today);
  const check = paycheck(pay, next, payShifts(calendar, next, pay));
  const swap = (form: Form) => {
    setShowing(false);
    open(form);
  };
  return (
    <Panel title="Next paycheck">
      <ul className="fin-list">
        <li>
          <button type="button" onClick={() => setShowing(true)}>
            <span><strong>{check.minutes ? `About ${formatMoney(check.net)}` : "Add your hours"}</strong><small>{dayLabel(next.payday)} · {hoursText(check.minutes)}</small></span>
            <ChevronRight size={18} aria-hidden />
          </button>
        </li>
      </ul>
      {showing ? <PaycheckDialog pay={pay} payday={payday} today={today} calendar={calendar} onPay={() => swap(payForm(today, data.settings))} onStub={() => swap(stubForm(pay))} onClose={() => setShowing(false)} /> : null}
    </Panel>
  );
}

function PaycheckDialog({ pay, payday, today, calendar, onPay, onStub, onClose }: { pay: Pay; payday: NonNullable<FinanceData["settings"]["payday"]>; today: string; calendar: Parameters<typeof payShifts>[0]; onPay: () => void; onStub: () => void; onClose: () => void }) {
  const periods = payPeriods(payday, pay, today);
  const [which, setWhich] = useState(periods[0].payday);
  const [out, setOut] = useState<string[]>([]);
  const [extra, setExtra] = useState(0);
  const [hours, setHours] = useState("32");
  const whatIf = which === "if";
  const guess = weekOfHours(pay, hours || "0");
  const period = periods.find((item) => item.payday === which) ?? periods[0];
  const shifts = payShifts(calendar, period, pay);
  const check = whatIf && guess ? guess.week : paycheck(pay, period, shifts.filter((shift) => !out.includes(shift.id)), extra);
  return (
    <Dialog title={whatIf ? "You'd take home about" : "You should take home about"} onClose={onClose}>
      <div className="fin-tap">
        <div className="fin-choices" role="group" aria-label="Payday">
          {periods.map((item) => <button key={item.payday} type="button" className="fin-choice" aria-pressed={!whatIf && item.payday === period.payday} onClick={() => { setWhich(item.payday); setExtra(0); }}>{dayLabel(item.payday)}</button>)}
          <button type="button" className="fin-choice" aria-pressed={whatIf} onClick={() => setWhich("if")}>What if</button>
        </div>
        <div className="fin-tap-amount" aria-live="polite" aria-label={`About ${formatMoney(check.net)}`}>{formatMoney(check.net)}</div>
        <p>{paycheckText(pay, check)}</p>
        {whatIf && guess ? (
          <fieldset className="fin-shifts">
            <legend>If I worked this much a week</legend>
            <div>
              <input className="fin-hours" aria-label="Hours a week" inputMode="decimal" autoComplete="off" maxLength={5} placeholder="0" value={hours} onFocus={(event) => event.target.select()} onChange={(event) => weekOfHours(pay, event.target.value || "0") && setHours(event.target.value)} />
              <span>hours</span>
            </div>
            <div>{WEEK_HOURS.map((item) => <button key={item} type="button" className="fin-choice" aria-label={`${item} hours a week`} aria-pressed={Number(hours) === item} onClick={() => setHours(String(item))}>{item}</button>)}</div>
            <small>That&apos;s for one week. Every week like that is about {formatMoney(guess.month)} a month. Count paid hours, so leave out lunch.</small>
          </fieldset>
        ) : null}
        {whatIf ? null : <fieldset className="fin-shifts">
          <legend>{dayLabel(period.from)} to {dayLabel(period.to)}</legend>
          {shifts.map((shift) => (
            <label key={shift.id}>
              <input type="checkbox" checked={!out.includes(shift.id)} onChange={(event) => setOut(event.target.checked ? out.filter((item) => item !== shift.id) : [...out, shift.id])} />
              <span>{dayLabel(shift.day)}<small>{shiftText(shift)}{shift.lunch ? ` · ${shift.lunch} min lunch` : ""}</small></span>
              <b>{hoursText(shift.minutes)}</b>
            </label>
          ))}
          <small>{shifts.length ? "Not working one? Uncheck it." : "No shifts on your calendar for these days. Add your hours here."}</small>
          <div>
            <span>{extra ? `${hoursText(extra)}${shifts.length ? " extra" : ""}` : shifts.length ? "Extra hours" : "Your hours"}</span>
            <button type="button" className="fin-quiet" aria-label="Half an hour less" disabled={!extra} onClick={() => setExtra(extra - 30)}>−</button>
            <button type="button" className="fin-quiet" aria-label="Half an hour more" onClick={() => setExtra(extra + 30)}>+</button>
          </div>
          <div>
            {EXTRA_HOURS.map((hours) => <button key={hours} type="button" className="fin-quiet" aria-label={`${hours} hours more`} onClick={() => setExtra(extra + hours * 60)}>+{hours} hr</button>)}
          </div>
        </fieldset>}
        <small>{taxText(pay)} {whatIf ? "Just for looking. Nothing here gets saved." : "This is an estimate. It isn't in safe to spend until it lands."}</small>
        <div className="fin-choices">
          <button type="button" className="fin-quiet" onClick={onStub}>{pay.keep ? "Update from a pay stub" : "Use my last pay stub"}</button>
          <button type="button" className="fin-quiet" onClick={onPay}>Change my pay</button>
        </div>
      </div>
    </Dialog>
  );
}

function DeckCard({ style, ...props }: HTMLMotionProps<"div">) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-520, 0, 520], [-20, 0, 20]);
  return <motion.div {...props} style={{ ...style, x, rotate, originY: 0 }} />;
}

/** Your accounts as a deck. Fling the top card either way, or click it, and it goes to the back. */
function CardStack({ data, accounts, today, onEdit, onPay }: { data: FinanceData; accounts: Account[]; today: string; onEdit: (account: Account) => void; onPay: (account: Account) => void }) {
  const [turn, setTurn] = useState({ at: 0, side: -1 });
  const deck = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const refocus = useRef(false);
  const behind = Math.min(2, accounts.length - 1);
  const next = (side: number) => behind && setTurn({ at: turn.at + 1, side });
  useEffect(() => {
    if (refocus.current) [...(deck.current?.querySelectorAll<HTMLElement>(".front .fin-card") ?? [])].at(-1)?.focus();
    refocus.current = false;
  }, [turn.at]);
  return (
    <MotionConfig reducedMotion="user">
      <div ref={deck} className="fin-deck" style={{ marginTop: behind * 12 }}>
        <AnimatePresence initial={false} custom={turn.side}>
          {Array.from({ length: behind + 1 }, (_, depth) => {
            const index = (turn.at + depth) % accounts.length;
            const account = accounts[index];
            const shown = shownBalance(data, account, today);
            const [dollars, cents] = splitMoney(shown.cents);
            const front = depth === 0;
            const spot = { x: 0, y: depth * -12, scale: 1 - depth * 0.08, backgroundColor: CARD_COLORS[depth] };
            return (
              <DeckCard
                key={turn.at + depth}
                className={front ? "front" : undefined}
                aria-hidden={!front}
                style={{ zIndex: 3 - depth }}
                initial={spot}
                animate={spot}
                variants={{ gone: (side: number) => ({ x: side * 520, opacity: 0, zIndex: 4, transition: { duration: 0.32, ease: "easeOut" } }) }}
                exit="gone"
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                drag={front && behind ? "x" : false}
                dragSnapToOrigin
                whileDrag={{ cursor: "grabbing" }}
                onPointerDown={() => { dragged.current = false; }}
                onDragStart={() => { dragged.current = true; }}
                onDragEnd={(_, info) => {
                  const thrown = Math.abs(info.velocity.x) > 500 && info.velocity.x * info.offset.x > 0;
                  if (Math.abs(info.offset.x) > 100 || thrown) next(Math.sign(info.offset.x));
                }}
              >
                <button
                  type="button"
                  className="fin-card"
                  tabIndex={front ? 0 : -1}
                  title={behind ? "Swipe or click for the next account" : undefined}
                  onClick={(event) => {
                    if (dragged.current) return;
                    refocus.current = event.detail === 0;
                    next(-1);
                  }}
                >
                  <span><b>{account.name}</b><small>{KIND_LABELS[account.kind]}</small></span>
                  <span><strong>{dollars}<small>{cents}</small>{shown.owed ? <small> owed</small> : null}</strong>{behind ? <small>{index + 1} of {accounts.length}</small> : null}</span>
                </button>
                {shown.owed && shown.cents > 0 ? <button type="button" className="fin-card-pay" tabIndex={front ? 0 : -1} onClick={() => dragged.current || onPay(account)} aria-label={`Pay ${account.name}`}>Pay</button> : null}
                <button type="button" className="fin-card-edit" tabIndex={front ? 0 : -1} onClick={() => dragged.current || onEdit(account)} aria-label={`Update ${account.name}`}><Pencil size={16} /></button>
              </DeckCard>
            );
          })}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

function Balance({ data, view, today, open, tap }: OverviewProps & { tap: (start: TapStart) => void }) {
  const { safe, health } = view;
  const accounts = data.accounts.filter((account) => !account.archived);
  if (health === "setup") {
    return (
      <div className="fin-invite">
        <strong>Let&apos;s find out what&apos;s safe to spend.</strong>
        <p>{HEALTH_TEXT.setup.text} You type in the balance, so there&apos;s no bank login to share.</p>
        <button type="button" className="fin-cream" onClick={() => open(accountForm(data, today))}>Add an account</button>
      </div>
    );
  }
  return (
    <div className="fin-balance">
      <div data-testid="finance-safe">
        <span>{safe.safe < 0 ? "You're short" : "Safe to spend"}</span>
        <Big cents={Math.abs(safe.safe)} />
        <em>{HEALTH_TEXT[health].label} {safe.hasPayday ? `until ${dayLabel(safe.until)}` : "for 30 days"}</em>
        <div className="fin-quick">
          <button type="button" className="fin-glass wide" onClick={() => tap({ kind: "spent" })}><ArrowUpRight size={17} /> Spent</button>
          <button type="button" className="fin-glass wide" onClick={() => tap({ kind: "paid" })}><CornerUpLeft size={17} /> Paid back</button>
          <button type="button" className="fin-glass wide" onClick={() => tap({ kind: "got" })}><ArrowDownLeft size={17} /> Got paid</button>
        </div>
      </div>
      <CardStack data={data} accounts={accounts} today={today} onEdit={(account) => open(accountForm(data, today, account))} onPay={(account) => tap({ kind: "paid", toId: account.id })} />
    </div>
  );
}

/** Bigger means more of this month's spending. A bubble fills up as its budget gets used. */
/** Spending as bubbles that drift and bump. Throw one, or click it to grow it. */
function FloatingBubbles({ slices, spent, width }: { slices: Slice[]; spent: boolean; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<BubbleField | null>(null);
  field.current ??= new BubbleField();
  const [grown, setGrown] = useState<string | null>(null);
  const still = Boolean(useReducedMotion()) || Boolean(document.querySelector(".reduce-motion"));
  const key = slices.map((slice) => `${slice.id}:${slice.share.toFixed(3)}`).join("|");
  const bubbles = useMemo(() => {
    field.current!.set(slices.map(({ id, share }) => ({ id, share })), width, still);
    return field.current!;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, still]);
  const draw = useCallback(() => {
    box.current?.querySelectorAll<HTMLElement>("[data-bubble]").forEach((node, index) => {
      const body = field.current!.bodies[index];
      if (body) node.style.transform = `translate(${body.x - body.base}px, ${body.y - body.base}px) scale(${body.r / body.base})`;
    });
  }, []);
  useLayoutEffect(draw);
  useEffect(() => {
    if (still || !box.current) return;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      field.current!.step(last ? (now - last) / 1000 : 0);
      last = now;
      draw();
      frame = requestAnimationFrame(tick);
    };
    // Only while it's on screen.
    const watch = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (entry.isIntersecting) frame = requestAnimationFrame(tick);
    });
    watch.observe(box.current);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [still, draw]);

  const grab = useRef<{ id: string; dx: number; dy: number; moved: boolean; at: number; x: number; y: number; vx: number; vy: number } | null>(null);
  const spot = (event: React.PointerEvent) => {
    const edge = box.current!.getBoundingClientRect();
    return { x: event.clientX - edge.left, y: event.clientY - edge.top };
  };
  const drop = () => {
    const held = grab.current;
    if (held?.moved) field.current!.release(...(performance.now() - held.at < 80 ? [held.vx, held.vy] as const : [0, 0] as const));
  };
  return (
    <div
      ref={box}
      className="fin-float"
      style={{ height: bubbles.height }}
      onPointerDown={(event) => {
        const { x, y } = spot(event);
        const body = still ? undefined : field.current!.at(x, y);
        grab.current = body ? { id: body.id, dx: body.x - x, dy: body.y - y, moved: false, at: performance.now(), x, y, vx: 0, vy: 0 } : null;
      }}
      onPointerMove={(event) => {
        const held = grab.current;
        if (!held) return;
        const { x, y } = spot(event);
        if (!held.moved) {
          if (Math.hypot(x - held.x, y - held.y) < 5) return;
          held.moved = true;
          field.current!.hold(held.id);
          event.currentTarget.setPointerCapture(event.pointerId);
        }
        const now = performance.now();
        const seconds = Math.max(0.004, (now - held.at) / 1000);
        Object.assign(held, { vx: held.vx * 0.5 + ((x - held.x) / seconds) * 0.5, vy: held.vy * 0.5 + ((y - held.y) / seconds) * 0.5, at: now, x, y });
        field.current!.drag(x + held.dx, y + held.dy);
      }}
      onPointerUp={drop}
      onPointerCancel={drop}
    >
      {slices.map((slice, index) => {
        const Icon = ICONS[slice.icon];
        const size = (bubbles.bodies[index]?.base ?? 40) * 2;
        const on = grown === slice.id;
        return (
          <button
            key={slice.id}
            type="button"
            data-bubble
            aria-pressed={on}
            className={size < 96 ? "small" : undefined}
            style={{ width: size, height: size }}
            title={`${slice.name}: ${formatMoney(slice.cents)}`}
            onClick={() => {
              if (grab.current?.moved) return;
              field.current!.tap(slice.id);
              setGrown(field.current!.grown);
              if (still) field.current!.settle();
            }}
          >
            {slice.used ? <i style={{ height: `${slice.used * 100}%` }} /> : null}
            <Icon size={size < 96 ? 15 : 20} aria-hidden />
            <span>{slice.name}</span>
            {spent ? <b>{on ? formatMoney(slice.cents, true) : `${Math.max(1, Math.round(slice.share * 100))}%`}</b> : null}
          </button>
        );
      })}
    </div>
  );
}

function Spending({ data, month, save }: { data: FinanceData; month: string; save: PageProps["save"] }) {
  const list = Boolean(data.settings.spendingList);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [list]);
  const max = list ? Infinity : undefined;
  const spent = spendingSlices(data, month, max);
  const slices = spent.length ? spent : waitingSlices(data, max);
  return (
    <section className="fin-glow fin-bubbles">
      <h2>Where it went in {monthLabel(month).split(" ")[0]}</h2>
      <header>
        <Big cents={slices.reduce((total, slice) => total + slice.cents, 0)} />
        <span role="group" aria-label="Show spending as">
          {[false, true].map((option) => (
            <button key={String(option)} type="button" aria-pressed={option === list} onClick={() => save({ "settings/spendingList": option || null })}>{option ? "List" : "Bubbles"}</button>
          ))}
        </span>
      </header>
      {list ? (
        <ul>
          {slices.map((slice) => {
            const Icon = ICONS[slice.icon];
            const percent = Math.max(1, Math.round(slice.share * 100));
            return (
              <li key={slice.id}>
                <i><Icon size={17} aria-hidden /></i>
                <span><b>{slice.name}</b>{spent.length ? <small>{percent}% of spending{slice.used === undefined ? "" : ` · ${Math.round(slice.used * 100)}% of its budget`}</small> : null}</span>
                <strong>{formatMoney(slice.cents)}</strong>
                <em>{spent.length ? <u style={{ width: `${percent}%` }} /> : null}</em>
              </li>
            );
          })}
        </ul>
      ) : <div ref={box}>{width ? <FloatingBubbles slices={slices} spent={spent.length > 0} width={width} /> : null}</div>}
      {spent.length ? null : <p>Nothing spent yet. {list ? "Add some spending to fill this in." : "These grow as you add spending."}</p>}
      {data.categories.length ? null : <button type="button" className="fin-cream" onClick={() => save(starterCategories())}>Add the usual categories</button>}
      {!list && slices.some((slice) => slice.used !== undefined) ? <p>Click one, or throw it. A bubble fills up as you use its budget.</p> : null}
    </section>
  );
}

function TxRow({ data, tx, today, onOpen }: { data: FinanceData; tx: Transaction; today: string; onOpen: () => void }) {
  const row = transactionView(data, tx);
  return (
    <li>
      <button type="button" onClick={onOpen}>
        <Dot icon={transactionIcon(data, tx)} good={row.good} />
        <span><strong>{row.title}</strong><small>{tx.date === today ? "Today" : dayLabel(tx.date)}{tx.status === "pending" ? " · Pending" : ""}</small></span>
        <b className={row.good ? "good" : undefined}>{row.amount}</b>
      </button>
    </li>
  );
}

/** What your spending says, straight. Open a line for the entries behind it. */
function RealTalk({ data, today, open, onImport }: Pick<PageProps, "data" | "today" | "open"> & { onImport: () => void }) {
  const [all, setAll] = useState(false);
  const { talk, months } = useMemo(() => readTrends(data, today), [data, today]);
  const most = Math.max(1, ...months.map((item) => item.cents));
  return (
    <Panel title="Real talk" action={talk.length > 3 ? <button type="button" className="fin-link" onClick={() => setAll(!all)}>{all ? "Less" : `All ${talk.length}`}</button> : null}>
      {months.length > 1 ? (
        <ol className="fin-months">
          {months.map((item, index) => (
            <li key={item.month} className={index === months.length - 1 ? "now" : undefined}>
              <span>{formatMoney(Math.round(item.cents / 100) * 100, true)}</span>
              <i style={{ height: Math.max(4, (item.cents / most) * 80) }} />
              <b>{monthLabel(item.month).slice(0, 3)}</b>
            </li>
          ))}
        </ol>
      ) : null}
      {(all ? talk : talk.slice(0, 3)).map((line) => (
        <details key={line.id} className={`fin-talk ${line.tone}`}>
          <summary><span><b>{line.text}</b>{line.detail ? <small>{line.detail}</small> : null}</span><ChevronDown size={17} aria-hidden /></summary>
          <ul className="fin-list">
            {line.txs.slice(0, 8).map((tx) => <TxRow key={tx.id} data={data} tx={tx} today={today} onOpen={() => open(transactionForm(data, today, tx))} />)}
          </ul>
          {line.txs.length > 8 ? <p className="fin-empty">And {line.txs.length - 8} more in Activity.</p> : null}
        </details>
      ))}
      {talk.length ? null : (
        <div className="fin-quiet-talk">
          <p>{quietReason(data, today)}</p>
          <button type="button" className="fin-quiet" onClick={onImport}><Upload size={15} /> Import a statement</button>
        </div>
      )}
    </Panel>
  );
}

function Overview({ data, view, today, open, save, plan, goPlan, goActivity, onImport }: OverviewProps & { plan: (account: Account) => void; onImport: () => void; goPlan: () => void; goActivity: () => void }) {
  const { safe } = view;
  const setup = view.health === "setup";
  const month = monthOf(today);
  const accounts = data.accounts.filter((account) => !account.archived);
  const hidden = data.accounts.filter((account) => account.archived);
  const recent = data.transactions.filter((tx) => tx.date <= today).slice(0, 6);
  const unplanned = accounts.filter((account) => owedOn(data, account, today) && !planFor(data, account.id));
  const steps = [
    { done: safe.hasPayday, label: "Say when payday is", go: () => open(paydayForm(today)) },
    { done: data.bills.some((bill) => !bill.plan), label: "Add your rent or a bill", go: () => open(billForm(data, today)) },
    { done: data.categories.length > 0, label: "Pick your spending categories", go: () => { save(starterCategories()); goPlan(); } },
    { done: !unplanned.length, label: unplanned.length === 1 ? `Plan how to pay off ${unplanned[0].name}` : "Plan how to pay off what you owe", go: () => (unplanned.length === 1 ? plan(unplanned[0]) : goPlan()) },
  ].filter((step) => !step.done);
  return (
    <>
      {setup ? null : <QuickAdd data={data} today={today} open={open} save={save} />}
      {setup ? null : (
        <details className="fin-panel fin-why">
          <summary><span>{formatMoney(safe.committed)} is already spoken for</span> <small>See how safe to spend is worked out</small><ChevronDown size={17} /></summary>
          <dl>
            {safe.accounts.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{formatMoney(item.cents)}</dd></div>)}
            {safe.lines.map((line) => (
              <div key={line.key}>
                <dt>{line.label}<small>{line.items.map((item) => `${item.label} ${formatMoney(item.cents)}`).join(", ")}</small></dt>
                <dd>-{formatMoney(line.cents)}</dd>
              </div>
            ))}
            <div className="total"><dt>{safe.safe < 0 ? "Short by" : "Safe to spend"}</dt><dd>{formatMoney(Math.abs(safe.safe))}</dd></div>
          </dl>
          <p>{HEALTH_TEXT[view.health].text} Pay that hasn&apos;t arrived isn&apos;t counted. Neither are your savings.</p>
        </details>
      )}

      {steps.length ? (
        <Panel title={setup ? "Then these" : "Make it more accurate"}>
          <ul className="fin-steps">
            {steps.map((step) => <li key={step.label}><button type="button" onClick={step.go}>{step.label} <ChevronRight size={16} /></button></li>)}
          </ul>
        </Panel>
      ) : null}

      {accounts.length ? (
        <>
          <dl className="fin-facts">
            <div><dt>Money in this month</dt><dd>{formatMoney(view.income)}</dd></div>
            <div><dt>Spent this month</dt><dd>{formatMoney(view.spent)}</dd></div>
            <div><dt>Emergency savings</dt><dd>{formatMoney(view.emergency)}</dd></div>
            <div><dt>You owe</dt><dd>{formatMoney(view.debt)}</dd></div>
          </dl>
          <div className="fin-columns">
            <div className="fin-stack">
              <Panel title="Coming up" action={<AddButton label="Bill" onClick={() => open(billForm(data, today))} />}>
                {view.upcoming.length ? (
                  <ul className="fin-list bills">
                    {view.upcoming.map((due) => <BillRow key={`${due.bill.id}${due.date}`} due={due} today={today} onPay={() => open(payBillForm(data, today, due.bill, due.date))} />)}
                  </ul>
                ) : <p className="fin-empty">Nothing due in the next 30 days.</p>}
              </Panel>
              {recent.length ? (
                <Panel title="Recent activity" action={<button type="button" className="fin-link" onClick={goActivity}>View all</button>}>
                  <ul className="fin-list">
                    {recent.map((tx) => <TxRow key={tx.id} data={data} tx={tx} today={today} onOpen={() => open(transactionForm(data, today, tx))} />)}
                  </ul>
                </Panel>
              ) : null}
            </div>
            <div className="fin-stack">
              <RealTalk data={data} today={today} open={open} onImport={onImport} />
              <Spending data={data} month={month} save={save} />
              <Panel title="Accounts" action={<AddButton label="Account" onClick={() => open(accountForm(data, today))} />}>
                <ul className="fin-list">
                  {accounts.map((account) => <AccountRow key={account.id} data={data} account={account} today={today} onOpen={() => open(accountForm(data, today, account))} />)}
                </ul>
                {hidden.length ? (
                  <details className="fin-hidden">
                    <summary>{hidden.length} hidden</summary>
                    <ul className="fin-list">
                      {hidden.map((account) => <AccountRow key={account.id} data={data} account={account} today={today} onOpen={() => open(accountForm(data, today, account))} />)}
                    </ul>
                  </details>
                ) : null}
              </Panel>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

function AccountRow({ data, account, today, onOpen }: { data: FinanceData; account: Account; today: string; onOpen: () => void }) {
  const shown = shownBalance(data, account, today);
  return (
    <li>
      <button type="button" onClick={onOpen}>
        <span><strong>{account.name}</strong><small>{KIND_LABELS[account.kind]}{account.emergency ? ", emergency" : ""} · balance set {dayLabel(account.balanceDate)}</small></span>
        <b>{formatMoney(shown.cents)}{shown.owed ? <small> owed</small> : null}</b>
      </button>
    </li>
  );
}

function Transactions({ data, today, open, save, onImport }: PageProps & { onImport: () => void }) {
  const [month, setMonth] = useState(monthOf(today));
  const [accountId, setAccountId] = useState("");
  const list = data.transactions.filter((tx) => monthOf(tx.date) === month && (!accountId || tx.accountId === accountId || tx.toAccountId === accountId));
  const days = [...new Set(list.map((tx) => tx.date))];
  const move = (count: number) => setMonth(monthOf(addMonths(monthStart(month), count)));
  return (
    <>
      <div className="fin-toolbar">
        <div className="fin-month">
          <button type="button" className="fin-icon" onClick={() => move(-1)} aria-label="Earlier month"><ChevronLeft size={18} /></button>
          <strong>{monthLabel(month)}</strong>
          <button type="button" className="fin-icon" onClick={() => move(1)} aria-label="Later month"><ChevronRight size={18} /></button>
        </div>
        <select aria-label="Account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">All accounts</option>
          {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <button type="button" className="fin-quiet" onClick={onImport}><Upload size={15} /> Import a statement</button>
      </div>
      {days.length ? days.map((day) => (
        <section key={day} className="fin-day">
          <h2>{dayLabel(day)}</h2>
          <ul className="fin-list">
            {list.filter((tx) => tx.date === day).map((tx) => {
              const row = transactionView(data, tx, accountId || undefined);
              return (
                <li key={tx.id}>
                  <button type="button" onClick={() => open(transactionForm(data, today, tx))}>
                    <Dot icon={transactionIcon(data, tx)} good={row.good} />
                    <span><strong>{row.title}</strong><small>{row.detail}</small></span>
                    <b className={row.good ? "good" : undefined}>{row.amount}</b>
                  </button>
                  {tx.status === "pending" ? <button type="button" className="fin-quiet" onClick={() => save(clearPending(tx, today))}>Cleared</button> : null}
                </li>
              );
            })}
          </ul>
        </section>
      )) : <p className="fin-empty">Nothing in {monthLabel(month)}. Add something by hand or import a statement from your bank.</p>}
    </>
  );
}

function Plan({ data, today, open, save, plan, treasury, calendar, onOpenTreasury, onPin }: PageProps & { calendar: Parameters<typeof payShifts>[0]; plan: (account: Account) => void; treasury: unknown; onOpenTreasury: () => void; onPin: (task: PinTask) => void }) {
  const month = monthOf(today);
  const categories = data.categories.filter((category) => !category.archived);
  const bills = data.bills.filter((bill) => !bill.archived && !bill.plan);
  const debts = data.accounts.filter((account) => !account.archived && (owedOn(data, account, today) || planFor(data, account.id)));
  const loose = spentIn(data, month, null);
  const payday = nextPayday(data, today);
  const old = treasuryCategories(treasury);
  return (
    <>
      {old.length && !data.settings.treasuryHandled ? (
        <Panel title="Your old Treasury budget">
          <p className="fin-empty">Bring its spending categories here? {old.map((item) => `${item.name} ${formatMoney(item.budget, true)}`).join(", ")}. Some may be Treasury&apos;s sample numbers, so check them after. Your old months stay where they are.</p>
          <div className="fin-actions">
            <button
              type="button"
              className="fin-solid"
              onClick={() => save(Object.assign({ "settings/treasuryHandled": true }, ...old.map((item) => putRecord("categories", { id: newId(), essential: false, ...item }))))}
            >
              Bring them in
            </button>
            <button type="button" className="fin-quiet" onClick={() => save({ "settings/treasuryHandled": true })}>No thanks</button>
          </div>
        </Panel>
      ) : null}
      <div className="fin-columns">
        <Panel title={`Budget for ${monthLabel(month)}`} action={<AddButton label="Category" onClick={() => open(categoryForm())} />}>
          {categories.length ? (
            <ul className="fin-list">
              {categories.map((category) => {
                const spent = spentIn(data, month, category.id);
                const over = category.budget > 0 && spent > category.budget;
                return (
                  <li key={category.id}>
                    <button type="button" onClick={() => open(categoryForm(category))}>
                      <Dot icon={categoryIcon(category.name)} />
                      <span>
                        <strong>{category.name}</strong>
                        {category.budget ? <progress max={category.budget} value={Math.max(0, Math.min(spent, category.budget))} aria-label={`${category.name} spent`} className={over ? "over" : undefined} /> : null}
                        <small>{category.essential ? "Essential. " : ""}{category.budget ? (over ? `${formatMoney(spent - category.budget)} over budget` : `${formatMoney(category.budget - spent)} left`) : "No budget set"}</small>
                      </span>
                      <b>{formatMoney(spent)}{category.budget ? <small> of {formatMoney(category.budget, true)}</small> : null}</b>
                    </button>
                  </li>
                );
              })}
              {loose ? <li><div><strong>No category</strong><small>Give these a category in Activity</small></div><b>{formatMoney(loose)}</b></li> : null}
            </ul>
          ) : (
            <>
              <p className="fin-empty">Start with the usual ones and change whatever you like.</p>
              <div className="fin-actions"><button type="button" className="fin-solid" onClick={() => save(starterCategories())}>Add the usual categories</button></div>
            </>
          )}
        </Panel>
        <div className="fin-stack">
          <Panel title="Payday" action={<button type="button" className="fin-link" onClick={() => open(paydayForm(today, data.settings.payday))}>{payday ? "Change" : "Set"}</button>}>
            <p className="fin-empty">{payday && data.settings.payday ? `Next one is ${dayLabel(payday)}. ${REPEAT_LABELS[data.settings.payday.repeat]}.` : "Not set. Safe to spend plans for the next 30 days until it is."}</p>
          </Panel>
          <PaycheckPanel data={data} today={today} open={open} calendar={calendar} />
          <Panel title="Paying it off" action={<AddButton label="What you owe" onClick={() => open(debtForm(data, today))} />}>
            {debts.length ? (
              <ul className="fin-list">
                {debts.map((account) => {
                  const bill = planFor(data, account.id);
                  const going = bill && planProgress(data, bill, today);
                  const inside = (
                    <>
                      <span>
                        <strong>{account.name}</strong>
                        {going ? <progress max={1} value={going.share} aria-label={`${account.name} paid off`} /> : null}
                        <small>{going ? planLine(going, (day) => dayLabel(day, true)) : "No plan yet. Make one"}</small>
                      </span>
                      <b>{formatMoney(owedOn(data, account, today))}<small> {going ? "left" : "owed"}</small></b>
                    </>
                  );
                  return bill && going?.done
                    ? <li key={account.id}><div><strong>{account.name}</strong><small>{planLine(going, dayLabel)}</small></div><button type="button" className="fin-quiet" onClick={() => save(stopPlan(bill))} aria-label={`Clear the ${account.name} plan`}>Clear</button></li>
                    : <li key={account.id}><button type="button" onClick={() => plan(account)}>{inside}</button></li>;
                })}
              </ul>
            ) : <p className="fin-empty">Owe somebody? Add it, pick a number, and see the day it&apos;s gone.</p>}
          </Panel>
          <Panel title="Bills" action={<AddButton label="Bill" onClick={() => open(billForm(data, today))} />}>
            {bills.length ? (
              <ul className="fin-list">
                {bills.map((bill) => (
                  <li key={bill.id}>
                    <button type="button" onClick={() => open(billForm(data, today, bill))}>
                      <span><strong>{bill.name}</strong><small>{REPEAT_LABELS[bill.repeat]}{bill.toAccountId ? ", pays down what you owe" : ""}</small></span>
                      <b>{formatMoney(bill.cents)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="fin-empty">Rent, phone, card payments: anything you have to pay.</p>}
          </Panel>
          <Panel title="Set aside" action={<AddButton label="Set aside" onClick={() => open(reserveForm())} />}>
            {data.reserves.length ? (
              <ul className="fin-list">
                {data.reserves.map((reserve) => (
                  <li key={reserve.id}>
                    <button type="button" onClick={() => open(reserveForm(reserve))}>
                      <span><strong>{reserve.name}</strong>{reserve.emergency ? <small>Emergency money</small> : null}</span>
                      <b>{formatMoney(reserve.cents)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="fin-empty">Hold money in checking for something, without moving it.</p>}
          </Panel>
          <Panel title="PIN lock" action={<button type="button" className="fin-link" onClick={() => onPin(data.settings.lock ? "change" : "set")}>{data.settings.lock ? "Change" : "Set a PIN"}</button>}>
            <p className="fin-empty">{data.settings.lock ? "On, here and on your phone. This page locks after 5 quiet minutes." : "Keep out anyone who picks up your phone or laptop. One PIN works on both."}</p>
            {data.settings.lock ? <div className="fin-actions"><button type="button" className="fin-quiet" onClick={() => onPin("remove")}>Turn off</button></div> : null}
          </Panel>
        </div>
      </div>
      {treasury ? <button type="button" className="fin-link" onClick={onOpenTreasury}>Open the old Treasury budget <ChevronRight size={15} /></button> : null}
    </>
  );
}
