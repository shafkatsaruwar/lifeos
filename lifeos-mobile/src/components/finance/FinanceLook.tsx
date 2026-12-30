import Feather from "@expo/vector-icons/Feather";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, ImageBackground, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GLOW_ART } from "../../lib/sceneArt";
import { useStrip } from "../../lib/useStrip";
import {
  KIND_LABELS,
  shownBalance,
  splitMoney,
  type Account,
  type FinanceData,
  type FinanceIcon,
} from "../../lib/finance";

/** What sits on Finance's glow. Ivory and espresso go with every accent color, in light and dark mode. */
export const GLOW = { text: "#FFFFFF", soft: "rgba(255,255,255,0.8)", cream: "#FBF0DF", creamSoft: "rgba(251,240,223,0.66)", ink: "#2A1B14", glass: "rgba(255,255,255,0.15)" };

export const FEATHER: Record<FinanceIcon, keyof typeof Feather.glyphMap> = {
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

/** The glow behind the top of Finance. It stays put while the page moves over it. */
export function GlowSky({ height }: { height: number }) {
  const { id } = useStrip();
  return <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={{ position: "absolute", top: 0, left: 0, right: 0, height }} />;
}

/** The whole screen in the glow, for when Finance is locked. */
export function GlowBackdrop({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { id } = useStrip();
  return (
    <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={{ flex: 1 }}>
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
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: on ? GLOW.ink : GLOW.text, fontSize: 14, fontWeight: "700" }}>{option.label}</Text>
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

/** Your accounts as a deck. Fling the top card either way, or tap it, and it goes to the back. */
export function CardStack({ data, accounts, today, onEdit, onPay }: { data: FinanceData; accounts: Account[]; today: string; onEdit: (account: Account) => void; onPay: (account: Account) => void }) {
  const { shades } = useStrip();
  const cards = [shades[6].fill, shades[4].fill, shades[3].fill];
  const { width: screen } = useWindowDimensions();
  const [width, setWidth] = useState(350);
  // Each turn gets a fresh drag, so the thrown card never flashes back on top.
  const [turn, setTurn] = useState(() => ({ at: 0, drag: new Animated.ValueXY() }));
  const calm = useRef(false);
  const flying = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => { calm.current = on; });
  }, []);

  const { drag } = turn;
  const behind = Math.min(2, accounts.length - 1);
  const next = () => {
    flying.current = false;
    setTurn({ at: turn.at + 1, drag: new Animated.ValueXY() });
  };
  const fling = (side: number, y = 0) => {
    if (!behind || flying.current) return;
    if (calm.current) return next();
    flying.current = true;
    Animated.timing(drag, { toValue: { x: side * (screen + 60), y }, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(next);
  };
  const settle = () => Animated.spring(drag, { toValue: { x: 0, y: 0 }, friction: 7, tension: 70, useNativeDriver: false }).start();
  const live = useRef({ drag, behind, fling, settle });
  live.current = { drag, behind, fling, settle };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => live.current.behind > 0 && !flying.current && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => live.current.drag.setValue({ x: g.dx, y: g.dy * 0.25 }),
      onPanResponderRelease: (_, g) => {
        const thrown = Math.abs(g.vx) > 0.3 && g.vx * g.dx > 0;
        if (Math.abs(g.dx) > 80 || thrown) live.current.fling(Math.sign(g.dx), g.dy * 0.25);
        else live.current.settle();
      },
      onPanResponderTerminate: () => live.current.settle(),
    }),
  ).current;

  /** How a card `depth` places back sits. It steps forward as the top card leaves. */
  const place = (depth: number) => {
    const step = <T extends string | number>(value: (depth: number) => T) =>
      drag.x.interpolate({ inputRange: [-150, 0, 150], outputRange: [value(depth - 1), value(depth), value(depth - 1)] as string[] | number[], extrapolate: "clamp" });
    return {
      backgroundColor: step((d) => cards[d]),
      transform: [{ translateY: step((d) => d * -16) }, { scale: step((d) => 1 - (d * 28) / width) }],
    };
  };

  const deck = Array.from({ length: behind + 1 }, (_, depth) => ({ depth, index: (turn.at + depth) % accounts.length })).reverse();
  return (
    <View style={{ marginTop: behind * 11 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {/* Holds the last spot in the deck while the real cards step forward. */}
      {behind ? <View style={[styles.card, styles.under, { backgroundColor: cards[behind], transform: [{ translateY: behind * -16 }, { scale: 1 - (behind * 28) / width }] }]} /> : null}
      {deck.map(({ depth, index }) => {
        const account = accounts[index];
        const shown = shownBalance(data, account, today);
        const [dollars, cents] = splitMoney(shown.cents);
        const front = depth === 0;
        return (
          <Animated.View
            key={account.id}
            {...(front ? pan.panHandlers : null)}
            pointerEvents={front ? "auto" : "none"}
            accessibilityElementsHidden={!front}
            importantForAccessibility={front ? "auto" : "no-hide-descendants"}
            style={[
              styles.card,
              front
                ? { backgroundColor: cards[0], transform: [{ translateX: drag.x }, { translateY: drag.y }, { rotate: drag.x.interpolate({ inputRange: [-screen, 0, screen], outputRange: ["-18deg", "0deg", "18deg"] }) }] }
                : [styles.under, place(depth)],
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${account.name}, ${dollars}${cents}${shown.owed ? " owed" : ""}. Account ${index + 1} of ${accounts.length}`}
              accessibilityHint={behind ? "Shows the next account" : undefined}
              onPress={() => fling(-1)}
              style={styles.cardFace}
            >
              <View style={{ paddingRight: shown.owed && shown.cents > 0 ? 122 : 48 }}>
                <Text numberOfLines={1} style={styles.cardName}>{account.name}</Text>
                <Text style={styles.cardKind}>{KIND_LABELS[account.kind]}</Text>
              </View>
              <View style={styles.cardFoot}>
                <Text style={styles.cardMoney}>
                  {dollars}
                  <Text style={{ color: "rgba(42,27,20,0.68)" }}>{cents}</Text>
                  {shown.owed ? <Text style={styles.cardKind}>  owed</Text> : null}
                </Text>
                {behind ? <Text style={styles.cardKind}>{index + 1} of {accounts.length}</Text> : null}
              </View>
            </Pressable>
            {shown.owed && shown.cents > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Pay ${account.name}`} hitSlop={6} onPress={() => onPay(account)} style={styles.cardPay}>
                <Text style={{ color: GLOW.cream, fontSize: 14, fontWeight: "800" }}>Pay</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={`Update ${account.name}`} hitSlop={6} onPress={() => onEdit(account)} style={styles.cardEdit}>
              <Feather name="edit-2" size={16} color={GLOW.ink} />
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  glass: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: GLOW.glass },
  tabs: { flex: 1, flexDirection: "row", padding: 4, borderRadius: 24, backgroundColor: GLOW.glass },
  tab: { flex: 1, minHeight: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  card: { minHeight: 124, borderRadius: 24 },
  under: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  cardFace: { flex: 1, minHeight: 124, padding: 18, justifyContent: "space-between" },
  cardName: { color: GLOW.ink, fontSize: 16, fontWeight: "800" },
  cardKind: { color: "rgba(42,27,20,0.78)", fontSize: 13, fontWeight: "600" },
  cardFoot: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  cardMoney: { color: GLOW.ink, fontSize: 28, fontWeight: "700", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  cardPay: { position: "absolute", top: 15, right: 58, height: 34, paddingHorizontal: 18, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: GLOW.ink },
  cardEdit: { position: "absolute", top: 12, right: 12, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(42,27,20,0.1)" },
});
