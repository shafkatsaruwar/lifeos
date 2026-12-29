import Feather from "@expo/vector-icons/Feather";
import { useState, type ReactNode } from "react";
import { ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  KIND_LABELS,
  packBubbles,
  shownBalance,
  splitMoney,
  type Account,
  type FinanceData,
  type FinanceIcon,
  type Slice,
} from "../../lib/finance";
import { useLayout } from "../../lib/layout";

/** Finance has its own evening glow. It looks the same in light and dark mode. */
export const GLOW = { top: "#17132F", text: "#FFFFFF", soft: "rgba(255,255,255,0.8)", cream: "#FFE7CC", creamSoft: "rgba(255,231,204,0.62)", glass: "rgba(255,255,255,0.15)" };
export const warmAccent = (dark: boolean) => (dark ? "#F2A27A" : "#AD4720");
const GLOW_ART = require("../../../assets/finance-glow.jpg");

const FEATHER: Record<FinanceIcon, keyof typeof Feather.glyphMap> = {
  cart: "shopping-cart", coffee: "coffee", ride: "map-pin", phone: "smartphone", health: "heart", fun: "smile", home: "home",
  family: "gift", school: "book-open", clothes: "shopping-bag", income: "arrow-down-left", move: "repeat", other: "tag",
};

export function IconDot({ icon, color, background }: { icon: FinanceIcon; color: string; background: string }) {
  return (
    <View style={[styles.dot, { backgroundColor: background }]}>
      <Feather name={FEATHER[icon]} size={17} color={color} />
    </View>
  );
}

export function GlowHeader({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { contentMaxWidth } = useLayout();
  return (
    <ImageBackground source={GLOW_ART} resizeMode="cover" style={[styles.header, { paddingTop: insets.top + 10 }]}>
      <View style={[{ width: "100%", alignSelf: "center", gap: 18 }, contentMaxWidth ? { maxWidth: contentMaxWidth } : null]}>{children}</View>
    </ImageBackground>
  );
}

/** The whole screen in the glow, for when Finance is locked. */
export function GlowBackdrop({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ImageBackground source={GLOW_ART} resizeMode="cover" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ alignItems: "center", gap: 14, paddingHorizontal: 20, paddingTop: insets.top + 64, paddingBottom: 28 }}>{children}</ScrollView>
    </ImageBackground>
  );
}

export function GlassButton({ icon, label, onPress }: { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.glass, { opacity: pressed ? 0.6 : 1 }]}>
      <Feather name={icon} size={20} color={GLOW.text} />
    </Pressable>
  );
}

export function GlassTabs<T extends string>({ value, options, onChange }: { value: T; options: { key: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <View style={styles.tabs}>
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Pressable key={option.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(option.key)} style={[styles.tab, on && { backgroundColor: GLOW.cream }]}>
            <Text style={{ color: on ? "#3A1420" : GLOW.text, fontSize: 14, fontWeight: "700" }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function BigMoney({ cents, size = 60 }: { cents: number; size?: number }) {
  const [dollars, rest] = splitMoney(cents);
  return (
    <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: GLOW.cream, fontSize: size, lineHeight: size * 1.12, fontWeight: "600", letterSpacing: -size / 24, fontVariant: ["tabular-nums"] }}>
      {dollars}
      <Text style={{ color: GLOW.creamSoft }}>{rest}</Text>
    </Text>
  );
}

/** Your accounts as a stack of cards. Tap to bring up the next one. */
export function CardStack({ data, accounts, today, onEdit }: { data: FinanceData; accounts: Account[]; today: string; onEdit: (account: Account) => void }) {
  const [at, setAt] = useState(0);
  const index = at % accounts.length;
  const account = accounts[index];
  const shown = shownBalance(data, account, today);
  const [dollars, cents] = splitMoney(shown.cents);
  const behind = Math.min(2, accounts.length - 1);
  return (
    <View style={{ paddingTop: behind * 11 }}>
      {behind > 1 ? <View style={[styles.behind, { top: 0, left: 28, right: 28, backgroundColor: "#B4644A" }]} /> : null}
      {behind > 0 ? <View style={[styles.behind, { top: (behind - 1) * 11, left: 14, right: 14, backgroundColor: "#D58F68" }]} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${account.name}, ${dollars}${cents}${shown.owed ? " owed" : ""}. Account ${index + 1} of ${accounts.length}`}
        accessibilityHint={accounts.length > 1 ? "Shows the next account" : undefined}
        onPress={() => setAt(index + 1)}
        style={({ pressed }) => [styles.card, { transform: [{ scale: pressed ? 0.985 : 1 }] }]}
      >
        <View style={{ paddingRight: 48 }}>
          <Text numberOfLines={1} style={styles.cardName}>{account.name}</Text>
          <Text style={styles.cardKind}>{KIND_LABELS[account.kind]}</Text>
        </View>
        <View style={styles.cardFoot}>
          <Text style={styles.cardMoney}>
            {dollars}
            <Text style={{ color: "rgba(58,20,32,0.68)" }}>{cents}</Text>
            {shown.owed ? <Text style={styles.cardKind}>  owed</Text> : null}
          </Text>
          {accounts.length > 1 ? <Text style={styles.cardKind}>{index + 1} of {accounts.length}</Text> : null}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Update ${account.name}`} hitSlop={6} onPress={() => onEdit(account)} style={[styles.cardEdit, { top: behind * 11 + 12 }]}>
        <Feather name="edit-2" size={16} color="#3A1420" />
      </Pressable>
    </View>
  );
}

/** Bigger means more of this month's spending. A bubble fills up as its budget gets used. */
export function SpendingBubbles({ slices, total, month }: { slices: Slice[]; total: number; month: string }) {
  const [width, setWidth] = useState(0);
  const { bubbles, height } = packBubbles(slices.map((slice) => slice.share), width || 300);
  return (
    <ImageBackground source={GLOW_ART} resizeMode="cover" style={styles.bubblePanel} imageStyle={{ borderRadius: 28 }}>
      <Text accessibilityRole="header" style={{ color: GLOW.soft, fontSize: 15, fontWeight: "700" }}>Where it went in {month}</Text>
      <BigMoney cents={total} size={38} />
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: width ? height : 0, marginTop: 14 }}>
        {width
          ? slices.map((slice, index) => {
              const { x, y, size } = bubbles[index];
              const percent = `${Math.max(1, Math.round(slice.share * 100))}%`;
              const small = size < 96;
              return (
                <View
                  key={slice.id}
                  accessible
                  accessibilityLabel={`${slice.name}, ${percent} of spending${slice.used === undefined ? "" : `, ${Math.round(slice.used * 100)}% of its budget used`}`}
                  style={[styles.bubble, { left: x, top: y, width: size, height: size, borderRadius: size / 2 }]}
                >
                  {slice.used ? <View style={[styles.fill, { height: `${Math.round(slice.used * 100)}%` }]} /> : null}
                  <Feather name={FEATHER[slice.icon]} size={small ? 15 : 20} color={GLOW.text} />
                  <Text numberOfLines={2} style={[styles.bubbleName, small && { fontSize: 11, lineHeight: 13 }]}>{slice.name}</Text>
                  <Text style={{ color: GLOW.text, fontSize: small ? 13 : 16, fontWeight: "800" }}>{percent}</Text>
                </View>
              );
            })
          : null}
      </View>
      {slices.some((slice) => slice.used !== undefined) ? <Text style={{ color: GLOW.soft, fontSize: 13, marginTop: 14 }}>A bubble fills up as you use its budget.</Text> : null}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  dot: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  header: { paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: "hidden" },
  glass: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: GLOW.glass },
  tabs: { flexDirection: "row", padding: 4, borderRadius: 24, backgroundColor: GLOW.glass },
  tab: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  behind: { position: "absolute", height: 60, borderRadius: 22 },
  card: { minHeight: 124, borderRadius: 24, padding: 18, justifyContent: "space-between", backgroundColor: "#F8CFA8" },
  cardName: { color: "#3A1420", fontSize: 16, fontWeight: "800" },
  cardKind: { color: "rgba(58,20,32,0.78)", fontSize: 13, fontWeight: "600" },
  cardFoot: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  cardMoney: { color: "#3A1420", fontSize: 28, fontWeight: "700", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  cardEdit: { position: "absolute", right: 12, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(58,20,32,0.1)" },
  bubblePanel: { borderRadius: 28, padding: 20, overflow: "hidden" },
  bubble: { position: "absolute", overflow: "hidden", alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 7, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", backgroundColor: "rgba(255,255,255,0.1)" },
  bubbleName: { color: GLOW.text, fontSize: 12, fontWeight: "600", textAlign: "center" },
  fill: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,190,120,0.3)" },
});
