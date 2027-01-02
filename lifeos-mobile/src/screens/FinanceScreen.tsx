import Feather from "@expo/vector-icons/Feather";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Alert, Animated, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LockedFinance, PinEntry, useFinanceLock } from "../components/finance/FinanceLock";
import { FinanceForm, FinanceSheet } from "../components/finance/FinanceSheet";
import { NoSpendSheet } from "../components/finance/NoSpendSheet";
import { PlanSheet } from "../components/finance/PlanSheet";
import { PaycheckSheet } from "../components/finance/PaycheckSheet";
import { TapSheet, type TapStart } from "../components/finance/TapSheet";
import { StatementImport } from "../components/finance/StatementImport";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { BigMoney, CardStack, GlassButton, GlassTabs, GLOW, GlowSky, IconDot } from "../components/finance/FinanceLook";
import { SpendingPanel } from "../components/finance/SpendingPanel";
import { PlaceSheet } from "../components/PlaceSheet";
import { ActionButton, IconButton } from "../components/UI";
import { useLifeOS } from "../lib/LifeOSContext";
import { biometricCheck, biometricFor, biometricName, biometricsNeedBuild, setBiometricFor } from "../lib/biometrics";
import {
  type Account,
  type BillDue,
  accountForm,
  addMonths,
  billForm,
  categoryForm,
  clearPending,
  debtForm,
  dropRecord,
  formatMoney,
  HEALTH_TEXT,
  hoursText,
  KIND_LABELS,
  markBillRecorded,
  monthOf,
  monthStart,
  nextPayday,
  overview,
  paycheck,
  payForm,
  payPeriods,
  payShifts,
  stubForm,
  LOG_ANYWAY,
  notEnough,
  oneLine,
  overBudget,
  owedOn,
  parseQuick,
  planFor,
  planLine,
  planProgress,
  payBillForm,
  paydayForm,
  REPEAT_LABELS,
  putRecord,
  quickExample,
  quietReason,
  readTrends,
  reserveForm,
  shownBalance,
  spentIn,
  starterCategories,
  stopPlan,
  transactionForm,
  transactionView,
  spendingSlices,
  waitingSlices,
  transactionIcon,
  categoryIcon,
  type FinanceData,
  type FinanceIcon,
  type FinancePatch,
  type Form,
  type PinTask,
  type Short,
  type Transaction,
  type Warning,
} from "../lib/finance";
import { toDateKey } from "../lib/helpers";
import { useMinute } from "../lib/house";
import { scoreLine } from "../lib/noSpend";
import { setNoSpend, usePlaces, useVisits } from "../lib/places";
import { useLayout } from "../lib/layout";
import { useFinance } from "../lib/useFinance";
import { useJiggle } from "../lib/useJiggle";
import { useStrip } from "../lib/useStrip";

const CORNER = 32;
const SHEET_SWAP_MS = 450;
type Tab = "overview" | "transactions" | "plan";
type PageProps = { plan: (account: Account) => void; data: FinanceData; today: string; open: (form: Form) => void; tap: (start: TapStart) => void; save: (patch: FinancePatch) => void };

const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const dayLabelYear = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

/** Settings opens this at the lock. `lockAt` changes on every visit so it works more than once. */
export function FinanceScreen({ route }: { route?: { params?: { lockAt?: number; stopAt?: string; stopKey?: number } } }) {
  const { theme, user } = useLifeOS();
  const { contentMaxWidth } = useLayout();
  const ground = useStrip().shades[0].fill;
  const { data, status, error, save } = useFinance(user.uid);
  const today = toDateKey(useMinute());
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const [tab, setTab] = useState<Tab>("overview");
  const [form, setForm] = useState<Form | null>(null);
  const [tapping, setTapping] = useState<TapStart | null>(null);
  const [planning, setPlanning] = useState<Account | null>(null);
  const [importing, setImporting] = useState(false);
  const [stopping, setStopping] = useState<string | null>(null);
  const visits = useVisits();
  const [pinTask, setPinTask] = useState<PinTask | null>(null);
  const lock = data.settings.lock;
  const { here, open: unlocked, covered, refresh, lockNow } = useFinanceLock(lock);
  const hasAccounts = data.accounts.some((account) => !account.archived);
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollView>(null);
  const [topHeight, setTopHeight] = useState(135);
  const [balanceHeight, setBalanceHeight] = useState(320);
  const balance = status === "ready" && tab === "overview";
  const column = [styles.column, contentMaxWidth ? { maxWidth: contentMaxWidth } : null];
  const lockAt = route?.params?.lockAt;
  useEffect(() => {
    if (!lockAt) return;
    setTab("plan");
    const timer = setTimeout(() => scroller.current?.scrollToEnd(), 350);
    return () => clearTimeout(timer);
  }, [lockAt]);
  const stopAt = route?.params?.stopAt;
  const stopKey = route?.params?.stopKey;
  // From tapping a no-spend alert. Anything already open has to finish closing first.
  useEffect(() => {
    if (!stopAt) return;
    setForm(null);
    setTapping(null);
    setPlanning(null);
    setImporting(false);
    const timer = setTimeout(() => setStopping(stopAt), SHEET_SWAP_MS);
    return () => clearTimeout(timer);
  }, [stopAt, stopKey]);
  const view = useMemo(() => overview(data, today), [data, today]);
  const add = () => setForm(hasAccounts ? transactionForm(data, today) : accountForm(data, today));
  // iOS drops a sheet that opens while another is still closing.
  const swapTo = (next: Form) => {
    setTapping(null);
    setTimeout(() => setForm(next), SHEET_SWAP_MS);
  };
  const page = { data, today, open: setForm, tap: setTapping, plan: setPlanning, save };

  if (status === "ready" && lock && !unlocked) {
    return (
      <View style={{ flex: 1, backgroundColor: ground }}>
        {here ? <StatusBar style="light" /> : null}
        <LockedFinance lock={lock} here={here} onOpen={refresh} onReset={() => save({ "settings/lock": null })} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {here ? <StatusBar style="light" /> : null}
      <GlowSky height={topHeight + (balance ? balanceHeight : 0) + CORNER} />
      <View onLayout={(event) => setTopHeight(event.nativeEvent.layout.height)} style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <View style={column}>
          {status === "ready" ? (
            <View style={styles.topRow}>
              <GlassTabs value={tab} onChange={setTab} options={[{ key: "overview", label: "Overview" }, { key: "transactions", label: "Activity" }, { key: "plan", label: "Plan" }]} />
              {lock ? <GlassButton icon="lock" label="Lock Finance" onPress={lockNow} /> : null}
              <GlassButton icon="plus" label={hasAccounts ? "Add transaction" : "Add an account"} onPress={add} />
            </View>
          ) : null}
          {status === "loading" ? <Text style={[styles.body, { color: GLOW.soft }]}>Opening your finances…</Text> : null}
          {status === "error" ? (
            <Text accessibilityRole="alert" style={[styles.body, { color: GLOW.text }]}>Couldn&apos;t open your finances. Nothing was changed. Check your connection, and it will open by itself.</Text>
          ) : null}
        </View>
      </View>
      {/* The tabs stay. Only this part scrolls, sliding up over the glow. */}
      <View style={styles.window}>
        <ScrollView
          key={tab}
          ref={scroller}
          bounces={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {balance ? (
            <View onLayout={(event) => setBalanceHeight(event.nativeEvent.layout.height)} style={styles.balance}>
              <View style={column}><Balance {...page} view={view} /></View>
            </View>
          ) : null}
          <View style={[styles.sheet, { backgroundColor: theme.bg, paddingBottom: tabBarPad }]}>
            <View style={column}>
              {error ? <Text accessibilityRole="alert" style={[styles.body, { color: theme.danger, fontWeight: "700" }]}>{error}</Text> : null}
              {status === "ready" ? (
                <>
                  {tab === "overview" ? <Overview {...page} view={view} goPlan={() => setTab("plan")} goActivity={() => setTab("transactions")} onImport={() => setImporting(true)} onTyping={() => scroller.current?.scrollTo({ y: balanceHeight })} /> : null}
                  {tab === "transactions" ? <Transactions {...page} onImport={() => (hasAccounts ? setImporting(true) : setForm(accountForm(data, today)))} /> : null}
                  {tab === "plan" ? <Plan {...page} onPin={setPinTask} onStop={setStopping} /> : null}
                </>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
      {covered ? <View style={[StyleSheet.absoluteFill, { backgroundColor: ground }]} /> : null}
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
      {tapping ? <TapSheet data={data} today={today} start={tapping} save={save} onNewDebt={() => swapTo(debtForm(data, today))} onFixBalance={(account) => swapTo(accountForm(data, today, account))} onClose={() => setTapping(null)} /> : null}
      {planning ? <PlanSheet data={data} today={today} account={planning} save={save} onClose={() => setPlanning(null)} /> : null}
      {form ? <FinanceForm form={form} onSave={save} onClose={() => setForm(null)} /> : null}
      {stopping ? <NoSpendSheet place={stopping} data={data} today={today} visits={visits} save={save} onClose={() => setStopping(null)} /> : null}
      {importing ? <StatementImport data={data} onSave={save} onClose={() => setImporting(false)} /> : null}
    </View>
  );
}

function Panel({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  const { theme } = useLifeOS();
  const warm = theme.accent;
  return (
    <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.between, styles.panelHead]}>
        <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{title}</Text>
        {action ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}>
            <Text style={{ color: warm, fontSize: 14, fontWeight: "800" }}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

type RowProps = { title: string; icon?: FinanceIcon; detail?: string; amount?: string; amountNote?: string; good?: boolean; late?: boolean; progress?: number; onPress?: () => void; action?: string; actionLabel?: string; onAction?: () => void };

function Row({ title, icon, detail, amount, amountNote, good, late, progress, onPress, action, actionLabel, onAction }: RowProps) {
  const { theme } = useLifeOS();
  const warm = theme.accent;
  return (
    <View style={[styles.row, { borderTopColor: theme.border }]}>
      <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.6 : 1 }]}>
        {icon ? <IconDot icon={icon} color={good ? theme.success : theme.text} background={theme.bg} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
          {progress === undefined ? null : (
            <View style={[styles.track, { backgroundColor: theme.border }]}>
              <View style={{ height: 6, width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`, backgroundColor: progress > 1 ? theme.danger : warm }} />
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

type OverviewProps = PageProps & { view: ReturnType<typeof overview> };

/** The number, on the glow. */
function Balance({ data, today, open, tap, view }: OverviewProps) {
  const { safe, health } = view;
  const accounts = data.accounts.filter((account) => !account.archived);
  if (health === "setup") {
    return (
      <View style={{ gap: 16, paddingVertical: 14 }}>
        <Text style={styles.invite}>Let&apos;s find out what&apos;s safe to spend.</Text>
        <Text style={[styles.body, { color: GLOW.soft }]}>{HEALTH_TEXT.setup.text} You type in the balance, so there&apos;s no bank login to share.</Text>
        <Pressable accessibilityRole="button" onPress={() => open(accountForm(data, today))} style={styles.start}>
          <Text style={{ color: GLOW.ink, fontSize: 16, fontWeight: "800" }}>Add an account</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <>
      <View style={{ alignItems: "center", gap: 6, paddingTop: 8, paddingBottom: 6 }}>
        <Text style={{ color: GLOW.text, fontSize: 16, fontWeight: "600" }}>{safe.safe < 0 ? "You're short" : "Safe to spend"}</Text>
        <BigMoney cents={Math.abs(safe.safe)} />
        <View style={styles.chip}>
          <Text style={{ color: GLOW.text, fontSize: 14, fontWeight: "700" }}>
            {HEALTH_TEXT[health].label} {safe.hasPayday ? `until ${dayLabel(safe.until)}` : "for 30 days"}
          </Text>
        </View>
      </View>
      <CardStack data={data} accounts={accounts} today={today} onEdit={(account) => open(accountForm(data, today, account))} onPay={(account) => tap({ kind: "paid", toId: account.id })} />
    </>
  );
}

/** Type it like you'd say it. Shows what it understood before you add it. */
function QuickAdd({ data, today, open, save, onTyping }: Omit<PageProps, "tap" | "plan"> & { onTyping: () => void }) {
  const { theme } = useLifeOS();
  const input = useRef<TextInput>(null);
  const reveal = useRef(onTyping);
  reveal.current = onTyping;
  // The keyboard would cover the line that says what was added, so make room for it.
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => input.current?.isFocused() && reveal.current());
    return () => shown.remove();
  }, []);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [short, setShort] = useState<Short | null>(null);
  const [warning, setWarning] = useState<Warning | null>(null);
  const shake = useJiggle();
  const [added, setAdded] = useState<{ tx: Transaction; summary: string } | null>(null);
  const result = parseQuick(data, text, today);
  const ready = result && "tx" in result ? result : null;
  const current = added && data.transactions.find((tx) => tx.id === added.tx.id);
  const submit = () => {
    if (!result) return;
    if ("error" in result) return setNote(result.error);
    const drat = notEnough(data, result.tx, today);
    if (drat) {
      setShort(drat);
      void shake.jiggle();
      return;
    }
    const warn = warning ? null : overBudget(data, result.tx, today);
    if (warn) {
      setWarning(warn);
      void shake.jiggle();
      return;
    }
    setWarning(null);
    save(putRecord("transactions", result.tx));
    setAdded(result);
    setText("");
  };
  const link = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" hitSlop={10} onPress={onPress}>
      <Text style={{ color: theme.accent, fontSize: 14, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 9 }}>
      <Animated.View style={[styles.quickBar, shake.style, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <TextInput
          ref={input}
          accessibilityLabel="Quick add a transaction"
          value={text}
          onChangeText={(next) => { setText(next); setNote(""); setShort(null); setWarning(null); setAdded(null); }}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="done"
          autoCorrect={false}
          placeholder="Quick add: 12.50 coffee"
          placeholderTextColor={theme.muted}
          style={{ flex: 1, minWidth: 0, minHeight: 52, color: theme.text, fontSize: 16 }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Add it" disabled={!text.trim()} onPress={submit} style={({ pressed }) => [styles.quickGo, { backgroundColor: theme.text, opacity: !text.trim() ? 0.35 : pressed ? 0.7 : 1 }]}>
          <Feather name="arrow-up" size={19} color={theme.surface} />
        </Pressable>
      </Animated.View>
      <View style={styles.quickNote}>
        <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, color: note || short || warning ? theme.danger : theme.muted, fontSize: 14, lineHeight: 19 }}>
          {short ? `${short.title}. ${short.detail}` : warning ? oneLine(warning) : note || ready?.summary || (added && current ? `Added. ${added.summary}` : `Or “+500 paycheck”, “${quickExample(data)}”`)}
        </Text>
        {short ? link("Fix balance", () => { setShort(null); open(accountForm(data, today, short.account)); }) : null}
        {warning ? <>{link(LOG_ANYWAY, submit)}{link("Never mind", () => { setWarning(null); setText(""); })}</> : null}
        {added && current ? (
          <>
            {link("Edit", () => open(transactionForm(data, today, current)))}
            {link("Undo", () => { save(dropRecord("transactions", added.tx.id)); setAdded(null); })}
          </>
        ) : null}
      </View>
    </View>
  );
}

/** What your spending says, straight. Tap a line for the entries behind it. */
function RealTalk({ data, today, open, onImport }: Pick<PageProps, "data" | "today" | "open"> & { onImport: () => void }) {
  const { theme } = useLifeOS();
  const [all, setAll] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const { talk, months } = useMemo(() => readTrends(data, today), [data, today]);
  const most = Math.max(1, ...months.map((item) => item.cents));
  const color = { bad: theme.danger, good: theme.success, plain: theme.muted };
  return (
    <Panel title="Real talk" action={talk.length > 3 ? (all ? "Less" : `All ${talk.length}`) : undefined} onAction={() => setAll(!all)}>
      {months.length > 1 ? (
        <View style={styles.months}>
          {months.map((item, index) => {
            const now = index === months.length - 1;
            const name = monthLabel(item.month).slice(0, 3);
            return (
              <View key={item.month} accessible accessibilityLabel={`${name}, ${formatMoney(item.cents)} spent${now ? " so far" : ""}`} style={styles.month}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: now ? theme.text : theme.muted, fontSize: 12, fontWeight: "700" }}>{formatMoney(Math.round(item.cents / 100) * 100, true)}</Text>
                <View style={{ width: "100%", height: Math.max(4, (item.cents / most) * 72), borderRadius: 8, backgroundColor: now ? theme.accent : theme.border }} />
                <Text style={{ color: now ? theme.text : theme.muted, fontSize: 13, fontWeight: now ? "800" : "600" }}>{name}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      {(all ? talk : talk.slice(0, 3)).map((line) => {
        const on = shown === line.id;
        return (
          <View key={line.id} style={{ borderTopWidth: 1, borderTopColor: theme.border }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => setShown(on ? null : line.id)} style={({ pressed }) => [styles.talk, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={[styles.talkDot, { backgroundColor: color[line.tone] }]} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: "700" }}>{line.text}</Text>
                {line.detail ? <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>{line.detail}</Text> : null}
              </View>
              <Feather name={on ? "chevron-up" : "chevron-down"} size={18} color={theme.muted} style={{ marginTop: 2 }} />
            </Pressable>
            {on ? line.txs.slice(0, 8).map((tx) => <Row key={tx.id} {...transactionView(data, tx)} icon={transactionIcon(data, tx)} detail={dayLabel(tx.date)} onPress={() => open(transactionForm(data, today, tx))} />) : null}
            {on && line.txs.length > 8 ? <Note>And {line.txs.length - 8} more in Activity.</Note> : null}
          </View>
        );
      })}
      {talk.length ? null : (
        <View style={{ paddingHorizontal: 18, paddingBottom: 18, gap: 14 }}>
          <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>{quietReason(data, today)}</Text>
          <ActionButton label="Import a statement" icon="upload" quiet onPress={onImport} />
        </View>
      )}
    </Panel>
  );
}

function Overview({ data, today, open, tap, plan, save, view, goPlan, goActivity, onImport, onTyping }: OverviewProps & { onImport: () => void; goPlan: () => void; goActivity: () => void; onTyping: () => void }) {
  const { theme } = useLifeOS();
  const [why, setWhy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const { safe } = view;
  const setup = view.health === "setup";
  const accounts = data.accounts.filter((account) => !account.archived);
  const hidden = data.accounts.filter((account) => account.archived);
  const list = Boolean(data.settings.spendingList);
  const slices = spendingSlices(data, monthOf(today), list ? Infinity : undefined);
  const recent = data.transactions.filter((tx) => tx.date <= today).slice(0, 5);
  const change = (due: BillDue) => {
    const bill = data.bills.find((item) => item.id === due.bill.id);
    if (!bill) return;
    const day = dayLabel(due.date);
    const debt = bill.plan && data.accounts.find((account) => account.id === bill.toAccountId);
    const sure = (title: string, text: string, label: string, patch: FinancePatch) =>
      Alert.alert(title, text, [{ text: "Keep it", style: "cancel" }, { text: label, style: "destructive", onPress: () => save(patch) }]);
    const { remove } = billForm(data, today, bill);
    Alert.alert(bill.name, `${formatMoney(due.bill.cents)}, due ${day}`, [
      ...(debt
        ? [
            { text: "Change the plan", onPress: () => plan(debt) },
            { text: "Stop the plan", style: "destructive" as const, onPress: () => sure("Stop this plan?", "What you owe stays. It just won't be planned.", "Stop it", stopPlan(bill)) },
          ]
        : [
            { text: "Edit", onPress: () => open(billForm(data, today, bill)) },
            ...(bill.repeat === "once" ? [] : [{ text: `Skip just ${day}`, onPress: () => save(markBillRecorded(bill, due.date)) }]),
            { text: bill.repeat === "once" ? "Delete" : "Delete the whole bill", style: "destructive" as const, onPress: () => remove && sure(`Delete ${bill.name}?`, "Payments you already made stay in your activity.", "Delete", remove.patch) },
          ]),
      { text: "Never mind", style: "cancel" as const },
    ]);
  };
  const unplanned = accounts.filter((account) => owedOn(data, account, today) && !planFor(data, account.id));
  const steps = [
    { done: safe.hasPayday, label: "Say when payday is", go: () => open(paydayForm(today)) },
    { done: Boolean(data.settings.pay), label: "Work out your next paycheck", go: () => open(payForm(today, data.settings)) },
    { done: data.bills.some((bill) => !bill.plan), label: "Add your rent or a bill", go: () => open(billForm(data, today)) },
    { done: data.categories.length > 0, label: "Pick your spending categories", go: () => { save(starterCategories()); goPlan(); } },
    { done: !unplanned.length, label: unplanned.length === 1 ? `Plan how to pay off ${unplanned[0].name}` : "Plan how to pay off what you owe", go: () => (unplanned.length === 1 ? plan(unplanned[0]) : goPlan()) },
  ].filter((step) => !step.done);
  const facts = [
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
  const quick = (label: string, icon: "arrow-up-right" | "corner-up-left" | "arrow-down-left", kind: TapStart["kind"]) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      onPress={() => tap({ kind })}
      style={({ pressed }) => [styles.quick, { flex: 1, gap: 6, paddingHorizontal: 6, backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
    >
      <Feather name={icon} size={17} color={theme.text} />
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, color: theme.text, fontSize: 14, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );

  return (
    <>
      {setup ? null : (
        <>
          <QuickAdd data={data} today={today} open={open} save={save} onTyping={onTyping} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            {quick("Spent", "arrow-up-right", "spent")}
            {quick("Paid back", "corner-up-left", "paid")}
            {quick("Got paid", "arrow-down-left", "got")}
          </View>
          <View style={[styles.panel, styles.whyPanel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: why }} onPress={() => setWhy(!why)} style={[styles.between, { minHeight: 56 }]}>
              <Text style={{ flex: 1, color: theme.text, fontSize: 15, fontWeight: "700" }}>{why ? "How this is worked out" : `${formatMoney(safe.committed)} is already spoken for`}</Text>
              <Feather name={why ? "chevron-up" : "chevron-down"} size={18} color={theme.muted} />
            </Pressable>
            {why ? (
              <View style={{ paddingBottom: 16 }}>
                {safe.accounts.map((item) => line(item.label, formatMoney(item.cents)))}
                {safe.lines.map((item) => line(item.label, `-${formatMoney(item.cents)}`, item.items.map((part) => `${part.label} ${formatMoney(part.cents)}`).join(", ")))}
                {line(safe.safe < 0 ? "Short by" : "Safe to spend", formatMoney(Math.abs(safe.safe)), undefined, true)}
                <Text style={[styles.body, { color: theme.muted, marginTop: 8 }]}>{HEALTH_TEXT[view.health].text} Pay that hasn&apos;t arrived isn&apos;t counted. Neither are your savings.</Text>
              </View>
            ) : null}
          </View>
        </>
      )}

      {steps.length ? <Panel title={setup ? "Then these" : "Make it more accurate"}>{steps.map((step) => <Row key={step.label} title={step.label} onPress={step.go} />)}</Panel> : null}

      {!setup && data.settings.pay && data.settings.payday ? <PaycheckPanel data={data} today={today} open={open} /> : null}

      {data.bills.length ? (
        <Panel title="Coming up" action="Add bill" onAction={() => open(billForm(data, today))}>
          {view.upcoming.length ? (
            view.upcoming.map((due) => (
              <Row
                key={`${due.bill.id}${due.date}`}
                icon={due.bill.toAccountId ? "move" : categoryIcon(due.bill.name)}
                title={due.bill.name}
                detail={`${due.overdue ? "Was due" : due.date === today ? "Due today," : "Due"} ${dayLabel(due.date)}`}
                late={due.overdue}
                amount={formatMoney(due.bill.cents)}
                onPress={() => change(due)}
                action="Paid"
                actionLabel={`Mark ${due.bill.name} paid`}
                onAction={() => open(payBillForm(data, today, due.bill, due.date))}
              />
            ))
          ) : (
            <Note>Nothing due in the next 30 days.</Note>
          )}
          {view.upcoming.length ? <Note>Tap a bill to change it, skip it or delete it.</Note> : null}
        </Panel>
      ) : null}

      {setup ? null : <RealTalk data={data} today={today} open={open} onImport={onImport} />}

      {setup ? null : (
        <SpendingPanel
          slices={slices.length ? slices : waitingSlices(data, list ? Infinity : undefined)}
          list={list}
          onList={(next) => save({ "settings/spendingList": next || null })}
          total={slices.reduce((sum, slice) => sum + slice.cents, 0)}
          month={monthLabel(monthOf(today)).split(" ")[0]}
          onCategories={data.categories.length ? undefined : () => save(starterCategories())}
        />
      )}

      {recent.length ? (
        <Panel title="Recent activity" action="View all" onAction={goActivity}>
          {recent.map((tx) => {
            const row = transactionView(data, tx);
            return <Row key={tx.id} {...row} icon={transactionIcon(data, tx)} detail={`${tx.date === today ? "Today" : dayLabel(tx.date)}${tx.status === "pending" ? " · Pending" : ""}`} onPress={() => open(transactionForm(data, today, tx))} />;
          })}
        </Panel>
      ) : null}

      {accounts.length ? (
        <>
          <View style={styles.facts}>
            {facts.map(([label, cents]) => (
              <View key={label} style={styles.fact}>
                <Text style={{ color: theme.muted, fontSize: 13 }}>{label}</Text>
                <Text style={[styles.factValue, { color: theme.text }]}>{formatMoney(cents)}</Text>
              </View>
            ))}
          </View>
          <Panel title="Accounts" action="Add account" onAction={() => open(accountForm(data, today))}>
            {accounts.map(accountRow)}
            {showHidden ? hidden.map(accountRow) : null}
            {hidden.length ? <Row title={showHidden ? "Hide removed accounts" : `${hidden.length} removed`} onPress={() => setShowHidden(!showHidden)} /> : null}
          </Panel>
        </>
      ) : null}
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
                  icon={transactionIcon(data, tx)}
                  detail={tx.status === "pending" ? "Pending" : row.detail}
                  onPress={() => open(transactionForm(data, today, tx))}
                  action={tx.status === "pending" ? "Cleared" : undefined}
                  actionLabel={`${row.title} went through`}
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
/** About what the next check will be. Opens the shifts behind it. */
function PaycheckPanel({ data, today, open }: Pick<PageProps, "data" | "today" | "open">) {
  const { workspace } = useLifeOS();
  const [showing, setShowing] = useState(false);
  const { pay, payday } = data.settings;
  if (!pay || !payday) {
    return (
      <Panel title="Next paycheck" action="Set up" onAction={() => open(payForm(today, data.settings))}>
        <Note>Say what you make an hour. It counts the shifts on your calendar and does the rest.</Note>
      </Panel>
    );
  }
  const [next] = payPeriods(payday, pay, today);
  const check = paycheck(pay, next, payShifts(workspace.calendar, next, pay));
  // iOS drops a sheet that opens while another is still closing.
  const swap = (form: Form) => {
    setShowing(false);
    setTimeout(() => open(form), SHEET_SWAP_MS);
  };
  return (
    <Panel title="Next paycheck">
      <Row title={check.minutes ? `About ${formatMoney(check.net)}` : "Add your hours"} detail={`${dayLabel(next.payday)} · ${hoursText(check.minutes)}`} onPress={() => setShowing(true)} />
      {showing ? <PaycheckSheet pay={pay} payday={payday} today={today} onPay={() => swap(payForm(today, data.settings))} onStub={() => swap(stubForm(pay))} onClose={() => setShowing(false)} /> : null}
    </Panel>
  );
}

function LockPanel({ data, onPin }: { data: FinanceData; onPin: (task: PinTask) => void }) {
  const { theme } = useLifeOS();
  const warm = theme.accent;
  const hash = data.settings.lock?.hash;
  const [name, setName] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    void biometricName().then(setName);
    void biometricFor().then((saved) => setOn(Boolean(hash) && saved === hash));
  }, [hash]);
  const toggle = async (next: boolean) => {
    if (!hash) return onPin("set");
    if (next && !(await biometricCheck())) return;
    await setBiometricFor(next ? hash : null);
    setOn(next);
  };
  return (
    <Panel title="PIN lock" action={hash ? "Change" : "Set a PIN"} onAction={() => onPin(hash ? "change" : "set")}>
      <Note>{hash ? "On, here and on the website. Finance locks when you're away from it for a minute." : "Keep out anyone who picks up your phone or laptop. One PIN works on both."}</Note>
      {name ? (
        <View style={[styles.row, styles.toggle, { borderTopColor: theme.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: theme.text }]}>Open with {name}</Text>
            {hash ? null : <Text style={{ color: theme.muted, fontSize: 13, marginTop: 2 }}>Set a PIN first. It&apos;s your backup.</Text>}
          </View>
          <Switch accessibilityLabel={`Open with ${name}`} value={on} onValueChange={(next) => void toggle(next)} trackColor={{ true: warm }} />
        </View>
      ) : null}
      {biometricsNeedBuild() ? <Note>Face ID needs the newest version of the app from TestFlight.</Note> : null}
      {hash ? <Row title="Turn off the PIN" onPress={() => onPin("remove")} /> : null}
    </Panel>
  );
}

/** The phone buzzes when you walk in. It can't block a card, so it says so. */
function NoSpendPanel({ today, onStop }: { today: string; onStop: (place: string) => void }) {
  const places = usePlaces();
  const visits = useVisits();
  const [adding, setAdding] = useState(false);
  const marked = places?.filter((place) => place.noSpend) ?? [];
  return (
    <Panel title="No-spend places" action="Add" onAction={() => setAdding(true)}>
      {marked.map((place) => (
        <Row key={place.name} title={place.name} detail={scoreLine(visits, place.name, today) || place.address} onPress={() => onStop(place.name)} action="Remove" actionLabel={`Stop no-spend at ${place.name}`} onAction={() => void setNoSpend(place.name, false)} />
      ))}
      <Note>{marked.length ? "Your phone buzzes when you walk in. There already? Tap the place. It stays quiet when your calendar has a shift there." : "Pick a store that eats your money. Your phone buzzes when you walk in, before you're in line."}</Note>
      {adding ? <PlaceSheet noSpend onPick={({ name }) => void setNoSpend(name, true)} onClose={() => setAdding(false)} /> : null}
    </Panel>
  );
}

function Plan({ data, today, open, plan, save, onPin, onStop }: PageProps & { onPin: (task: PinTask) => void; onStop: (place: string) => void }) {
  const month = monthOf(today);
  const categories = data.categories.filter((category) => !category.archived);
  const bills = data.bills.filter((bill) => !bill.archived && !bill.plan);
  const debts = data.accounts.filter((account) => !account.archived && (owedOn(data, account, today) || planFor(data, account.id)));
  const loose = spentIn(data, month, null);
  const payday = nextPayday(data, today);
  return (
    <>
      <Panel title="Payday" action={payday ? "Change" : "Set"} onAction={() => open(paydayForm(today, data.settings.payday))}>
        <Note>{payday && data.settings.payday ? `Next one is ${dayLabel(payday)}. ${REPEAT_LABELS[data.settings.payday.repeat]}.` : "Not set. Safe to spend plans for the next 30 days until it is."}</Note>
      </Panel>
      <PaycheckPanel data={data} today={today} open={open} />
      <Panel title="Paying it off" action="Add" onAction={() => open(debtForm(data, today))}>
        {debts.map((account) => {
          const bill = planFor(data, account.id);
          if (!bill) return <Row key={account.id} title={account.name} detail="No plan yet" amount={formatMoney(owedOn(data, account, today))} amountNote="owed" onPress={() => plan(account)} action="Plan it" actionLabel={`Plan how to pay off ${account.name}`} onAction={() => plan(account)} />;
          const going = planProgress(data, bill, today);
          return (
            <Row
              key={account.id}
              title={account.name}
              progress={going.share}
              detail={planLine(going, dayLabelYear)}
              late={going.late > 0}
              amount={formatMoney(going.owed)}
              amountNote="left"
              onPress={going.done ? undefined : () => plan(account)}
              action={going.done ? "Clear" : undefined}
              actionLabel={`Clear the ${account.name} plan`}
              onAction={() => save(stopPlan(bill))}
            />
          );
        })}
        {debts.length ? null : <Note>Owe somebody? Add it, pick a number, and see the day it&apos;s gone.</Note>}
      </Panel>
      <Panel title={`${monthLabel(month)} budget`} action="Add" onAction={() => open(categoryForm())}>
        {categories.length ? (
          categories.map((category) => {
            const spent = spentIn(data, month, category.id);
            const left = category.budget - spent;
            return (
              <Row
                key={category.id}
                icon={categoryIcon(category.name)}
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
      {Platform.OS === "ios" ? <NoSpendPanel today={today} onStop={onStop} /> : null}
      <LockPanel data={data} onPin={onPin} />
    </>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  body: { fontSize: 15, lineHeight: 21 },
  note: { paddingHorizontal: 18, paddingBottom: 18 },
  heading: { fontSize: 17, fontWeight: "800" },
  panel: { borderWidth: 1, borderRadius: 24, overflow: "hidden" },
  panelHead: { paddingHorizontal: 18, paddingVertical: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, paddingRight: 18 },
  toggle: { justifyContent: "space-between", minHeight: 62, paddingLeft: 18 },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 62, paddingLeft: 18, paddingVertical: 11 },
  rowTitle: { fontSize: 15, fontWeight: "700" },
  detail: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  amount: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  pill: { minHeight: 38, paddingHorizontal: 13, borderRadius: 11, borderWidth: 1, justifyContent: "center" },
  track: { height: 6, borderRadius: 3, overflow: "hidden", marginTop: 8, marginBottom: 4, maxWidth: 220 },
  column: { width: "100%", alignSelf: "center", gap: 18 },
  top: { paddingHorizontal: 20, paddingBottom: 18 },
  window: { flex: 1, overflow: "hidden", borderTopLeftRadius: CORNER, borderTopRightRadius: CORNER },
  balance: { paddingHorizontal: 20, paddingBottom: 22 },
  sheet: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, borderTopLeftRadius: CORNER, borderTopRightRadius: CORNER },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  invite: { color: GLOW.cream, fontSize: 34, lineHeight: 39, fontWeight: "600", letterSpacing: -1 },
  start: { alignSelf: "flex-start", minHeight: 50, paddingHorizontal: 22, borderRadius: 25, justifyContent: "center", backgroundColor: GLOW.cream },
  chip: { minHeight: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: "center", backgroundColor: GLOW.glass },
  quick: { minHeight: 54, borderRadius: 27, borderWidth: 1, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9 },
  quickBar: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 28, paddingLeft: 20, paddingRight: 7 },
  quickGo: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  quickNote: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 4, paddingHorizontal: 20 },
  months: { flexDirection: "row", alignItems: "flex-end", gap: 10, paddingHorizontal: 18, paddingBottom: 18 },
  month: { flex: 1, maxWidth: 72, alignItems: "center", gap: 6 },
  talk: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 56, paddingHorizontal: 18, paddingVertical: 14 },
  talkDot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  whyPanel: { paddingHorizontal: 18 },
  mathRow: { alignItems: "flex-start", paddingVertical: 10 },
  facts: { flexDirection: "row", flexWrap: "wrap", rowGap: 16 },
  fact: { width: "50%" },
  factValue: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4, marginTop: 3, fontVariant: ["tabular-nums"] },
});
