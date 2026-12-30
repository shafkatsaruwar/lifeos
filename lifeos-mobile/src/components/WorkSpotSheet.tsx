import Feather from "@expo/vector-icons/Feather";
import { useMemo, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CAL_WORK_ID, findCalendar } from "../lib/calendars";
import { useLifeOS } from "../lib/LifeOSContext";
import { expandEventsInRange } from "../lib/recurrence";
import { breakLine, readWorkSpot, saveWorkSpot, shiftWindow, workSpotText } from "../lib/workSpot";
import { ActionButton } from "./UI";

/** Scan or type the slip from work. Shows what it understood before saving. */
export function WorkSpotSheet({ day, onClose }: { day: string; onClose: () => void }) {
  const { theme, workspace, updateCalendar } = useLifeOS();
  const saved = useMemo(() => workSpotText(workspace.calendar, day), [workspace.calendar, day]);
  const [text, setText] = useState(saved);
  const slip = readWorkSpot(text, shiftWindow(expandEventsInRange(workspace.calendar, day, day), day));
  const color = findCalendar(workspace.calendars, CAL_WORK_ID)?.color ?? "#3B82F6";
  const ready = slip.breaks.length > 0 || Boolean(saved && !text.trim());
  const save = () => {
    void updateCalendar(saveWorkSpot(workspace.calendar, day, slip, { color, id: String(Date.now()) }).calendar);
    onClose();
  };
  const line = (icon: "map-pin" | "coffee", label: string, key: string) => (
    <View key={key} style={styles.line}>
      <Feather name={icon} size={17} color={theme.accent} />
      <Text style={{ flex: 1, color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: "700" }}>{label}</Text>
    </View>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={[styles.card, { backgroundColor: theme.surface }]} contentContainerStyle={styles.inside}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 19, fontWeight: "800" }}>
            {new Date(`${day}T12:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })} at work
          </Text>
          <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
            {Platform.OS === "ios" ? "Tap the box twice, pick Scan Text (it may be under AutoFill), and point at your slip. Or just type it." : "Type what’s on your slip."}
          </Text>
          <TextInput
            accessibilityLabel="What your slip says"
            value={text}
            onChangeText={setText}
            multiline
            autoCorrect={false}
            placeholder={"Levi’s\nLunch 5:30-6\nBreak 7-7:20"}
            placeholderTextColor={theme.muted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
          />
          <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
            {slip.spot ? line("map-pin", slip.spot, "spot") : null}
            {slip.breaks.map((item) => line("coffee", breakLine(item), `${item.name}${item.start}`))}
            {text.trim() && !slip.breaks.length ? <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>No break times yet. Write them like 5:30-6.</Text> : null}
          </View>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <ActionButton label="Cancel" quiet onPress={onClose} />
            <ActionButton label={saved && !text.trim() ? "Clear it" : "Save"} disabled={!ready} onPress={save} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", paddingHorizontal: 20 },
  card: { flexGrow: 0, width: "100%", maxWidth: 460, alignSelf: "center", borderRadius: 24 },
  inside: { padding: 20, gap: 14 },
  input: { minHeight: 112, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, fontSize: 17, lineHeight: 24, textAlignVertical: "top" },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
});
