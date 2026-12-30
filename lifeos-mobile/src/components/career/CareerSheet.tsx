import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FinanceSheet as Sheet } from "../finance/FinanceSheet";
import { useLifeOS } from "../../lib/LifeOSContext";
import { bringBack, followedUp, news, NEWS, remind, stageLabel, type Change, type Group, type Seed } from "../../lib/careerField";
import { addDays } from "../../../../lib/finance/days";

export const dayLabel = (day: string) => {
  const date = new Date(`${day}T12:00:00`);
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};
export const careerGreen = (dark: boolean) => (dark ? "#7FD1B4" : "#0F5C51");

export function Pill({ label, onPress, quiet, disabled }: { label: string; onPress: () => void; quiet?: boolean; disabled?: boolean }) {
  const { theme, dark } = useLifeOS();
  const green = careerGreen(dark);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { backgroundColor: quiet ? theme.bg : green, borderColor: quiet ? theme.border : green, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}
    >
      <Text style={{ color: quiet ? green : dark ? "#08251F" : "#FFFFFF", fontSize: 15, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

export function SeedRow({ seed, line, late, first, onPress }: { seed: Seed; line?: string; late?: boolean; first?: boolean; onPress: () => void }) {
  const { theme } = useLifeOS();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, { borderTopColor: theme.border, borderTopWidth: first ? 0 : 1, opacity: pressed ? 0.6 : 1 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ color: theme.text, fontSize: 16, fontWeight: "700" }}>{seed.title}</Text>
        <Text style={{ color: late ? theme.danger : theme.muted, fontSize: 14 }}>{line ?? [seed.company, seed.day && dayLabel(seed.day)].filter(Boolean).join(" · ")}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={theme.muted} />
    </Pressable>
  );
}

const PAGE = 40;
const ENDED: Partial<Record<Group, string>> = { quiet: "No reply", no: "They said no", withdrawn: "You passed" };

export function ListSheet({ title, seeds, note, onPick, onClose }: { title: string; seeds: Seed[]; note?: string; onPick: (seed: Seed) => void; onClose: () => void }) {
  const { theme } = useLifeOS();
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(PAGE);
  const words = query.trim().toLowerCase();
  const found = words ? seeds.filter((seed) => `${seed.title} ${seed.company}`.toLowerCase().includes(words)) : seeds;
  return (
    <Sheet title={title} onClose={onClose}>
      {note ? <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 21, marginTop: -12 }}>{note}</Text> : null}
      {seeds.length > 8 ? (
        <TextInput
          accessibilityLabel="Find a job or company"
          value={query}
          onChangeText={(next) => { setQuery(next); setMost(PAGE); }}
          autoCorrect={false}
          placeholder="Find a job or company"
          placeholderTextColor={theme.muted}
          style={[styles.find, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
        />
      ) : null}
      <View>
        {found.slice(0, most).map((seed, index) => <SeedRow key={seed.id} seed={seed} first={!index} line={seed.was && [seed.company, seed.day && dayLabel(seed.day), ENDED[seed.was]].filter(Boolean).join(" · ")} onPress={() => onPick(seed)} />)}
        {found.length ? null : <Text style={{ color: theme.muted, fontSize: 15 }}>{words ? "Nothing matches that." : "Nothing here right now."}</Text>}
      </View>
      {found.length > most ? <Pill quiet label={`Show ${Math.min(PAGE, found.length - most)} more`} onPress={() => setMost(most + PAGE)} /> : null}
    </Sheet>
  );
}

/** One application: say what happened, or ask to be reminded. */
export function SeedSheet({ seed, today, remindFirst, error, onChange, onClose }: { seed: Seed; today: string; remindFirst?: boolean; error?: string; onChange: (change: Change) => Promise<boolean>; onClose: () => void }) {
  const { theme } = useLifeOS();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async (change: Change) => {
    setBusy(true);
    if (await onChange(change)) return onClose();
    setBusy(false);
    setFailed(true);
  };
  const label = (text: string) => <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 16, fontWeight: "800" }}>{text}</Text>;
  const archived = seed.group === "archived";
  const over = ["no", "won", "withdrawn"].includes(seed.was ?? seed.group);
  const url = seed.url && /^https?:\/\//i.test(seed.url) ? seed.url : null;
  const what = (
    <View key="what" style={{ gap: 11 }}>
      {label(archived ? "Did they get back to you?" : "What happened?")}
      <View style={styles.wrap}>
        {NEWS.filter((item) => item.stageId !== seed.stageId && !(archived && item.stageId === "applied")).map((item) => <Pill key={item.stageId} quiet disabled={busy} label={item.label} onPress={() => void run(news(seed.id, item.stageId))} />)}
      </View>
    </View>
  );
  const when = over ? null : (
    <View key="when" style={{ gap: 11 }}>
      {label(seed.due ? `Reminder: ${dayLabel(seed.due)}` : "Remind me")}
      <View style={styles.wrap}>
        {([["Tomorrow", 1], ["In 3 days", 3], ["In a week", 7]] as const).map(([name, days]) => <Pill key={name} quiet disabled={busy} label={name} onPress={() => void run(remind(seed.id, addDays(today, days)))} />)}
        {seed.due ? <Pill quiet disabled={busy} label="Clear it" onPress={() => void run(remind(seed.id, null))} /> : null}
      </View>
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>It shows up here on that day. Your phone buzzes at 9 that morning if notifications are on.</Text>
    </View>
  );
  return (
    <Sheet title={seed.title} error={failed || busy ? error : undefined} onClose={onClose}>
      <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 21, marginTop: -12 }}>{[seed.company, stageLabel(seed.stageId), seed.day && `sent ${dayLabel(seed.day)}`].filter(Boolean).join(" · ")}</Text>
      {archived ? <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 21 }}>In the archive. A call or interview brings it right back.</Text> : null}
      {over && !archived ? null : (
        <View style={styles.wrap}>
          {archived ? <Pill disabled={busy} label="Bring it back" onPress={() => void run(bringBack(seed.id, today))} /> : null}
          {over ? null : <Pill quiet={archived} disabled={busy} label="I followed up" onPress={() => void run(followedUp(seed.id))} />}
          {url ? <Pill quiet label="Open the job post" onPress={() => void Linking.openURL(url).catch(() => {})} /> : null}
        </View>
      )}
      {remindFirst ? [when, what] : [what, when]}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pill: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, alignSelf: "flex-start" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 11 },
  find: { minHeight: 48, borderWidth: 1, borderRadius: 24, paddingHorizontal: 18, fontSize: 16 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
});
