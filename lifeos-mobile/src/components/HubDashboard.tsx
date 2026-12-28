import Feather from "@expo/vector-icons/Feather";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLifeOS } from "../lib/LifeOSContext";

export function DashboardRow({
  icon,
  title,
  meta,
  onPress,
  color,
  trailing,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  meta?: string;
  onPress?: () => void;
  color?: string;
  trailing?: React.ReactNode;
}) {
  const { theme } = useLifeOS();
  const tint = color ?? theme.accent;
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [styles.dataRow, { opacity: pressed ? 0.65 : 1 }]}
    >
      <View style={styles.dataIcon}>
        <Feather name={icon} size={20} color={tint} />
      </View>
      <View style={styles.grow}>
        <Text style={[styles.dataTitle, { color: theme.text }]} numberOfLines={1}>{title}</Text>
        {meta ? <Text style={[styles.dataMeta, { color: theme.muted }]} numberOfLines={1}>{meta}</Text> : null}
      </View>
      {trailing ?? (onPress ? <Feather name="chevron-right" size={15} color={theme.muted} /> : null)}
    </Pressable>
  );
}

export function ModuleEmpty({ text }: { text: string }) {
  const { theme } = useLifeOS();
  return (
    <View style={styles.empty}>
      <Text style={[styles.emptyText, { color: theme.muted }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dataRow: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
  dataIcon: { width: 22, alignItems: "center", justifyContent: "center" },
  grow: { flex: 1, minWidth: 0 },
  dataTitle: { fontSize: 13, fontWeight: "800" },
  dataMeta: { fontSize: 11, marginTop: 2 },
  empty: { minHeight: 72, alignItems: "center", justifyContent: "center", padding: 12 },
  emptyText: { fontSize: 12, textAlign: "center", lineHeight: 17 },
});
