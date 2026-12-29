import Feather from "@expo/vector-icons/Feather";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { LockedFinance, PinEntry, useFinanceLock } from "../components/finance/FinanceLock";
import { FinanceForm, FinanceSheet } from "../components/finance/FinanceSheet";
import { StatementImport } from "../components/finance/StatementImport";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { ActionButton, IconButton, Page, SegmentedControl, Title } from "../components/UI";
import { useLifeOS } from "../lib/LifeOSContext";
import { biometricCheck, biometricFor, biometricName, setBiometricFor } from "../lib/biometrics";
import {
  accountForm,
  addMonths,
  billForm,
  categoryForm,
  clearPending,
  formatMoney,
  HEALTH_TEXT,
  KIND_LABELS,
  monthOf,
  monthStart,
  nextPayday,
  overview,
  payBillForm,
  paydayForm,
  REPEAT_LABELS,
  reserveForm,
  shownBalance,
  spentIn,
  starterCategories,
  transactionForm,
  transactionView,
  type FinanceData,
  type FinancePatch,
  type Form,
  type PinTask,
} from "../lib/finance";
import { toDateKey } from "../lib/helpers";
import { useMinute } from "../lib/house";
import { useFinance } from "../lib/useFinance";

type Tab = "overview" | "transactions" | "plan";
type PageProps = { data: FinanceData; today: string; open: (form: Form) => void; save: (patch: FinancePatch) => void };

const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export function FinanceScreen() {
  const { theme, user } = useLifeOS();
  const { data, status, error, save } = useFinance(user.uid);
  const today = toDateKey(useMinute());
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const [tab, setTab] = useState<Tab>("overview");
  const [form, setForm] = useState<Form | null>(null);
  const [importing, setImporting] = useState(false);
  const [pinTask, setPinTask] = useState<PinTask | null>(null);
  const lock = data.settings.lock;
  const { here, open: unlocked, covered, refresh, lockNow } = useFinanceLock(lock);
  const hasAccounts = data.accounts.some((account) => !account.archived);
  const add = () => setForm(hasAccounts ? transactionForm(data, today) : accountForm(data, today));
  const page = { data, today, open: setForm, save };

  if (status === "ready" && lock && !unlocked) {
    return (
      <Page>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: tabBarPad }}>
          <LockedFinance lock={lock} here={here} onOpen={refresh} onReset={() => save({ "settings/lock": null })} />
        </ScrollView>
      </Page>
    );
  }

  return (
    <Page>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: tabBarPad, gap: 18 }}>
        <View style={styles.between}>
          <Title>Finance</Title>
          {status === "ready" ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {lock ? <IconButton icon="lock" label="Lock Finance" onPress={lockNow} /> : null}
              <IconButton icon="plus" label={hasAccounts ? "Add transaction" : "Add an account"} onPress={add} />
            </View>
          ) : null}
        </View>
        {error ? <Text accessibilityRole="alert" style={[styles.body, { color: theme.danger, fontWeight: "700" }]}>{error}</Text> : null}
        {status === "loading" ? <Text style={[styles.body, { color: theme.muted }]}>Opening your finances…</Text> : null}
        {status === "error" ? (
          <Text accessibilityRole="alert" style={[styles.body, { color: theme.danger }]}>Couldn&apos;t open your finances. Nothing was changed. Check your connection, and it will open by itself.</Text>
        ) : null}
        {status === "ready" ? (
          <>
            <SegmentedControl
              value={tab}
              onChange={setTab}
              options={[{ key: "overview", label: "Overview" }, { key: "transactions", label: "Transactions" }, { key: "plan", label: "Plan" }]}
            />
            {tab === "overview" ? <Overview {...page} goPlan={() => setTab("plan")} /> : null}
            {tab === "transactions" ? <Transactions {...page} onImport={() => (hasAccounts ? setImporting(true) : setForm(accountForm(data, today)))} /> : null}
            {tab === "plan" ? <Plan {...page} onPin={setPinTask} /> : null}
          </>
        ) : null}
      </ScrollView>
      {covered ? <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} /> : null}
      {pinTask ? (
        <FinanceSheet title={pinTask === "set" ? "Lock Finance" : pinTask === "change" ? "Change your PIN" : "Turn off the PIN"} onClose={() => setPinTask(null)}>
          <PinEntry
            task={pinTask}
            lock={lock}
            onDone={(result) => {
              if (result.patch) save(result.patch);
              setPinTask(null);
            }}
          />
        </FinanceSheet>
      ) : null}
      {form ? <FinanceForm form={form} onSave={save} onClose={() => setForm(null)} /> : null}
      {importing ? <StatementImport data={data} onSave={save} onClose={() => setImporting(false)} /> : null}
    </Page>
  );
}

function Panel({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  const { theme } = useLifeOS();
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.between, styles.panelHead]}>
        <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{title}</Text>
        {action ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}>
            <Text style={{ color: theme.accent, fontSize: 14, fontWeight: "800" }}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

type RowProps = { title: string; detail?: string; amount?: string; amountNote?: string; good?: boolean; late?: boolean; progress?: number; onPress?: () => void; action?: string; actionLabel?: string; onAction?: () => void };

function Row({ title, detail, amount, amountNote, good, late, progress, onPress, action, actionLabel, onAction }: RowProps) {
  const { theme } = useLifeOS();
  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
          {progress === undefined ? null : (
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View style={{ height: 6, width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`, backgroundColor: progress > 1 ? theme.danger : theme.accent }} />
            </View>
          )}
          {detail ? <Text style={[styles.detail, { color: late ? theme.danger : theme.muted }]}>{detail}</Text> : null}
        </View>
        {amount ? (
          <Text style={[styles.amount, { color: good ? theme.success : theme.text }]}>
            {amount}
            {amountNote ? <Text style={{ color: theme.muted, fontSize: 13, fontWeight: "500" }}> {amountNote}</Text> : null}
          </Text>
        ) : (
          <Feather name="chevron-right" size={18} color={theme.muted} />
        )}
      </Pressable>
      {action ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel ?? action} hitSlop={6} onPress={onAction} style={({ pressed }) => [styles.pill, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
          <Text style={{ color: theme.text, fontSize: 13, fontWeight: "800" }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Note({ children }: { children: ReactNode }) {
  const { theme } = useLifeOS();
  return <Text style={[styles.body, styles.note, { color: theme.muted }]}>{children}</Text>;
}

function Overview({ data, today, open, save, goPlan }: PageProps & { goPlan: () => void }) {
  const { theme } = useLifeOS();
  const [why, setWhy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const view = useMemo(() => overview(data, today), [data, today]);
  const { safe } = view;
  const health = HEALTH_TEXT[view.health];
  const setup = view.health === "setup";
  const accounts = data.accounts.filter((account) => !account.archived);
  const hidden = data.accounts.filter((account) => account.archived);
  const tone = view.health === "short" ? theme.danger : view.health === "covered" ? theme.success : theme.text;
  const steps = [
    { done: accounts.length > 0, label: "Add an account", go: () => open(accountForm(data, today)) },
    { done: safe.hasPayday, label: "Say when payday is", go: () => open(paydayForm(today)) },
    { done: data.bills.length > 0, label: "Add your rent or a bill", go: () => open(billForm(data, today)) },
    { done: data.categories.length > 0, label: "Pick your spending categories", go: () => { save(starterCategories()); goPlan(); } },
  ].filter((step) => !step.done);
  const facts = [
    ["In checking and cash", safe.available],
    ["Already spoken for", safe.committed],
    ["Money in this month", view.income],
    ["Spent this month", view.spent],
    ["Emergency savings", view.emergency],
    ["You owe", view.debt],
  ] as const;
  const line = (label: string, amount: string, detail?: string, total?: boolean) => (
    <View key={label} style={[styles.between, styles.mathRow, { borderTopColor: total ? theme.text : theme.border, borderTopWidth: total ? 2 : 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: total ? "800" : "600" }}>{label}</Text>
        {detail ? <Text style={[styles.detail, { color: theme.muted }]}>{detail}</Text> : null}
      </View>
      <Text style={[styles.amount, { color: theme.text }]}>{amount}</Text>
    </View>
  );
  const accountRow = (account: FinanceData["accounts"][number]) => {
    const shown = shownBalance(data, account, today);
    return (
      <Row
        key={account.id}
        title={account.name}
        detail={`${KIND_LABELS[account.kind]}${account.emergency ? ", emergency" : ""} · set ${dayLabel(account.balanceDate)}`}
        amount={formatMoney(shown.cents)}
        amountNote={shown.owed ? "owed" : undefined}
        onPress={() => open(accountForm(data, today, account))}
      />
    );
  };

  return (
    <>
      <View style={[styles.safe, { backgroundColor: theme.soft }]}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>
          {safe.safe < 0 ? "You're short" : "Safe to spend"}
          {setup ? "" : safe.hasPayday ? ` until payday, ${dayLabel(safe.until)}` : " for the next 30 days"}
        </Text>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.big, { color: theme.text }]}>{setup ? "–" : formatMoney(Math.abs(safe.safe))}</Text>
        <Text style={[styles.body, { color: theme.text }]}>
          <Text style={{ color: tone, fontWeight: "800" }}>{health.label}. </Text>
          {health.text}
        </Text>
        {setup ? null : (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: why }} hitSlop={10} onPress={() => setWhy(!why)} style={styles.why}>
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: "800" }}>How this is worked out</Text>
            <Feather name={why ? "chevron-up" : "chevron-down"} size={16} color={theme.text} />
          </Pressable>
        )}
        {why && !setup ? (
          <View>
            {safe.accounts.map((item) => line(item.label, formatMoney(item.cents)))}
            {safe.lines.map((item) => line(item.label, `-${formatMoney(item.cents)}`, item.items.map((part) => `${part.label} ${formatMoney(part.cents)}`).join(", ")))}
            {line(safe.safe < 0 ? "Short by" : "Safe to spend", formatMoney(Math.abs(safe.safe)), undefined, true)}
            <Text style={[styles.body, { color: theme.muted, marginTop: 10 }]}>Pay that hasn&apos;t arrived isn&apos;t counted. Neither are your savings.</Text>
          </View>
        ) : null}
      </View>

      {steps.length ? (
        <Panel title={accounts.length ? "Make it more accurate" : "Start here"}>
          {steps.map((step) => <Row key={step.label} title={step.label} onPress={step.go} />)}
        </Panel>
      ) : null}

      {accounts.length ? (
        <View style={styles.facts}>
          {facts.map(([label, cents]) => (
            <View key={label} style={styles.fact}>
              <Text style={{ color: theme.muted, fontSize: 13 }}>{label}</Text>
              <Text style={[styles.factValue, { color: theme.text }]}>{formatMoney(cents)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Panel title="Coming up" action="Add bill" onAction={() => open(billForm(data, today))}>
        {view.upcoming.length ? (
          view.upcoming.map((due) => (
            <Row
              key={`${due.bill.id}${due.date}`}
              title={due.bill.name}
              detail={`${due.overdue ? "Was due" : due.date === today ? "Due today," : "Due"} ${dayLabel(due.date)}`}
              late={due.overdue}
              amount={formatMoney(due.bill.cents)}
              action="Paid"
              actionLabel={`Mark ${due.bill.name} paid`}
              onAction={() => open(payBillForm(data, today, due.bill, due.date))}
            />
          ))
        ) : (
          <Note>Nothing due in the next 30 days.</Note>
        )}
      </Panel>
      <Panel title="Accounts" action="Add account" onAction={() => open(accountForm(data, today))}>
        {accounts.length ? accounts.map(accountRow) : <Note>No accounts yet. You type in the balance, so there&apos;s no bank login to share.</Note>}
        {showHidden ? hidden.map(accountRow) : null}
        {hidden.length ? <Row title={showHidden ? "Hide removed accounts" : `${hidden.length} removed`} onPress={() => setShowHidden(!showHidden)} /> : null}
      </Panel>
    </>
  );
}

function Transactions({ data, today, open, save, onImport }: PageProps & { onImport: () => void }) {
  const { theme } = useLifeOS();
  const [month, setMonth] = useState(monthOf(today));
  const list = data.transactions.filter((tx) => monthOf(tx.date) === month);
  const days = Array.from(new Set(list.map((tx) => tx.date)));
  const move = (count: number) => setMonth(monthOf(addMonths(monthStart(month), count)));
  return (
    <>
      <View style={styles.between}>
        <IconButton icon="chevron-left" label="Earlier month" onPress={() => move(-1)} />
        <Text style={[styles.heading, { color: theme.text }]}>{monthLabel(month)}</Text>
        <IconButton icon="chevron-right" label="Later month" onPress={() => move(1)} />
      </View>
      <ActionButton label="Import a statement" icon="upload" quiet onPress={onImport} />
      {days.length ? (
        days.map((day) => (
          <Panel key={day} title={dayLabel(day)}>
            {list.filter((tx) => tx.date === day).map((tx) => {
              const row = transactionView(data, tx);
              return (
                <Row
                  key={tx.id}
                  {...row}
                  onPress={() => open(transactionForm(data, today, tx))}
                  action={tx.status === "pending" ? "Went through" : undefined}
                  onAction={() => save(clearPending(tx, today))}
                />
              );
            })}
          </Panel>
        ))
      ) : (
        <Text style={[styles.body, { color: theme.muted }]}>Nothing in {monthLabel(month)}. Add something with + or import a statement from your bank.</Text>
      )}
    </>
  );
}

/** One PIN for every device. Face ID is a choice for this phone only. */
function LockPanel({ data, onPin }: { data: FinanceData; onPin: (task: PinTask) => void }) {
  const { theme } = useLifeOS();
  const hash = data.settings.lock?.hash;
  const [name, setName] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    void biometricName().then(setName);
    void biometricFor().then((saved) => setOn(Boolean(hash) && saved === hash));
  }, [hash]);
  const toggle = async (next: boolean) => {
    if (next && !(await biometricCheck())) return;
    await setBiometricFor(next && hash ? hash : null);
    setOn(next);
  };
  return (
    <Panel title="PIN lock" action={hash ? "Change" : "Set a PIN"} onAction={() => onPin(hash ? "change" : "set")}>
      <Note>{hash ? "On, here and on the website. Finance locks when you're away from it for a minute." : "Keep out anyone who picks up your phone or laptop. One PIN works on both."}</Note>
      {hash && name ? (
        <View style={[styles.row, styles.toggle, { borderTopColor: theme.border }]}>
          <Text style={[styles.rowTitle, { color: theme.text }]}>Open with {name}</Text>
          <Switch accessibilityLabel={`Open with ${name}`} value={on} onValueChange={(next) => void toggle(next)} trackColor={{ true: theme.accent }} />
        </View>
      ) : null}
      {hash ? <Row title="Turn off the PIN" onPress={() => onPin("remove")} /> : null}
    </Panel>
  );
}

function Plan({ data, today, open, save, onPin }: PageProps & { onPin: (task: PinTask) => void }) {
  const month = monthOf(today);
  const categories = data.categories.filter((category) => !category.archived);
  const bills = data.bills.filter((bill) => !bill.archived);
  const loose = spentIn(data, month, null);
  const payday = nextPayday(data, today);
  return (
    <>
      <Panel title="Payday" action={payday ? "Change" : "Set"} onAction={() => open(paydayForm(today, data.settings.payday))}>
        <Note>{payday && data.settings.payday ? `Next one is ${dayLabel(payday)}. ${REPEAT_LABELS[data.settings.payday.repeat]}.` : "Not set. Safe to spend plans for the next 30 days until it is."}</Note>
      </Panel>
      <Panel title={`${monthLabel(month)} budget`} action="Add" onAction={() => open(categoryForm())}>
        {categories.length ? (
          categories.map((category) => {
            const spent = spentIn(data, month, category.id);
            const left = category.budget - spent;
            return (
              <Row
                key={category.id}
                title={category.name}
                progress={category.budget ? spent / category.budget : undefined}
                detail={`${category.essential ? "Essential. " : ""}${category.budget ? (left < 0 ? `${formatMoney(-left)} over budget` : `${formatMoney(left)} left`) : "No budget set"}`}
                amount={formatMoney(spent)}
                amountNote={category.budget ? `of ${formatMoney(category.budget, true)}` : undefined}
                onPress={() => open(categoryForm(category))}
              />
            );
          })
        ) : (
          <>
            <Note>Start with the usual ones and change whatever you like.</Note>
            <View style={{ padding: 18, paddingTop: 0 }}><ActionButton label="Add the usual categories" onPress={() => save(starterCategories())} /></View>
          </>
        )}
        {categories.length && loose ? <Row title="No category" detail="Give these a category in Transactions" amount={formatMoney(loose)} /> : null}
      </Panel>
      <Panel title="Bills" action="Add bill" onAction={() => open(billForm(data, today))}>
        {bills.length ? (
          bills.map((bill) => (
            <Row key={bill.id} title={bill.name} detail={`${REPEAT_LABELS[bill.repeat]}${bill.toAccountId ? ", pays down what you owe" : ""}`} amount={formatMoney(bill.cents)} onPress={() => open(billForm(data, today, bill))} />
          ))
        ) : (
          <Note>Rent, phone, card payments: anything you have to pay.</Note>
        )}
      </Panel>
      <Panel title="Set aside" action="Add" onAction={() => open(reserveForm())}>
        {data.reserves.length ? (
          data.reserves.map((reserve) => (
            <Row key={reserve.id} title={reserve.name} detail={reserve.emergency ? "Emergency money" : undefined} amount={formatMoney(reserve.cents)} onPress={() => open(reserveForm(reserve))} />
          ))
        ) : (
          <Note>Hold money in checking for something, without moving it.</Note>
        )}
      </Panel>
      <LockPanel data={data} onPin={onPin} />
    </>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  note: { paddingHorizontal: 18, paddingBottom: 18 },
  heading: { fontSize: 17, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 20, overflow: "hidden" },
  panelHead: { paddingHorizontal: 18, paddingVertical: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, paddingRight: 18 },
  toggle: { justifyContent: "space-between", minHeight: 62, paddingLeft: 18 },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 62, paddingLeft: 18, paddingVertical: 11 },
  rowTitle: { fontSize: 15, fontWeight: "700" },
  detail: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  amount: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  pill: { minHeight: 38, paddingHorizontal: 13, borderRadius: 11, borderWidth: 1, justifyContent: "center" },
  track: { height: 6, borderRadius: 3, overflow: "hidden", marginTop: 8, marginBottom: 4, maxWidth: 220 },
  safe: { borderRadius: 24, padding: 20, gap: 6 },
  big: { fontSize: 54, lineHeight: 62, fontWeight: "800", letterSpacing: -2, fontVariant: ["tabular-nums"] },
  why: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, minHeight: 28 },
  mathRow: { alignItems: "flex-start", paddingVertical: 10 },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
  fact: { width: "50%" },
  factValue: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4, marginTop: 3, fontVariant: ["tabular-nums"] },
});
