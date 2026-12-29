"use client";

import "./Finance.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Lock, Plus, Upload, X } from "lucide-react";
import { get, ref } from "firebase/database";
import { LockedFinance, PinEntry, useFinanceLock } from "./FinanceLock";
import { TreasuryOSDashboard } from "./TreasuryOSDashboard";
import { useFinance } from "./useFinance";
import { toDateKey } from "@/lib/dateKey";
import { getClientDatabase } from "@/lib/firebase";
import {
  accountForm, addMonths, billForm, categoryForm, clearPending, formatMoney, HEALTH_TEXT, importRows, KIND_LABELS, looksFlipped, monthOf, monthStart, newId, nextPayday,
  overview, parseStatement, payBillForm, paydayForm, putRecord, REPEAT_LABELS, reserveForm, reviewStatement, shownBalance, spentIn, starterCategories, transactionForm,
  transactionView, treasuryCategories,
  type Account, type BillDue, type FinanceData, type FinancePatch, type Form, type PinTask, type ReviewRow, type StatementRow, type Values,
} from "@/lib/finance";

type Tab = "overview" | "transactions" | "plan";
const TABS: { key: Tab; label: string }[] = [{ key: "overview", label: "Overview" }, { key: "transactions", label: "Transactions" }, { key: "plan", label: "Plan" }];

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
    box.current?.querySelector<HTMLElement>("input,button.fin-choice")?.focus();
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

function FormDialog({ form, onSave, onClose }: { form: Form; onSave: (patch: FinancePatch) => void; onClose: () => void }) {
  const [values, setValues] = useState<Values>(form.initial);
  const [error, setError] = useState("");
  const set = (key: string, value: string | boolean) => {
    setError("");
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
          if ("error" in result) return setError(result.error);
          onSave(result.patch);
          onClose();
        }}
      >
        <div className="fin-fields">
          {form.fields.filter((field) => !field.show || field.show(values)).map((field) => {
            const id = `fin-${field.key}`;
            const hint = field.hint ? <small id={`${id}-hint`}>{field.hint}</small> : null;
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
          <button type="submit" className="fin-solid">{form.submitLabel}</button>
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

export function FinanceDashboard({ user }: { user: { uid: string; email: string | null; displayName?: string | null } | null }) {
  // Without a database (local test login) the page still works, but keeps nothing.
  const uid = user && getClientDatabase() ? user.uid : null;
  const { data, status, error, save } = useFinance(uid);
  const today = useToday();
  const [tab, setTab] = useState<Tab>("overview");
  const [form, setForm] = useState<Form | null>(null);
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
  const addTransaction = () => setForm(hasAccounts ? transactionForm(data, today) : accountForm(data, today));

  return (
    <div className="os-dashboard fin">
      <div className="os-hero">
        <div>
          <h1>Finance</h1>
          <p>What you have, what it has to cover, and what&apos;s left.</p>
        </div>
        {status === "ready" ? (
          <div className="fin-actions top">
            {lock ? <button type="button" className="fin-quiet" onClick={lockNow}><Lock size={15} /> Lock</button> : null}
            <button type="button" className="fin-solid" onClick={addTransaction}><Plus size={16} /> {hasAccounts ? "Add transaction" : "Add an account"}</button>
          </div>
        ) : null}
      </div>
      {error ? <p className="fin-error" role="alert">{error}</p> : null}
      {!uid ? <p className="fin-note">Nothing on this page is being saved. Sign in with your account to keep it.</p> : null}
      {status === "loading" ? <p className="fin-note" role="status">Opening your finances…</p> : null}
      {status === "error" ? <p className="fin-error" role="alert">Couldn&apos;t open your finances. Nothing was changed. Check your connection and reload.</p> : null}
      {status === "ready" ? (
        <>
          <div className="fin-tabs" role="tablist" aria-label="Finance pages">
            {TABS.map((item) => <button key={item.key} type="button" role="tab" aria-selected={tab === item.key} onClick={() => setTab(item.key)}>{item.label}</button>)}
          </div>
          {tab === "overview" ? <Overview data={data} view={view} today={today} open={setForm} save={save} goPlan={() => setTab("plan")} /> : null}
          {tab === "transactions" ? <Transactions data={data} today={today} open={setForm} save={save} onImport={() => (hasAccounts ? setImporting(true) : setForm(accountForm(data, today)))} /> : null}
          {tab === "plan" ? <Plan data={data} today={today} open={setForm} save={save} treasury={treasury} onOpenTreasury={() => setShowTreasury(true)} onPin={setPinTask} /> : null}
        </>
      ) : null}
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

type PageProps = { data: FinanceData; today: string; open: (form: Form) => void; save: (patch: FinancePatch) => void };

function BillRow({ due, today, onPay }: { due: BillDue; today: string; onPay: () => void }) {
  return (
    <li>
      <div>
        <strong>{due.bill.name}</strong>
        <small className={due.overdue ? "late" : undefined}>{due.overdue ? "Was due" : due.date === today ? "Due today," : "Due"} {dayLabel(due.date)}</small>
      </div>
      <b>{formatMoney(due.bill.cents)}</b>
      <button type="button" className="fin-quiet" onClick={onPay} aria-label={`Mark ${due.bill.name} paid`}><Check size={14} /> Paid</button>
    </li>
  );
}

function Overview({ data, view, today, open, save, goPlan }: PageProps & { view: ReturnType<typeof overview>; goPlan: () => void }) {
  const { safe } = view;
  const health = HEALTH_TEXT[view.health];
  const accounts = data.accounts.filter((account) => !account.archived);
  const hidden = data.accounts.filter((account) => account.archived);
  const steps = [
    { done: accounts.length > 0, label: "Add an account", go: () => open(accountForm(data, today)) },
    { done: safe.hasPayday, label: "Say when payday is", go: () => open(paydayForm(today)) },
    { done: data.bills.length > 0, label: "Add your rent or a bill", go: () => open(billForm(data, today)) },
    { done: data.categories.length > 0, label: "Pick your spending categories", go: () => { save(starterCategories()); goPlan(); } },
  ];
  const left = steps.filter((step) => !step.done);
  const until = safe.hasPayday ? `until payday, ${dayLabel(safe.until)}` : "for the next 30 days";
  return (
    <>
      <section className={`fin-safe ${view.health}`} data-testid="finance-safe">
        <div>
          <span>{safe.safe < 0 ? "You're short" : "Safe to spend"} {view.health === "setup" ? "" : until}</span>
          <strong>{view.health === "setup" ? "–" : formatMoney(Math.abs(safe.safe))}</strong>
          <p><i>{health.label}</i> {health.text}</p>
        </div>
        {view.health === "setup" ? null : (
          <details>
            <summary>How this is worked out <ChevronDown size={15} /></summary>
            <dl>
              {safe.accounts.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{formatMoney(item.cents)}</dd></div>)}
              {safe.lines.map((line) => (
                <div key={line.key} className="group">
                  <dt>{line.label}<small>{line.items.map((item) => `${item.label} ${formatMoney(item.cents)}`).join(", ")}</small></dt>
                  <dd>-{formatMoney(line.cents)}</dd>
                </div>
              ))}
              <div className="total"><dt>{safe.safe < 0 ? "Short by" : "Safe to spend"}</dt><dd>{formatMoney(Math.abs(safe.safe))}</dd></div>
            </dl>
            <p>Pay that hasn&apos;t arrived isn&apos;t counted. Neither are your savings.</p>
          </details>
        )}
      </section>

      {left.length ? (
        <Panel title={accounts.length ? "Make it more accurate" : "Start here"}>
          <ul className="fin-steps">
            {left.map((step) => <li key={step.label}><button type="button" onClick={step.go}>{step.label} <ChevronRight size={16} /></button></li>)}
          </ul>
        </Panel>
      ) : null}

      {accounts.length ? (
        <dl className="fin-facts">
          <div><dt>In checking and cash</dt><dd>{formatMoney(safe.available)}</dd></div>
          <div><dt>Already spoken for</dt><dd>{formatMoney(safe.committed)}</dd></div>
          <div><dt>Money in this month</dt><dd>{formatMoney(view.income)}</dd></div>
          <div><dt>Spent this month</dt><dd>{formatMoney(view.spent)}</dd></div>
          <div><dt>Emergency savings</dt><dd>{formatMoney(view.emergency)}</dd></div>
          <div><dt>You owe</dt><dd>{formatMoney(view.debt)}</dd></div>
        </dl>
      ) : null}

      <div className="fin-columns">
        <Panel title="Coming up" action={<AddButton label="Bill" onClick={() => open(billForm(data, today))} />}>
          {view.upcoming.length ? (
            <ul className="fin-list bills">
              {view.upcoming.map((due) => <BillRow key={`${due.bill.id}${due.date}`} due={due} today={today} onPay={() => open(payBillForm(data, today, due.bill, due.date))} />)}
            </ul>
          ) : <p className="fin-empty">Nothing due in the next 30 days.</p>}
        </Panel>
        <Panel title="Accounts" action={<AddButton label="Account" onClick={() => open(accountForm(data, today))} />}>
          {accounts.length ? (
            <ul className="fin-list">
              {accounts.map((account) => <AccountRow key={account.id} data={data} account={account} today={today} onOpen={() => open(accountForm(data, today, account))} />)}
            </ul>
          ) : <p className="fin-empty">No accounts yet. You type in the balance, so there&apos;s no bank login to share.</p>}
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
                    <span><strong>{row.title}</strong><small>{row.detail}</small></span>
                    <b className={row.good ? "good" : undefined}>{row.amount}</b>
                  </button>
                  {tx.status === "pending" ? <button type="button" className="fin-quiet" onClick={() => save(clearPending(tx, today))}>Went through</button> : null}
                </li>
              );
            })}
          </ul>
        </section>
      )) : <p className="fin-empty">Nothing in {monthLabel(month)}. Add something by hand or import a statement from your bank.</p>}
    </>
  );
}

function Plan({ data, today, open, save, treasury, onOpenTreasury, onPin }: PageProps & { treasury: unknown; onOpenTreasury: () => void; onPin: (task: PinTask) => void }) {
  const month = monthOf(today);
  const categories = data.categories.filter((category) => !category.archived);
  const bills = data.bills.filter((bill) => !bill.archived);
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
              {loose ? <li><div><strong>No category</strong><small>Give these a category in Transactions</small></div><b>{formatMoney(loose)}</b></li> : null}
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
