import Feather from "@expo/vector-icons/Feather";
import { useIsFocused } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { careerGreen, dayLabel, ListSheet, Pill, SeedRow, SeedSheet } from "../components/career/CareerSheet";
import { FieldScene, sceneHeight } from "../components/career/FieldScene";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { useLifeOS } from "../lib/LifeOSContext";
import { deleteApplication } from "../lib/career/careerHelpers";
import { GROUP_LABELS, headline, parseApplied, plant, readField, stageLabel, type Change, type Group, type Seed } from "../lib/careerField";
import { toDateKey } from "../lib/helpers";
import { useMinute } from "../lib/house";
import { useLayout } from "../lib/layout";
import { useCareer } from "../lib/useCareer";

const DOT: Partial<Record<Group, string>> = { growing: "#2F9E72", won: "#E8A33A", fresh: "#E3B143", quiet: "#7FA39C" };
const CORNER = 32;
/** iOS drops a sheet that opens while another is still closing. */
const SHEET_SWAP_MS = 450;
type Open = { list: Group | "nudge" } | { id: string; remind?: boolean };

export function CareerPageScreen() {
  const { theme, dark, user, workspace } = useLifeOS();
  const { width, contentMaxWidth } = useLayout();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const today = toDateKey(useMinute());
  const { hub, error, change } = useCareer(user.uid, workspace.career);
  const field = useMemo(() => readField(hub, today, workspace.settings.weekStartsMonday), [hub, today, workspace.settings.weekStartsMonday]);
  const plants = useMemo(() => [...field.growing, ...field.seeds.filter((seed) => seed.group === "won")], [field]);
  const sown = useMemo(() => field.seeds.filter((seed) => seed.group !== "saved"), [field]);
  const [open, setOpen] = useState<Open | null>(null);
  const scroller = useRef<ScrollView>(null);
  const { title, line } = headline(field);
  const windowTop = insets.top + 8;
  const sceneSpace = sceneHeight(insets.top) - CORNER - windowTop;
  const save = async (apply: Change) => Boolean(await change(apply));

  const picked = open && "id" in open ? field.seeds.find((seed) => seed.id === open.id) : undefined;
  const list = open && "list" in open ? (open.list === "nudge" ? field.nudge : field.seeds.filter((seed) => seed.group === open.list)) : null;
  const pick = (seed: Seed, remind?: boolean) => setOpen({ id: seed.id, remind });
  const weekTotal = field.week.reduce((sum, day) => sum + day.count, 0);

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      {focused ? <StatusBar style={dark ? "light" : "dark"} /> : null}
      <FieldScene seeds={sown} plants={plants} title={title} line={line} width={width} top={insets.top} dark={dark} />
      {/* The field stays. The page slides up over it. */}
      <View style={[styles.window, { marginTop: windowTop }]}>
        <ScrollView ref={scroller} bounces={false} overScrollMode="never" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ height: sceneSpace }} />
          <View style={[styles.sheet, { backgroundColor: theme.bg, paddingBottom: tabBarPad }]}>
            <View style={[styles.column, contentMaxWidth ? { maxWidth: contentMaxWidth } : null]}>
              <QuickLog seeds={field.seeds} today={today} change={change} onTyping={() => scroller.current?.scrollTo({ y: sceneSpace })} />
              {error && !picked ? <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 15, fontWeight: "700" }}>{error}</Text> : null}

              {field.growing.slice(0, 5).map((seed) => (
                <Card key={seed.id}>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{seed.title}</Text>
                  <Text style={[styles.body, { color: theme.muted }]}>{[seed.company, stageLabel(seed.stageId)].filter(Boolean).join(" · ")}</Text>
                  {seed.next || seed.due ? (
                    <Text style={[styles.body, { color: seed.due && seed.due < today ? theme.danger : theme.text, fontWeight: "700", marginTop: 8 }]}>
                      {[seed.next ?? "Follow up", seed.due && (seed.due === today ? "today" : seed.due < today ? `was ${dayLabel(seed.due)}` : dayLabel(seed.due))].filter(Boolean).join(" · ")}
                    </Text>
                  ) : null}
                  <View style={styles.actions}>
                    <Pill label="What happened?" onPress={() => pick(seed)} />
                    <Pill quiet label={seed.due ? "Move reminder" : "Remind me"} onPress={() => pick(seed, true)} />
                  </View>
                </Card>
              ))}

              {field.due.length ? (
                <Card>
                  <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text }]}>Due today</Text>
                  {field.due.slice(0, 5).map((seed, index) => (
                    <SeedRow key={seed.id} seed={seed} first={!index} late={seed.due! < today} line={[seed.next ?? "Follow up", seed.company, seed.due! < today && `was ${dayLabel(seed.due!)}`].filter(Boolean).join(" · ")} onPress={() => pick(seed)} />
                  ))}
                </Card>
              ) : null}

              {field.nudge.length ? (
                <Card>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>{field.nudge.length} {field.nudge.length === 1 ? "is" : "are"} past a week old</Text>
                  <Text style={[styles.body, { color: theme.muted }]}>No reply yet. A short follow up is worth a try.</Text>
                  <View style={styles.actions}><Pill label="See them" onPress={() => setOpen({ list: "nudge" })} /></View>
                </Card>
              ) : null}

              {field.planted ? (
                <Card>
                  <Text style={[styles.cardTitle, { color: theme.text }]}>This week: {weekTotal} planted</Text>
                  <View style={styles.week}>
                    {field.week.map((day) => (
                      <View key={day.day} accessible accessibilityLabel={`${dayLabel(day.day)}, ${day.count} planted`} style={styles.day}>
                        {day.count > 6 ? <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>{day.count}</Text> : null}
                        {Array.from({ length: Math.min(6, day.count) }, (_, index) => <View key={index} style={[styles.weekDot, { backgroundColor: DOT.fresh }]} />)}
                        {day.count ? null : <View style={[styles.weekDot, { backgroundColor: theme.border, opacity: day.day > today ? 0.4 : 1 }]} />}
                        <Text style={{ color: day.day === today ? theme.text : theme.muted, fontSize: 13, fontWeight: day.day === today ? "800" : "600", marginTop: 5 }}>{day.letter}</Text>
                      </View>
                    ))}
                  </View>
                </Card>
              ) : null}

              {field.seeds.length ? (
                <Card>
                  <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text, marginBottom: 6 }]}>The whole field</Text>
                  {field.counts.filter(({ group, count }) => count || group === "growing" || group === "fresh").map(({ group, count }, index) => (
                    <Pressable key={group} accessibilityRole="button" disabled={!count} onPress={() => setOpen({ list: group })} style={({ pressed }) => [styles.row, { borderTopWidth: index ? 1 : 0, borderTopColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
                      <View style={[styles.key, { backgroundColor: DOT[group] ?? theme.border }]} />
                      <Text style={{ flex: 1, color: theme.text, fontSize: 16, fontWeight: "600" }}>{GROUP_LABELS[group]}</Text>
                      <Text style={{ color: theme.text, fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{count}</Text>
                      <Feather name="chevron-right" size={17} color={count ? theme.muted : "transparent"} />
                    </Pressable>
                  ))}
                </Card>
              ) : null}
            </View>
          </View>
        </ScrollView>
      </View>
      {list && open && "list" in open ? <ListSheet title={open.list === "nudge" ? "Worth a nudge" : GROUP_LABELS[open.list]} note={open.list === "archived" ? "A month with no news lands here by itself. Tap one to bring it back." : undefined} seeds={list} onPick={(seed) => { setOpen(null); setTimeout(() => pick(seed), SHEET_SWAP_MS); }} onClose={() => setOpen(null)} /> : null}
      {picked && open && "id" in open ? <SeedSheet seed={picked} today={today} remindFirst={open.remind} error={error} onChange={save} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  const { theme } = useLifeOS();
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>{children}</View>;
}

/** Type it like you'd say it. Shows what it understood before it goes in the ground. */
function QuickLog({ seeds, today, change, onTyping }: { seeds: Seed[]; today: string; change: ReturnType<typeof useCareer>["change"]; onTyping: () => void }) {
  const { theme, dark } = useLifeOS();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<{ id: string; line: string } | null>(null);
  const input = useRef<TextInput>(null);
  const reveal = useRef(onTyping);
  reveal.current = onTyping;
  // Keep the line under the box above the keyboard.
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => input.current?.isFocused() && reveal.current());
    return () => shown.remove();
  }, []);

  const result = parseApplied(text, today);
  const ready = result && "title" in result ? result : null;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const before = ready && seeds.find((seed) => same(seed.company, ready.company) && same(seed.title, ready.title));
  const line = ready ? [ready.company, ready.title, ready.day === today ? "Today" : dayLabel(ready.day)].join(" · ") : "";

  const submit = async () => {
    if (!result || busy) return;
    if ("error" in result) return setNote(result.error);
    setBusy(true);
    const hub = await change(plant(result));
    setBusy(false);
    if (!hub) return;
    setAdded({ id: hub.applications[0].id, line });
    setText("");
  };
  const undo = async () => {
    if (added && (await change((hub) => deleteApplication(hub, added.id)))) setAdded(null);
  };

  return (
    <View style={{ gap: 9 }}>
      <View style={[styles.log, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <TextInput
          ref={input}
          accessibilityLabel="Log a job you applied to"
          value={text}
          onChangeText={(next) => { setText(next); setNote(""); setAdded(null); }}
          onSubmitEditing={() => void submit()}
          submitBehavior="submit"
          returnKeyType="done"
          autoCorrect={false}
          placeholder="Applied at Fidelity, help desk"
          placeholderTextColor={theme.muted}
          style={{ flex: 1, minWidth: 0, minHeight: 52, color: theme.text, fontSize: 16 }}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Plant it" disabled={!text.trim() || busy} onPress={() => void submit()} style={({ pressed }) => [styles.go, { backgroundColor: careerGreen(dark), opacity: !text.trim() || busy ? 0.35 : pressed ? 0.7 : 1 }]}>
          <Feather name="arrow-up" size={19} color={dark ? "#08251F" : "#FFFFFF"} />
        </Pressable>
      </View>
      {note || ready || added || busy ? (
        <View style={styles.note}>
          <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, color: note ? theme.danger : theme.muted, fontSize: 14, lineHeight: 20 }}>
            {note || (busy ? "Planting…" : added ? `Planted. ${added.line}` : `${line}${before ? `. You sent this one before${before.day ? `, ${dayLabel(before.day)}` : ""}.` : ""}`)}
          </Text>
          {added && !busy ? <Pressable accessibilityRole="button" hitSlop={12} onPress={() => void undo()}><Text style={{ color: careerGreen(dark), fontSize: 14, fontWeight: "800" }}>Undo</Text></Pressable> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  window: { flex: 1, overflow: "hidden", borderTopLeftRadius: CORNER, borderTopRightRadius: CORNER },
  sheet: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 20, borderTopLeftRadius: CORNER, borderTopRightRadius: CORNER },
  column: { width: "100%", alignSelf: "center", gap: 14 },
  card: { borderWidth: 1, borderRadius: 26, padding: 18 },
  cardTitle: { fontSize: 17, fontWeight: "800", letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 21, marginTop: 3 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginTop: 14 },
  week: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 16 },
  day: { minWidth: 26, alignItems: "center", gap: 4 },
  weekDot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 13, minHeight: 48 },
  key: { width: 12, height: 12, borderRadius: 6 },
  log: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 28, paddingLeft: 20, paddingRight: 6 },
  go: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  note: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 14, rowGap: 4, paddingHorizontal: 20 },
});
