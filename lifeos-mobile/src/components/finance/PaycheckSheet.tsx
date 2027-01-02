import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { ImageBackground, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { EXTRA_HOURS, formatMoney, hoursText, paycheck, paycheckText, payPeriods, payShifts, shiftText, taxText, WEEK_HOURS, weekOfHours, type FinanceData, type Pay } from "../../lib/finance";
import { useLifeOS } from "../../lib/LifeOSContext";
import { GLOW_ART } from "../../lib/sceneArt";
import { useStrip } from "../../lib/useStrip";
import { GLOW, GlassButton, GlassTabs } from "./FinanceLook";

const day = (key: string, weekday = true) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { ...(weekday ? { weekday: "short" } : {}), month: "short", day: "numeric" });

/** What the next check should be, from the shifts on your calendar. Tap one to leave it out, or add hours to see what they'd do. */
export function PaycheckSheet({ pay, payday, today, onPay, onStub, onClose }: { pay: Pay; payday: NonNullable<FinanceData["settings"]["payday"]>; today: string; onPay: () => void; onStub: () => void; onClose: () => void }) {
  const { workspace } = useLifeOS();
  const { id, shades } = useStrip();
  const insets = useSafeAreaInsets();
  const periods = payPeriods(payday, pay, today);
  const [which, setWhich] = useState(periods[0].payday);
  const [out, setOut] = useState<string[]>([]);
  const [extra, setExtra] = useState(0);
  const [hours, setHours] = useState("32");
  const whatIf = which === "if";
  const guess = weekOfHours(pay, hours || "0");
  const period = periods.find((item) => item.payday === which) ?? periods[0];
  const shifts = payShifts(workspace.calendar, period, pay);
  const check = whatIf && guess ? guess.week : paycheck(pay, period, shifts.filter((shift) => !out.includes(shift.id)), extra);
  const step = (icon: "minus" | "plus", label: string, by: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={extra + by < 0} onPress={() => setExtra(extra + by)} style={({ pressed }) => [styles.step, { opacity: extra + by < 0 ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Feather name={icon} size={20} color={GLOW.cream} />
    </Pressable>
  );
  return (
    <Modal visible animationType={workspace.settings.reduceMotion ? "fade" : "slide"} onRequestClose={onClose}>
      <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={{ flex: 1, backgroundColor: shades[0].fill }}>
        <View style={[styles.head, { paddingTop: insets.top + 10 }]}>
          <GlassTabs value={whatIf ? "if" : period.payday} onChange={(next) => { setWhich(next); setExtra(0); }} options={[...periods.map((item) => ({ key: item.payday, label: day(item.payday, false) })), { key: "if", label: "What if" }]} />
          <GlassButton icon="x" label="Close" onPress={onClose} />
        </View>
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.page, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
          <View accessibilityLiveRegion="polite" style={styles.top}>
            <Text style={styles.soft}>{whatIf ? "You'd take home about" : "You should take home about"}</Text>
            <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={styles.big}>{formatMoney(check.net)}</Text>
            <Text style={styles.soft}>{paycheckText(pay, check)}</Text>
          </View>
          {whatIf && guess ? (
            <View style={styles.card}>
              <Text style={styles.title}>If I worked this much a week</Text>
              <View style={styles.hours}>
                <TextInput accessibilityLabel="Hours a week" value={hours} onChangeText={(next) => weekOfHours(pay, next || "0") && setHours(next)} keyboardType="decimal-pad" selectTextOnFocus maxLength={5} placeholder="0" placeholderTextColor={GLOW.soft} style={styles.input} />
                <Text style={styles.text}>hours</Text>
              </View>
              <View style={styles.adds}>
                {WEEK_HOURS.map((item) => {
                  const on = Number(hours) === item;
                  return (
                    <Pressable key={item} accessibilityRole="button" accessibilityLabel={`${item} hours a week`} accessibilityState={{ selected: on }} onPress={() => { Keyboard.dismiss(); setHours(String(item)); }} style={({ pressed }) => [styles.step, { flex: 1, opacity: pressed ? 0.6 : 1 }, on && { backgroundColor: GLOW.cream }]}>
                      <Text style={[styles.text, on && { color: GLOW.ink }]}>{item}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={[styles.small, { marginTop: 8 }]}>That&apos;s for one week. Every week like that is about {formatMoney(guess.month)} a month. Count paid hours, so leave out lunch.</Text>
            </View>
          ) : null}
          {whatIf ? null : <View style={styles.card}>
            <Text style={styles.title}>{day(period.from, false)} to {day(period.to, false)}</Text>
            {shifts.map((shift) => {
              const off = out.includes(shift.id);
              return (
                <Pressable key={shift.id} accessibilityRole="checkbox" accessibilityState={{ checked: !off }} accessibilityLabel={`${day(shift.day)}, ${shiftText(shift)}`} onPress={() => setOut(off ? out.filter((item) => item !== shift.id) : [...out, shift.id])} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : off ? 0.55 : 1 }]}>
                  <Feather name={off ? "circle" : "check-circle"} size={20} color={GLOW.cream} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.text}>{day(shift.day)}</Text>
                    <Text style={styles.small}>{shiftText(shift)}{shift.lunch ? ` · ${shift.lunch} min lunch` : ""}</Text>
                  </View>
                  <Text style={[styles.text, off && { textDecorationLine: "line-through" }]}>{hoursText(shift.minutes)}</Text>
                </Pressable>
              );
            })}
            <Text style={styles.small}>{shifts.length ? "Not working one? Tap it to leave it out." : "No shifts on your calendar for these days. Add your hours here."}</Text>
            <View style={[styles.row, styles.extra]}>
              <Text style={[styles.text, { flex: 1 }]}>{extra ? `${hoursText(extra)}${shifts.length ? " extra" : ""}` : shifts.length ? "Extra hours" : "Your hours"}</Text>
              {step("minus", "Half an hour less", -30)}
              {step("plus", "Half an hour more", 30)}
            </View>
            <View style={styles.adds}>
              {EXTRA_HOURS.map((hours) => (
                <Pressable key={hours} accessibilityRole="button" accessibilityLabel={`${hours} hours more`} onPress={() => setExtra(extra + hours * 60)} style={({ pressed }) => [styles.step, { flex: 1, opacity: pressed ? 0.6 : 1 }]}>
                  <Text style={styles.text}>+{hours} hr</Text>
                </Pressable>
              ))}
            </View>
          </View>}
          <Pressable accessibilityRole="button" onPress={onStub} style={({ pressed }) => [styles.card, styles.link, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.text}>{pay.keep ? "Update from a pay stub" : "Use my last pay stub"}</Text>
              <Text style={styles.small}>{taxText(pay)}</Text>
            </View>
            <Feather name="chevron-right" size={19} color={GLOW.soft} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onPay} style={({ pressed }) => [styles.card, styles.link, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.text}>Change my pay</Text>
              <Text style={styles.small}>Hourly pay, lunches, and the days it covers</Text>
            </View>
            <Feather name="chevron-right" size={19} color={GLOW.soft} />
          </Pressable>
          <Text style={[styles.small, { textAlign: "center" }]}>{whatIf ? "Just for looking. Nothing here gets saved." : "This is an estimate. It isn't in safe to spend until it lands."}</Text>
        </ScrollView>
      </ImageBackground>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 20, paddingBottom: 10 },
  page: { flexGrow: 1, paddingHorizontal: 20, gap: 12, width: "100%", maxWidth: 560, alignSelf: "center" },
  top: { alignItems: "center", gap: 4, paddingVertical: 18 },
  big: { color: GLOW.cream, fontSize: 60, lineHeight: 70, fontWeight: "700", letterSpacing: -2, fontVariant: ["tabular-nums"] },
  soft: { color: GLOW.text, fontSize: 15, lineHeight: 21, textAlign: "center" },
  card: { borderRadius: 26, paddingHorizontal: 18, paddingVertical: 14, backgroundColor: GLOW.glass },
  title: { color: GLOW.cream, fontSize: 16, fontWeight: "800", marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  extra: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: GLOW.soft, marginTop: 12, paddingTop: 12 },
  link: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { color: GLOW.cream, fontSize: 16, lineHeight: 22, fontWeight: "700" },
  small: { color: GLOW.text, fontSize: 13, lineHeight: 18 },
  hours: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 4 },
  input: { minWidth: 96, minHeight: 60, borderRadius: 20, paddingHorizontal: 16, color: GLOW.cream, fontSize: 32, fontWeight: "700", textAlign: "center", backgroundColor: GLOW.glass },
  adds: { flexDirection: "row", gap: 8, marginTop: 8, marginBottom: 4 },
  step: { minWidth: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: GLOW.glass },
});
