import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { ImageBackground, Modal, Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { firstDays, isRate, monthName, monthsOut, parseMoney, planFor, planWords, PLAN_MONTHS, PLAN_REPEATS, pressKey, readPlan, savePlan, startPlan, stopPlan, typedMoney, type Account, type FinanceData, type FinancePatch, type PlanDraft } from "../../lib/finance";
import { useLifeOS } from "../../lib/LifeOSContext";
import { GLOW_ART } from "../../lib/sceneArt";
import { useStrip } from "../../lib/useStrip";
import { GLOW, GlassButton, GlassTabs } from "./FinanceLook";
import { KeyPad, styles } from "./TapSheet";

/** How you'll pay something off. Pick a number or a month, and it shows you the other one. */
export function PlanSheet({ data, today, account, save, onClose }: { data: FinanceData; today: string; account: Account; save: (patch: FinancePatch) => void; onClose: () => void }) {
  const { workspace } = useLifeOS();
  const { id, shades } = useStrip();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const room = height - insets.top - insets.bottom;
  const keyHeight = room < 620 ? 40 : room < 720 ? 50 : 56;
  const [draft, setDraft] = useState<PlanDraft>(() => startPlan(data, account, today));
  const [typed, setTyped] = useState(draft.amount ? String(draft.amount / 100) : "");
  const [rate, setRate] = useState(draft.rate ? String(draft.rate) : "");
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<{ title: string; text: string } | null>(null);
  const set = (more: Partial<PlanDraft>) => setDraft((now) => ({ ...now, ...more }));
  const old = planFor(data, account.id);
  const read = readPlan(data, account, draft, today);
  const words = planWords(account, draft, read);

  const type = (next: string) => {
    if (!asking) {
      setTyped(next);
      set({ amount: Math.max(0, parseMoney(next) ?? 0) });
    } else if (isRate(next)) {
      setRate(next);
      set({ rate: Number(next) || 0 });
    }
  };
  const nextRepeat = () => {
    const { repeat } = PLAN_REPEATS[(PLAN_REPEATS.findIndex((item) => item.repeat === draft.repeat) + 1) % PLAN_REPEATS.length];
    set({ repeat });
  };
  const firsts = firstDays(data, draft.repeat, today);
  const nextFirst = () => set({ first: firsts[(firsts.indexOf(draft.first) + 1) % firsts.length] });
  const step = (count: number) => {
    const month = monthsOut(`${draft.month}-01`, count);
    if (month >= today.slice(0, 7)) set({ month });
  };
  const small = (label: string, hint: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.small, { opacity: pressed ? 0.6 : 1 }]}>
      <Text numberOfLines={1} style={styles.smallText}>{label}</Text>
      <Feather name="repeat" size={13} color={GLOW.soft} />
    </Pressable>
  );
  const go = (label: string, onPress: () => void, off = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} style={({ pressed }) => [styles.go, off && styles.glass, { opacity: pressed ? 0.8 : 1 }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.goText, off && { color: GLOW.text }]}>{label}</Text>
    </Pressable>
  );
  const big = [styles.amount, room < 620 && { fontSize: 46, lineHeight: 52 }];

  return (
    <Modal visible animationType={workspace.settings.reduceMotion ? "fade" : "slide"} onRequestClose={onClose}>
      <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={{ flex: 1, backgroundColor: shades[0].fill }}>
        <View style={[styles.page, { paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
          {done ? (
            <>
              <View accessibilityLiveRegion="polite" style={styles.done}>
                <View style={styles.check}><Feather name="check" size={44} color={GLOW.ink} /></View>
                <Text accessibilityRole="header" style={styles.doneTitle}>{done.title}</Text>
                <Text style={styles.after}>{done.text}</Text>
              </View>
              {go("Done", onClose)}
            </>
          ) : (
            <>
              <View style={styles.head}>
                <GlassTabs value={draft.by} onChange={(by) => { setAsking(false); set({ by }); }} options={[{ key: "amount", label: "By amount" }, { key: "date", label: "By month" }]} />
                <GlassButton icon="x" label="Close" onPress={onClose} />
              </View>
              <Text accessibilityRole="header" numberOfLines={1} style={[styles.smallText, { flexShrink: 0, textAlign: "center", fontSize: 16 }]}>{asking ? "Interest, per year" : `Paying off ${account.name}`}</Text>

              <View style={styles.middle}>
                {asking ? (
                  <Text accessibilityLabel={`${rate || 0} percent a year`} style={[...big, { color: rate ? GLOW.cream : GLOW.soft }]}>{rate || "0"}%</Text>
                ) : draft.by === "amount" ? (
                  <Text accessibilityLabel={`Amount, ${typedMoney(typed)}`} numberOfLines={1} adjustsFontSizeToFit style={[...big, { color: typed ? GLOW.cream : GLOW.soft }]}>{typedMoney(typed)}</Text>
                ) : (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" }}>
                    <GlassButton icon="chevron-left" label="A month sooner" onPress={() => step(-1)} />
                    <Text accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit style={[styles.doneTitle, { flex: 1 }]}>{monthName(draft.month)}</Text>
                    <GlassButton icon="chevron-right" label="A month later" onPress={() => step(1)} />
                  </View>
                )}
                {asking ? <Text style={styles.after}>It&apos;s on your statement as APR. Zero if it&apos;s a friend.</Text> : (
                  <View accessibilityLiveRegion="polite" style={{ gap: 2, marginTop: draft.by === "date" ? 14 : 0 }}>
                    <Text style={[styles.drat, { textAlign: "center" }, room < 620 && { fontSize: 18, lineHeight: 22 }]}>{words.main}</Text>
                    <Text style={[styles.after, room < 620 ? { fontSize: 14, lineHeight: 18, minHeight: 36 } : { minHeight: 44 }]}>{words.more}</Text>
                  </View>
                )}
              </View>

              {asking ? null : (
                <View style={[styles.smalls, { flexWrap: "wrap", columnGap: 4, rowGap: 0 }]}>
                  {small(PLAN_REPEATS.find((item) => item.repeat === draft.repeat)!.label, "Switches how often you pay", nextRepeat)}
                  {small(`From ${new Date(`${draft.first}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, "Switches the first payment day", nextFirst)}
                  <Pressable accessibilityRole="button" accessibilityHint="Type the interest rate" onPress={() => setAsking(true)} hitSlop={4} style={({ pressed }) => [styles.small, { opacity: pressed ? 0.6 : 1 }]}>
                    <Text style={styles.smallText}>{draft.rate ? `${draft.rate}% interest` : "No interest"}</Text>
                    <Feather name="edit-2" size={13} color={GLOW.soft} />
                  </Pressable>
                </View>
              )}

              {asking || draft.by === "amount" ? (
                <KeyPad height={keyHeight} onKey={(key) => type(pressKey(asking ? rate : typed, key))} onClear={() => type("")} />
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, paddingVertical: 12 }}>
                  {PLAN_MONTHS.map(({ months, label }) => {
                    const month = monthsOut(today, months);
                    const on = month === draft.month;
                    return (
                      <Pressable key={months} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => set({ month })} style={[styles.choice, { flexGrow: 1, flexBasis: "45%", maxWidth: undefined, minHeight: 56, borderRadius: 28, justifyContent: "center" }, on && { backgroundColor: GLOW.cream }]}>
                        <Text style={[styles.choiceText, { color: on ? GLOW.ink : GLOW.text }]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {old && !asking ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => { save(stopPlan(old)); onClose(); }} style={({ pressed }) => ({ alignSelf: "center", paddingVertical: 4, opacity: pressed ? 0.6 : 1 })}>
                  <Text style={[styles.smallText, { textDecorationLine: "underline" }]}>Stop this plan</Text>
                </Pressable>
              ) : null}
              {asking
                ? go("Use this", () => setAsking(false))
                : go(old ? "Save the plan" : "Start the plan", () => {
                    save(savePlan(data, account, draft, today, new Date().toISOString()));
                    setDone({ title: words.doneTitle, text: words.doneText });
                  }, !read.result)}
            </>
          )}
        </View>
      </ImageBackground>
    </Modal>
  );
}
