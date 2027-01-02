import Feather from "@expo/vector-icons/Feather";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLifeOS } from "../../lib/LifeOSContext";
import { useSabr } from "../../lib/useSabr";
import { ActionButton, Card } from "../UI";

/** A rounded card with a title. */
export function Nook({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  const { theme } = useLifeOS();
  return (
    <Card style={{ borderRadius: 26, gap: 6 }}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={{ flex: 1, color: theme.text, fontSize: 17, fontWeight: "800" }}>{title}</Text>
        {action ? (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}>
            <Text style={{ color: theme.accent, fontSize: 14, fontWeight: "800" }}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </Card>
  );
}

export function Soft({ children }: { children: ReactNode }) {
  const { theme } = useLifeOS();
  return <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 22 }}>{children}</Text>;
}

/** One thing. The circle checks it off, the rest opens it. */
export function Line({ text, detail, checked, onCheck, onPress, lines = 3 }: { text: string; detail?: string; checked?: boolean; onCheck?: () => void; onPress?: () => void; lines?: number }) {
  const { theme } = useLifeOS();
  return (
    <View style={styles.line}>
      {onCheck ? (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: Boolean(checked) }} accessibilityLabel={text} hitSlop={10} onPress={onCheck} style={[styles.circle, { borderColor: theme.accent, backgroundColor: checked ? theme.accent : "transparent" }]}>
          {checked ? <Feather name="check" size={15} color={theme.surface} /> : null}
        </Pressable>
      ) : null}
      <Pressable accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.words, { opacity: pressed ? 0.6 : 1 }]}>
        <Text numberOfLines={lines} style={{ color: checked ? theme.muted : theme.text, fontSize: 16, lineHeight: 22, fontWeight: "600" }}>{text}</Text>
        {detail ? <Text numberOfLines={2} style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{detail}</Text> : null}
      </Pressable>
    </View>
  );
}

/** Type it, press the plus. That's all there is to adding something. */
export function AddBox({ placeholder, long, onAdd }: { placeholder: string; long?: boolean; onAdd: (text: string) => void }) {
  const { theme } = useLifeOS();
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    onAdd(text.trim());
    setText("");
  };
  return (
    <View style={[styles.add, { backgroundColor: theme.bg, borderColor: theme.border }]}>
      <TextInput
        accessibilityLabel={placeholder}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        multiline={long}
        returnKeyType={long ? "default" : "done"}
        submitBehavior={long ? "newline" : "submit"}
        onSubmitEditing={long ? undefined : add}
        style={[styles.input, { color: theme.text }, long && { maxHeight: 180 }]}
      />
      {text.trim() ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Add" hitSlop={6} onPress={add} style={[styles.plus, { backgroundColor: theme.accent }]}>
          <Feather name="plus" size={20} color={theme.surface} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** `lift` is for sitting on something green. */
export function Chip({ label, on, lift, onPress }: { label: string; on?: boolean; lift?: boolean; onPress: () => void }) {
  const { theme } = useLifeOS();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(on) }} onPress={onPress} style={({ pressed }) => [styles.chip, { backgroundColor: on ? theme.accent : lift ? theme.surface : theme.soft, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: on ? theme.surface : theme.text, fontSize: 14, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

/** Covers what's private until Face ID says it's you. */
export function Private({ children }: { children: ReactNode }) {
  const { locked, open } = useSabr();
  if (!locked) return <>{children}</>;
  return (
    <View style={{ gap: 12, paddingTop: 4 }}>
      <Soft>This part is just for you.</Soft>
      <View style={{ alignItems: "flex-start" }}><ActionButton label="Open it" icon="lock" quiet onPress={open} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  circle: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  words: { flex: 1, minHeight: 48, justifyContent: "center", paddingVertical: 5, gap: 1 },
  add: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 24, paddingLeft: 16, paddingRight: 6, marginTop: 6 },
  input: { flex: 1, minHeight: 46, fontSize: 16, lineHeight: 21, paddingVertical: 12 },
  plus: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  chip: { minHeight: 42, borderRadius: 21, paddingHorizontal: 16, justifyContent: "center" },
});
