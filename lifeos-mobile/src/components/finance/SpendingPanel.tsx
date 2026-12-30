import { useState } from "react";
import { ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import { GLOW_ART } from "../../lib/sceneArt";
import { useStrip } from "../../lib/useStrip";
import { formatMoney, type Slice } from "../../lib/finance";
import { BigMoney, GLOW, IconDot } from "./FinanceLook";
import { FloatingBubbles } from "./FloatingBubbles";

type SpendingProps = { slices: Slice[]; total: number; month: string; list: boolean; onList: (list: boolean) => void; onCategories?: () => void };

/** This month's spending. In bubbles, bigger means more, and one fills up as its budget gets used. Or the same thing as a list. */
export function SpendingPanel({ slices, total, month, list, onList, onCategories }: SpendingProps) {
  const { id } = useStrip();
  const [width, setWidth] = useState(0);
  return (
    <ImageBackground source={GLOW_ART[id]} resizeMode="cover" style={styles.bubblePanel} imageStyle={{ borderRadius: 28 }}>
      <Text accessibilityRole="header" style={{ color: GLOW.soft, fontSize: 15, fontWeight: "700" }}>Where it went in {month}</Text>
      <View style={styles.spendTop}>
        <BigMoney cents={total} size={38} />
        <View style={styles.views}>
          {[false, true].map((option) => (
            <Pressable
              key={String(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: option === list }}
              accessibilityLabel={option ? "Show as a list" : "Show as bubbles"}
              hitSlop={{ top: 8, bottom: 8 }}
              onPress={() => option !== list && onList(option)}
              style={[styles.view, option === list && { backgroundColor: GLOW.cream }]}
            >
              <Text style={{ color: option === list ? GLOW.ink : GLOW.text, fontSize: 13, fontWeight: "700" }}>{option ? "List" : "Bubbles"}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {list ? (
        <View style={{ marginTop: 8 }}>
          {slices.map((slice) => {
            const percent = Math.max(1, Math.round(slice.share * 100));
            return (
              <View key={slice.id} accessible style={styles.spendRow}>
                <IconDot icon={slice.icon} color={GLOW.text} background={GLOW.glass} />
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={styles.spendLine}>
                    <Text numberOfLines={1} style={styles.spendName}>{slice.name}</Text>
                    <Text style={styles.spendCents}>{formatMoney(slice.cents)}</Text>
                  </View>
                  <View style={styles.spendTrack}>{total ? <View style={{ width: `${percent}%`, height: 5, borderRadius: 3, backgroundColor: GLOW.cream }} /> : null}</View>
                  {total ? <Text style={{ color: GLOW.soft, fontSize: 13 }}>{percent}% of spending{slice.used === undefined ? "" : ` · ${Math.round(slice.used * 100)}% of its budget`}</Text> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ marginTop: 6 }}>
          {width ? <FloatingBubbles slices={slices} total={total} width={width + 16} /> : null}
        </View>
      )}
      {total ? null : <Text style={{ color: GLOW.soft, fontSize: 14, lineHeight: 20, marginTop: 14 }}>Nothing spent yet. {list ? "Add some spending to fill this in." : "These grow as you add spending."}</Text>}
      {onCategories ? (
        <Pressable accessibilityRole="button" onPress={onCategories} style={({ pressed }) => [styles.pick, { opacity: pressed ? 0.7 : 1 }]}>
          <Text style={{ color: GLOW.ink, fontSize: 15, fontWeight: "800" }}>Add the usual categories</Text>
        </Pressable>
      ) : null}
      {!list && slices.some((slice) => slice.used !== undefined) ? <Text style={{ color: GLOW.soft, fontSize: 13, marginTop: 14 }}>Tap one, or throw it. A bubble fills up as you use its budget.</Text> : null}
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bubblePanel: { borderRadius: 28, padding: 20, overflow: "hidden" },
  pick: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 20, borderRadius: 22, marginTop: 14, backgroundColor: GLOW.cream },
  spendCents: { color: GLOW.cream, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  spendLine: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  spendName: { flexShrink: 1, color: GLOW.text, fontSize: 15, fontWeight: "700" },
  spendRow: { flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 10 },
  spendTop: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 12, rowGap: 6 },
  spendTrack: { height: 5, borderRadius: 3, overflow: "hidden", backgroundColor: GLOW.glass },
  view: { minHeight: 30, justifyContent: "center", paddingHorizontal: 12, borderRadius: 15 },
  views: { flexDirection: "row", padding: 3, borderRadius: 18, backgroundColor: GLOW.glass },
});
