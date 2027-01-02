import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Alert, StyleSheet, Text, TextInput, View } from "react-native";
import { addDays } from "../../../../lib/finance/days";
import { toDateKey } from "../../lib/helpers";
import { useLifeOS } from "../../lib/LifeOSContext";
import { dropItem, groupOf, mustRest, putItem, STATUSES, withStatus, type Item } from "../../lib/sabr";
import { useSabr } from "../../lib/useSabr";
import { FinanceSheet } from "../finance/FinanceSheet";
import { ActionButton } from "../UI";
import { Chip, Soft } from "./SabrParts";

/** Change or delete one thing. Everything but the first line is optional. */
export function ItemSheet({ item: start, today, onOpenProject, onClose }: { item: Item; today: string; /** When LifeOS has a project with this name. */ onOpenProject?: () => void; onClose: () => void }) {
  const { theme, dark } = useLifeOS();
  const { data, save } = useSabr();
  const [item, setItem] = useState(start);
  const [resting, setResting] = useState<string | null>(null);
  const [picking, setPicking] = useState(Boolean(start.day) && start.day !== today && start.day !== addDays(today, 1));
  const group = groupOf(item.kind);
  const project = item.kind === "project";
  const set = (more: Partial<Item>) => setItem((now) => ({ ...now, ...more }));
  const others = project && item.status === "Active" ? mustRest(data.items, item.id) : [];
  const ready = item.text.trim() && (!others.length || resting);

  const keep = () => {
    const other = others.find((entry) => entry.id === resting);
    save({ ...putItem({ ...item, text: item.text.trim(), note: item.note?.trim(), about: item.about?.trim(), next: item.next?.trim() }), ...(other ? putItem({ ...other, status: "Paused" }) : {}) });
    onClose();
  };
  const remove = () =>
    Alert.alert("Delete this?", "It won't come back.", [
      { text: "Keep it", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { save(dropItem(item.id)); onClose(); } },
    ]);
  const field = (label: string, key: "text" | "about" | "next" | "note", placeholder: string, tall?: boolean) => (
    <View style={{ gap: 8 }}>
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{label}</Text>
      <TextInput accessibilityLabel={label} value={item[key] ?? ""} onChangeText={(text) => set({ [key]: text })} placeholder={placeholder} placeholderTextColor={theme.muted} multiline={tall} style={[styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }, tall && { minHeight: 110, paddingTop: 13, textAlignVertical: "top" }]} />
    </View>
  );
  const tomorrow = addDays(today, 1);

  return (
    <FinanceSheet
      title={project ? "Project" : group.title}
      onClose={onClose}
      footer={
        <>
          <ActionButton label="Delete" quiet onPress={remove} />
          <View style={{ flex: 1 }}><ActionButton label="Save" disabled={!ready} onPress={keep} /></View>
        </>
      }
    >
      {field(project ? "Name" : "What it is", "text", group.add, group.long)}
      {project ? (
        <>
          {field("What it's about", "about", "A few words")}
          <View style={{ gap: 8 }}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>Where it's at</Text>
            <View style={styles.chips}>{STATUSES.map((status) => <Chip key={status} label={status} on={item.status === status} onPress={() => { setResting(null); setItem((now) => withStatus(now, status, today)); }} />)}</View>
          </View>
          {others.length ? (
            <View accessibilityLiveRegion="polite" style={[styles.rest, { backgroundColor: theme.soft }]}>
              <Text style={{ color: theme.text, fontSize: 15, lineHeight: 21, fontWeight: "600" }}>Two is a full cup already. Which one gets to rest?</Text>
              <View style={styles.chips}>{others.map((other) => <Chip key={other.id} lift label={`Rest ${other.text}`} on={resting === other.id} onPress={() => setResting(other.id)} />)}</View>
            </View>
          ) : null}
          {field("Next step", "next", "One small thing")}
        </>
      ) : null}
      {group.dated ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{project ? "Deadline, if it has one" : "A day, if it has one"}</Text>
          <View style={styles.chips}>
            <Chip label="No day" on={!item.day} onPress={() => { set({ day: undefined }); setPicking(false); }} />
            <Chip label="Today" on={!picking && item.day === today} onPress={() => { set({ day: today }); setPicking(false); }} />
            <Chip label="Tomorrow" on={!picking && item.day === tomorrow} onPress={() => { set({ day: tomorrow }); setPicking(false); }} />
            <Chip label="Another day" on={picking} onPress={() => { set({ day: item.day ?? addDays(today, 7) }); setPicking(true); }} />
          </View>
          {picking && item.day ? (
            <View style={{ alignItems: "flex-start" }}>
              <DateTimePicker value={new Date(`${item.day}T12:00:00`)} mode="date" display="compact" themeVariant={dark ? "dark" : "light"} onChange={(event, picked) => event.type !== "dismissed" && picked && set({ day: toDateKey(picked) })} />
            </View>
          ) : null}
        </View>
      ) : null}
      {group.long || item.kind === "focus" ? null : field("Notes", "note", "Anything else", true)}
      {onOpenProject ? <ActionButton label="See it in LifeOS" icon="arrow-up-right" quiet onPress={onOpenProject} /> : null}
      {item.kind === "med" ? <Soft>This is a soft reminder, so your phone won't buzz for it.</Soft> : null}
    </FinanceSheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, borderWidth: 1, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, lineHeight: 21 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rest: { borderRadius: 22, padding: 16, gap: 12 },
});
