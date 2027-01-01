import { useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { addDays } from "../../../../lib/finance/days";
import { useLifeOS } from "../../lib/LifeOSContext";
import { putAnswer, QUESTIONS, weekOf } from "../../lib/sabr";
import { useSabr } from "../../lib/useSabr";
import { Line, Nook, Soft } from "./SabrParts";

const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const label = (week: string) => `${short(week)} to ${short(addDays(week, 6))}`;

/** Saves by itself a moment after you stop typing, and when you leave. */
function Answer({ ask, start, onSave }: { ask: string; start: string; onSave: (text: string) => void }) {
  const { theme } = useLifeOS();
  const [text, setText] = useState(start);
  const live = useRef({ text, saved: start, onSave });
  live.current = { ...live.current, text, onSave };
  const flush = () => {
    if (live.current.text.trim() === live.current.saved.trim()) return;
    live.current.saved = live.current.text;
    live.current.onSave(live.current.text);
  };
  useEffect(() => {
    const timer = setTimeout(flush, 900);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => flush, []);
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: "700" }}>{ask}</Text>
      <TextInput accessibilityLabel={ask} value={text} onChangeText={setText} multiline placeholder="A word is enough" placeholderTextColor={theme.muted} style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }]} />
    </View>
  );
}

export function WeeklyTea({ today }: { today: string }) {
  const { workspace } = useLifeOS();
  const { data, save } = useSabr();
  const now = weekOf(today, workspace.settings.weekStartsMonday);
  const [week, setWeek] = useState(now);
  // Counts up so the boxes start over when a week is cleared.
  const [round, setRound] = useState(0);
  const answers = data.weeks[week] ?? {};
  const past = Object.keys(data.weeks).filter((key) => key !== week && key !== now && Object.keys(data.weeks[key]).length).sort().reverse();
  const clear = () =>
    Alert.alert("Clear this week?", "Your answers for it will be gone.", [
      { text: "Keep them", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: () => { save({ [`weeks/${week}`]: null }); setRound((count) => count + 1); } },
    ]);
  return (
    <>
      <Nook title={week === now ? "This week" : label(week)} action={Object.keys(answers).length ? "Clear" : undefined} onAction={clear}>
        <Soft>{week === now ? "No right answers. It saves as you write." : "You can still change these."}</Soft>
        {QUESTIONS.map(({ key, ask }) => <Answer key={`${week}${key}${round}`} ask={ask} start={answers[key] ?? ""} onSave={(text) => save(putAnswer(week, key, text))} />)}
      </Nook>
      {week === now ? null : <Nook title="Back to now"><Line text="This week" onPress={() => setWeek(now)} /></Nook>}
      {past.length ? (
        <Nook title="Past cups">
          {past.map((key) => <Line key={key} text={label(key)} detail={Object.values(data.weeks[key])[0]} onPress={() => setWeek(key)} />)}
        </Nook>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 76, borderWidth: 1, borderRadius: 20, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 13, fontSize: 16, lineHeight: 22, textAlignVertical: "top" },
});
