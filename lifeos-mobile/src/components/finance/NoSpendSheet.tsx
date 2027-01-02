import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { Animated, ImageBackground, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMoney, notEnough, parseMoney, putRecord, readTap, safeToSpend, type FinanceData, type FinancePatch } from "../../lib/finance";
import { useLifeOS } from "../../lib/LifeOSContext";
import { scoreLine, withVisit, type Visit } from "../../lib/noSpend";
import { addVisit } from "../../lib/places";
import { GLOW_ART } from "../../lib/sceneArt";
import { useJiggle } from "../../lib/useJiggle";
import { useStrip } from "../../lib/useStrip";
import { GLOW, GlassButton } from "./FinanceLook";
import { styles as look } from "./TapSheet";

type Step = "ask" | "need" | "only" | "done";

/** You're at a place you said you wouldn't spend at. Leave, or say the one thing you came for. */
export function NoSpendSheet({ place, data, today, visits, save, onClose }: { place: string; data: FinanceData; today: string; visits: Visit[]; save: (patch: FinancePatch) => void; onClose: () => void }) {
  const { workspace } = useLifeOS();
  const { id, shades } = useStrip();
  const insets = useSafeAreaInsets();
  const shake = useJiggle();
  const [step, setStep] = useState<Step>("ask");
  const [item, setItem] = useState("");
  const [price, setPrice] = useState("");
  const [drat, setDrat] = useState("");
  const [end, setEnd] = useState({ title: "", detail: "" });
  const money = safeToSpend(data, today);
  const known = money.accounts.length > 0;
  const cents = parseMoney(price) ?? 0;
  const named = item.trim();

  const leave = () => {
    const visit = { place, day: today, walked: true };
    void addVisit(visit);
    setEnd({ title: "That's a win", detail: scoreLine(withVisit(visits, visit), place, today) });
    setStep("done");
  };
  const check = () => {
    if (known && cents > money.safe) {
      setDrat(money.safe > 0 ? `You've got ${formatMoney(money.safe)} safe to spend. That's ${formatMoney(cents - money.safe)} too much.` : "You've got nothing safe to spend right now.");
      void shake.jiggle();
      return;
    }
    setStep("only");
  };
  const bought = () => {
    const tx = readTap(data, { kind: "spent", amount: (cents / 100).toFixed(2), day: today }, today).make?.();
    const entry = tx && { ...tx, description: named };
    const short = entry && notEnough(data, entry, today);
    if (short) {
      setDrat(short.detail);
      setStep("need");
      void shake.jiggle();
      return;
    }
    if (entry) save(putRecord("transactions", entry));
    void addVisit({ place, day: today, walked: false });
    setEnd({ title: "Just that. Now go.", detail: entry ? `${named}, ${formatMoney(cents)}. It's in Activity.` : named });
    setStep("done");
  };
  const button = (label: string, onPress: () => void, quiet?: boolean, disabled?: boolean) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [look.go, (quiet || disabled) && look.glass, { opacity: pressed ? 0.75 : 1 }]}>
      <Text style={[look.goText, (quiet || disabled) && { color: GLOW.text }]}>{label}</Text>
    </Pressable>
  );
  const type = (change: (text: string) => void) => (text: string) => {
    setDrat("");
    change(text);
  };

  return (
    <Modal visible animationType={workspace.settings.reduceMotion ? "fade" : "slide"} onRequestClose={onClose}>
      <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={{ flex: 1, backgroundColor: shades[0].fill }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <View style={[look.page, { paddingTop: insets.top + 10, paddingBottom: Math.max(insets.bottom, 16) + 4 }]}>
            <View style={{ alignItems: "flex-end" }}><GlassButton icon="x" label="Close" onPress={onClose} /></View>
            <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={styles.middle}>
              {step === "ask" ? (
                <>
                  <Text style={look.after}>You&apos;re at {place}</Text>
                  <Text accessibilityRole="header" style={styles.title}>You said no spending here.</Text>
                  {known ? (
                    <View style={styles.box}>
                      <Text style={styles.big}>{formatMoney(Math.max(0, money.safe))}</Text>
                      <Text style={look.after}>{money.safe < 0 ? `safe to spend. You're ${formatMoney(-money.safe)} short.` : "safe to spend"}</Text>
                      {money.committed ? <Text style={look.after}>{formatMoney(money.committed)} is already spoken for</Text> : null}
                    </View>
                  ) : null}
                  {scoreLine(visits, place, today) ? <Text style={look.after}>{scoreLine(visits, place, today)}</Text> : null}
                </>
              ) : step === "need" ? (
                <Animated.View style={[{ gap: 12, width: "100%" }, shake.style]}>
                  <Text accessibilityRole="header" style={styles.title}>One thing. What is it?</Text>
                  <TextInput accessibilityLabel="What you need" value={item} onChangeText={type(setItem)} maxLength={60} autoFocus placeholder="Socks" placeholderTextColor={GLOW.soft} style={styles.input} />
                  <TextInput accessibilityLabel="Price" value={price} onChangeText={type(setPrice)} keyboardType="decimal-pad" placeholder="How much? $" placeholderTextColor={GLOW.soft} style={styles.input} />
                  {drat ? (
                    <View accessibilityRole="alert" style={{ gap: 2 }}>
                      <Text style={[look.drat, { textAlign: "center" }]}>Drat, not enough</Text>
                      <Text style={look.after}>{drat}</Text>
                    </View>
                  ) : null}
                </Animated.View>
              ) : step === "only" ? (
                <>
                  <Text accessibilityRole="header" style={styles.title}>{named}. Nothing else.</Text>
                  <Text style={styles.big}>{formatMoney(cents)}</Text>
                  {known ? <Text style={look.after}>Leaves you {formatMoney(money.safe - cents)} safe to spend</Text> : null}
                </>
              ) : (
                <View accessibilityLiveRegion="polite" style={{ alignItems: "center", gap: 10 }}>
                  <View style={look.check}><Feather name="check" size={44} color={GLOW.ink} /></View>
                  <Text accessibilityRole="header" style={look.doneTitle}>{end.title}</Text>
                  {end.detail ? <Text style={look.after}>{end.detail}</Text> : null}
                </View>
              )}
            </ScrollView>
            {step === "ask" ? <>{button("I'm good, leaving", leave)}{button("I need something", () => setStep("need"), true)}</> : null}
            {step === "need" ? <>{button("Can I?", check, false, !named || cents <= 0)}{button("Never mind, leaving", leave, true)}</> : null}
            {step === "only" ? <>{button("Bought it, log it", bought)}{button("Put it back, leaving", leave, true)}</> : null}
            {step === "done" ? button("Done", onClose) : null}
          </View>
        </KeyboardAvoidingView>
      </ImageBackground>
    </Modal>
  );
}

const styles = StyleSheet.create({
  middle: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 16 },
  title: { color: GLOW.cream, fontSize: 34, lineHeight: 40, fontWeight: "800", letterSpacing: -0.9, textAlign: "center" },
  box: { width: "100%", alignItems: "center", gap: 4, borderRadius: 28, paddingVertical: 22, paddingHorizontal: 18, backgroundColor: GLOW.glass },
  big: { color: GLOW.cream, fontSize: 48, lineHeight: 56, fontWeight: "700", letterSpacing: -1.5, fontVariant: ["tabular-nums"] },
  input: { minHeight: 58, borderRadius: 29, paddingHorizontal: 22, fontSize: 19, fontWeight: "700", color: GLOW.text, backgroundColor: GLOW.glass },
});
