import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Animated, ImageBackground, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dropRecord, formatMoney, LOG_ANYWAY, notEnough, overBudget, pressKey, putRecord, readTap, TAP_KINDS, tapDays, typedMoney, type Account, type FinanceData, type FinancePatch, type Short, type Tap, type Warning } from "../../lib/finance";
import { useLifeOS } from "../../lib/LifeOSContext";
import { GLOW_ART } from "../../lib/sceneArt";
import { useStrip } from "../../lib/useStrip";
import { useJiggle } from "../../lib/useJiggle";
import { FEATHER, GLOW, GlassButton, GlassTabs } from "./FinanceLook";

export type TapStart = Pick<Tap, "kind" | "toId">;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];
const INK = GLOW.ink;

/** Log money by tapping. Number, who, done. */
export function TapSheet({ data, today, start, save, onNewDebt, onFixBalance, onClose }: { data: FinanceData; today: string; start: TapStart; save: (patch: FinancePatch) => void; onNewDebt: () => void; onFixBalance: (account: Account) => void; onClose: () => void }) {
  const { workspace } = useLifeOS();
  const { id, shades } = useStrip();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // The button at the bottom has to fit on the smallest phones too.
  const room = height - insets.top - insets.bottom;
  const keyHeight = room < 620 ? 40 : room < 720 ? 50 : 56;
  const [tap, setTap] = useState<Tap>({ amount: "", day: today, ...start });
  const [done, setDone] = useState<{ id: string; title: string; after: string } | null>(null);
  const [short, setShort] = useState<Short | null>(null);
  const [warning, setWarning] = useState<Warning | null>(null);
  const shake = useJiggle();
  const change = (next: (now: Tap) => Tap) => {
    setShort(null);
    setWarning(null);
    setTap(next);
  };
  const set = (more: Partial<Tap>) => change((now) => ({ ...now, ...more }));
  const view = readTap(data, tap, today);
  const days = tapDays(today);

  const finish = () => {
    const tx = view.make?.();
    if (!tx) return;
    const drat = notEnough(data, tx, today);
    if (drat) {
      setShort(drat);
      void shake.jiggle();
      return;
    }
    const warn = warning ? null : overBudget(data, tx, today);
    if (warn) {
      setWarning(warn);
      void shake.jiggle();
      return;
    }
    setWarning(null);
    save(putRecord("transactions", tx));
    setDone({ id: tx.id, title: view.button, after: view.after });
  };
  const nextSource = () => {
    const at = view.sources.findIndex((account) => account.id === view.from?.id);
    set({ accountId: view.sources[(at + 1) % view.sources.length].id });
  };
  const nextDay = () => set({ day: days[(days.findIndex((item) => item.day === tap.day) + 1) % days.length].day });
  const small = (label: string, hint: string, onPress: () => void, fixed?: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={fixed ? undefined : hint} disabled={fixed} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.small, { flexShrink: fixed === undefined ? 0 : 1, opacity: pressed ? 0.6 : 1 }]}>
      <Text numberOfLines={1} style={styles.smallText}>{label}</Text>
      {fixed ? null : <Feather name="repeat" size={13} color={GLOW.soft} />}
    </Pressable>
  );

  return (
    <Modal visible animationType={workspace.settings.reduceMotion ? "fade" : "slide"} onRequestClose={onClose}>
      <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={{ flex: 1, backgroundColor: shades[0].fill }}>
        <View style={[styles.page, { paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
          {done ? (
            <>
              <View accessibilityLiveRegion="polite" style={styles.done}>
                <View style={styles.check}><Feather name="check" size={44} color={INK} /></View>
                <Text accessibilityRole="header" style={styles.doneTitle}>{done.title}</Text>
                {done.after ? <Text style={styles.after}>{done.after}</Text> : null}
              </View>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Pressable accessibilityRole="button" onPress={() => { save(dropRecord("transactions", done.id)); setDone(null); }} style={({ pressed }) => [styles.go, styles.glass, { flex: 1, opacity: pressed ? 0.7 : 1 }]}>
                  <Text style={[styles.goText, { color: GLOW.text }]}>Undo</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => { setTap({ amount: "", day: today, kind: tap.kind }); setDone(null); }} style={({ pressed }) => [styles.go, styles.glass, { flex: 1, opacity: pressed ? 0.7 : 1 }]}>
                  <Text style={[styles.goText, { color: GLOW.text }]}>Add another</Text>
                </Pressable>
              </View>
              <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.go, { opacity: pressed ? 0.8 : 1 }]}><Text style={styles.goText}>Done</Text></Pressable>
            </>
          ) : (
            <>
              <View style={styles.head}>
                <GlassTabs value={tap.kind} onChange={(kind) => set({ kind, toId: undefined })} options={TAP_KINDS.map(({ kind, label }) => ({ key: kind, label }))} />
                <GlassButton icon="x" label="Close" onPress={onClose} />
              </View>

              <Animated.View style={[styles.middle, shake.style]}>
                <Text accessibilityLabel={`Amount, ${typedMoney(tap.amount)}`} numberOfLines={1} adjustsFontSizeToFit style={[styles.amount, room < 620 && (short || warning ? { fontSize: 26, lineHeight: 30 } : { fontSize: 50, lineHeight: 56 }), { color: tap.amount ? GLOW.cream : GLOW.soft }]}>{typedMoney(tap.amount)}</Text>
                {short ? (
                  <View accessibilityRole="alert" style={{ alignItems: "center", gap: 2 }}>
                    <Text style={[styles.drat, room < 620 && { fontSize: 18, lineHeight: 22 }]}>{short.title}</Text>
                    <Text style={[styles.after, room < 620 && { fontSize: 14, lineHeight: 18 }]}>{short.detail}</Text>
                    <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onFixBalance(short.account)} style={({ pressed }) => ({ paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
                      <Text style={[styles.smallText, { textDecorationLine: "underline" }]}>Balance off? Fix it</Text>
                    </Pressable>
                  </View>
                ) : warning ? (
                  <View accessibilityRole="alert" style={{ alignItems: "center", gap: 2 }}>
                    <Text style={[styles.drat, { textAlign: "center" }, room < 620 && { fontSize: 18, lineHeight: 22 }]}>{warning.title}</Text>
                    <Text style={[styles.after, room < 620 && { fontSize: 14, lineHeight: 18 }]}>{warning.detail}</Text>
                    <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose} style={({ pressed }) => ({ paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
                      <Text style={[styles.smallText, { textDecorationLine: "underline" }]}>Never mind</Text>
                    </Pressable>
                  </View>
                ) : view.owes && !tap.amount ? (
                  <Pressable accessibilityRole="button" onPress={() => set({ amount: (view.owes / 100).toFixed(2).replace(/\.00$/, "") })} style={({ pressed }) => [styles.all, { opacity: pressed ? 0.6 : 1 }]}>
                    <Text style={styles.smallText}>Pay all {formatMoney(view.owes, true)}</Text>
                  </Pressable>
                ) : <Text style={[styles.after, { minHeight: 40 }]}>{view.after}</Text>}
              </Animated.View>

              {tap.kind === "got" ? null : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripIn}>
                  {view.choices.map((choice) => {
                    const on = choice.id === (tap.kind === "spent" ? view.category?.id : view.to?.id);
                    return (
                      <Pressable
                        key={choice.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        onPress={() => set(tap.kind === "spent" ? { categoryId: on ? undefined : choice.id } : { toId: choice.id })}
                        style={[styles.choice, on && { backgroundColor: GLOW.cream }]}
                      >
                        {choice.icon ? <Feather name={FEATHER[choice.icon]} size={17} color={on ? INK : GLOW.text} /> : null}
                        <View>
                          <Text numberOfLines={1} style={[styles.choiceText, { color: on ? INK : GLOW.text }]}>{choice.label}</Text>
                          {choice.note ? <Text style={{ color: on ? INK : GLOW.soft, fontSize: 12, fontWeight: "600" }}>{choice.note}</Text> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                  {tap.kind === "paid" ? (
                    <Pressable accessibilityRole="button" onPress={onNewDebt} style={styles.choice}>
                      <Feather name="plus" size={17} color={GLOW.text} />
                      <Text style={[styles.choiceText, { color: GLOW.text }]}>{view.choices.length ? "Someone else" : "Who do you owe?"}</Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
              )}

              <View style={styles.smalls}>
                {view.from ? small(`${tap.kind === "got" ? "Into" : "From"} ${view.from.name}`, "Switches to your next account", nextSource, view.sources.length < 2) : null}
                {small(days.find((item) => item.day === tap.day)?.label ?? "Today", "Switches between today and yesterday", nextDay)}
              </View>

              <KeyPad height={keyHeight} onKey={(key) => change((now) => ({ ...now, amount: pressKey(now.amount, key) }))} onClear={() => set({ amount: "" })} />

              <Pressable accessibilityRole="button" accessibilityState={{ disabled: !view.make }} disabled={!view.make} onPress={finish} style={({ pressed }) => [styles.go, !view.make && styles.glass, { opacity: pressed ? 0.8 : 1 }]}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.goText, !view.make && { color: GLOW.text }]}>{warning ? LOG_ANYWAY : view.button}</Text>
              </Pressable>
            </>
          )}
        </View>
      </ImageBackground>
    </Modal>
  );
}

export function KeyPad({ height, onKey, onClear }: { height: number; onKey: (key: string) => void; onClear: () => void }) {
  return (
    <View style={styles.pad}>
      {KEYS.map((key) => (
        <Pressable key={key} accessibilityRole="button" accessibilityLabel={key === "back" ? "Delete" : key === "." ? "Point" : key} onPress={() => onKey(key)} onLongPress={key === "back" ? onClear : undefined} style={({ pressed }) => [styles.key, { height }, pressed && { backgroundColor: GLOW.glass }]}>
          {key === "back" ? <Feather name="delete" size={25} color={GLOW.text} /> : <Text style={styles.keyText}>{key}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, width: "100%", maxWidth: 460, alignSelf: "center", paddingHorizontal: 20, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  middle: { flex: 1, minHeight: 96, justifyContent: "center", alignItems: "center" },
  amount: { fontSize: 72, lineHeight: 82, fontWeight: "700", letterSpacing: -2.5, fontVariant: ["tabular-nums"] },
  after: { color: GLOW.soft, fontSize: 16, lineHeight: 22, fontWeight: "600", textAlign: "center" },
  drat: { color: GLOW.cream, fontSize: 22, lineHeight: 28, fontWeight: "800" },
  all: { minHeight: 40, justifyContent: "center", paddingHorizontal: 18, borderRadius: 20, backgroundColor: GLOW.glass },
  strip: { flexGrow: 0, flexShrink: 0, marginHorizontal: -20 },
  stripIn: { flexGrow: 1, justifyContent: "center", gap: 8, paddingHorizontal: 20 },
  choice: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 50, maxWidth: 220, paddingHorizontal: 16, borderRadius: 25, backgroundColor: GLOW.glass },
  choiceText: { fontSize: 15, fontWeight: "700" },
  smalls: { flexDirection: "row", justifyContent: "center", gap: 8 },
  small: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 36, paddingHorizontal: 10 },
  smallText: { flexShrink: 1, color: GLOW.text, fontSize: 14, fontWeight: "700" },
  pad: { flexDirection: "row", flexWrap: "wrap" },
  key: { width: "33.33%", borderRadius: 28, alignItems: "center", justifyContent: "center" },
  keyText: { color: GLOW.text, fontSize: 28, fontWeight: "600" },
  go: { minHeight: 56, borderRadius: 28, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", backgroundColor: GLOW.cream },
  glass: { backgroundColor: GLOW.glass },
  goText: { color: INK, fontSize: 18, fontWeight: "800" },
  done: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  check: { width: 92, height: 92, borderRadius: 46, marginBottom: 12, alignItems: "center", justifyContent: "center", backgroundColor: GLOW.cream },
  doneTitle: { color: GLOW.cream, fontSize: 32, lineHeight: 38, fontWeight: "800", letterSpacing: -0.8, textAlign: "center" },
});
