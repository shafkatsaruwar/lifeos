import Feather from "@expo/vector-icons/Feather";
import { useEffect, useMemo, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { EventEditor } from "./EventEditor";
import { ActionButton, IconButton, SegmentedControl } from "./UI";
import { useLifeOS } from "../lib/LifeOSContext";
import { mergeCalendarEvents } from "../lib/api";
import { formatEventRange, getEventDateRange } from "../lib/helpers";
import {
  clearPendingIcsImport,
  editIcsImportEvent,
  nameAllIcsImportEvents,
  selectedIcsImportEvents,
  subscribeIcsImportQueue,
  toggleIcsImportSelection,
  type IcsImportBatch,
} from "../lib/icsImportQueue";
import { eventNotesLabel, eventPlaceLabel, resolveEventMeeting } from "../lib/meetingLinks";
import { repeatLabel } from "../lib/recurrence";
import { navigationRef } from "../navigation/navigationRef";
import type { CalendarEvent } from "../types";

const dayLabel = (dateKey: string) =>
  new Date(`${dateKey}T12:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

/** The date matters most here: it's what people check before adding. */
function whenLabel(event: CalendarEvent) {
  const { startKey, endKey } = getEventDateRange(event);
  const range = startKey === endKey ? `${dayLabel(startKey)}, ${formatEventRange(event)}` : formatEventRange(event);
  if (!event.repeat || event.repeat === "never") return range;
  return `${range} · ${repeatLabel(event.repeat)}${event.repeatUntil ? ` until ${dayLabel(event.repeatUntil)}` : ""}`;
}

/** Global review sheet: stage ICS → pick events → only then write calendar. */
export function IcsImportReviewHost() {
  const { theme, workspace, updateCalendar } = useLifeOS();
  const [batch, setBatch] = useState<IcsImportBatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState<"all" | "each">("each");
  const [nameForAll, setNameForAll] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => subscribeIcsImportQueue(setBatch), []);

  // A schedule's shifts all come in with one name; a syllabus or a list of games doesn't.
  useEffect(() => {
    const names = new Set(Object.values(batch?.foundNames ?? {}));
    setNaming(names.size === 1 ? "all" : "each");
    setNameForAll(names.size === 1 ? Array.from(names)[0] : "");
    setEditingId(null);
    // Only when a new file comes in, not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batch?.id]);

  const existingIds = useMemo(
    () => new Set(workspace.calendar.map((event) => event.id)),
    [workspace.calendar],
  );
  const selected = selectedIcsImportEvents(batch);

  const discard = () => {
    clearPendingIcsImport();
  };

  const approve = async () => {
    if (!batch || !selected.length || busy) return;
    setBusy(true);
    try {
      const next = mergeCalendarEvents(workspace.calendar, selected);
      await updateCalendar(next);
      clearPendingIcsImport();
      const go = (attempt: number) => {
        if (navigationRef.isReady()) {
          navigationRef.navigate("CalendarTab" as never, { screen: "CalendarMain" } as never);
          return;
        }
        if (attempt < 12) setTimeout(() => go(attempt + 1), 80);
      };
      go(0);
      Alert.alert(
        "Added to calendar",
        `${selected.length} event${selected.length === 1 ? "" : "s"} from ${batch.sourceLabel}.`,
      );
    } catch (error) {
      Alert.alert(
        "Could not add events",
        error instanceof Error ? error.message : "Try again in a moment.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!batch) return null;
  const askNames = batch.askNames && batch.events.length > 1;
  const editing = batch.events.find((event) => event.id === editingId);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={discard}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <Text style={[styles.title, { color: theme.text }]}>Review imported events</Text>
          <Text style={[styles.sub, { color: theme.muted }]}>
            Parsed from {batch.sourceLabel}. Nothing is added until you approve.
          </Text>
          {askNames ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: "800" }}>
                What should these {batch.events.length} events be called?
              </Text>
              <SegmentedControl
                value={naming}
                onChange={setNaming}
                options={[
                  { key: "all", label: "One name for all" },
                  { key: "each", label: "Name each one" },
                ]}
              />
              {naming === "all" ? (
                <TextInput
                  accessibilityLabel="Name for all events"
                  value={nameForAll}
                  onChangeText={(name) => {
                    setNameForAll(name);
                    nameAllIcsImportEvents(name);
                  }}
                  placeholder="Type one name for all of them"
                  placeholderTextColor={theme.muted}
                  selectTextOnFocus
                  style={[styles.nameInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
                />
              ) : null}
            </View>
          ) : null}
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.list} contentContainerStyle={{ gap: 8 }}>
            {batch.events.map((event) => {
              const on = batch.selectedIds.includes(event.id);
              const duplicate = existingIds.has(event.id);
              const place = eventPlaceLabel(event.location);
              const meeting = resolveEventMeeting(event);
              return (
                <Pressable
                  key={event.id}
                  onPress={() => toggleIcsImportSelection(event.id)}
                  style={[
                    styles.row,
                    {
                      borderColor: on ? theme.accent : theme.border,
                      backgroundColor: on ? theme.soft : theme.bg,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.check,
                      {
                        borderColor: on ? theme.accent : theme.border,
                        backgroundColor: on ? theme.accent : "transparent",
                      },
                    ]}
                  >
                    {on ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <View style={styles.grow}>
                    {askNames && naming === "each" ? (
                      <TextInput
                        accessibilityLabel={`Name for ${whenLabel(event)}`}
                        value={event.title}
                        onChangeText={(title) => editIcsImportEvent(event.id, { title })}
                        placeholder={batch.foundNames[event.id]}
                        placeholderTextColor={theme.muted}
                        style={[styles.rowName, { color: theme.text, borderColor: theme.border }]}
                      />
                    ) : (
                      <Text style={{ color: theme.text, fontWeight: "800" }} numberOfLines={2}>
                        {event.title}
                      </Text>
                    )}
                    <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>
                      {whenLabel(event)}
                      {duplicate ? " · already on calendar" : ""}
                    </Text>
                    {place ? (
                      <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                        {place}
                      </Text>
                    ) : null}
                    {meeting ? (
                      <Text style={{ color: theme.accent, fontSize: 12, fontWeight: "800", marginTop: 2 }}>
                        {meeting.label}
                      </Text>
                    ) : null}
                    {eventNotesLabel(event.notes) ? (
                      <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }} numberOfLines={2}>
                        {eventNotesLabel(event.notes)}
                      </Text>
                    ) : null}
                  </View>
                  <IconButton icon="edit-2" label={`Edit ${event.title}`} size={16} onPress={() => setEditingId(event.id)} />
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.actions}>
            <ActionButton label="Discard" quiet onPress={discard} disabled={busy} />
            <ActionButton
              label={
                busy
                  ? "Adding…"
                  : selected.length
                    ? `Add ${selected.length}`
                    : "Select events"
              }
              icon="check"
              onPress={() => void approve()}
              disabled={busy || !selected.length}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
      {editing ? (
        <EventEditor
          event={editing}
          day={editing.start.slice(0, 10)}
          onSave={(event) => {
            editIcsImportEvent(editing.id, event);
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxHeight: "86%",
    borderRadius: 18,
    padding: 18,
    gap: 10,
  },
  title: { fontSize: 18, fontWeight: "800" },
  sub: { fontSize: 13, lineHeight: 18 },
  // Shrinks so the keyboard never pushes the Add button off the card.
  list: { maxHeight: 420, flexShrink: 1 },
  nameInput: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 15, fontWeight: "700" },
  rowName: { minHeight: 34, borderBottomWidth: 1, paddingVertical: 4, fontSize: 14, fontWeight: "800" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  grow: { flex: 1 },
  actions: { flexDirection: "row", gap: 10, marginTop: 4 },
});
