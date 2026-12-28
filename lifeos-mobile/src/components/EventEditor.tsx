import Feather from "@expo/vector-icons/Feather";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { useLifeOS } from "../lib/LifeOSContext";
import { CAL_PERSONAL_ID, eventCalendarId, findCalendar, normalizeCalendars } from "../lib/calendars";
import { toDateKey } from "../lib/helpers";
import {
  coalesceEventMeetingUrl,
  detectMeetingProvider,
  eventPlaceLabel,
  extractMeetingUrl,
  meetingJoinLabel,
} from "../lib/meetingLinks";
import { REPEAT_OPTIONS, repeatLabel } from "../lib/recurrence";
import type { CalendarEvent, EventRepeatFrequency } from "../types";
import { ActionButton } from "./UI";

function normalizeTime(value: string) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return "09:00";
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function dateFromDayKey(day: string) {
  const match = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
}

function dateFromTime(time: string, day = toDateKey(new Date())) {
  const normalized = normalizeTime(time);
  const [hours, minutes] = normalized.split(":").map(Number);
  const base = dateFromDayKey(day);
  base.setHours(hours, minutes, 0, 0);
  return base;
}

function formatTime(date: Date) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatDayLabel(day: string) {
  return dateFromDayKey(day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTimeLabel(time: string) {
  return dateFromTime(time).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** No end time means an hour, but never past midnight. */
function hourAfter(time: string) {
  const [hours, minutes] = normalizeTime(time).split(":").map(Number);
  return hours === 23 ? "23:59" : `${String(hours + 1).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

type Props = {
  /** The event to edit. Leave out to make a new one. */
  event?: CalendarEvent;
  /** Day a new event starts on, YYYY-MM-DD */
  day: string;
  onSave: (event: CalendarEvent) => void;
  onClose: () => void;
  onDelete?: () => void;
};

/** The event form, for new events, saved events and imported ones. Mount it to open it. */
export function EventEditor({ event, day: defaultDay, onSave, onClose, onDelete }: Props) {
  const { theme, workspace } = useLifeOS();
  const pickerTheme = useColorScheme() === "dark" ? "dark" : "light";
  const calendars = normalizeCalendars(workspace.calendars);

  const [title, setTitle] = useState(event?.title ?? "");
  const [day, setDay] = useState(event?.start.slice(0, 10) ?? defaultDay);
  const [endDay, setEndDay] = useState(() => {
    const end = event?.end?.slice(0, 10) ?? day;
    return end < day ? day : end;
  });
  const [startTime, setStartTime] = useState(event?.start.slice(11, 16) || "09:00");
  const [endTime, setEndTime] = useState(event?.end?.slice(11, 16) || hourAfter(startTime));
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [location, setLocation] = useState(eventPlaceLabel(event?.location) || event?.location || "");
  const [link, setLink] = useState(
    event?.url || extractMeetingUrl(event?.location) || extractMeetingUrl(event?.notes) || "",
  );
  const [weekdaysOnly, setWeekdaysOnly] = useState(Boolean(event?.weekdaysOnly));
  const [calendarId, setCalendarId] = useState(() => {
    const calendar = event
      ? findCalendar(calendars, eventCalendarId(event))
      : calendars.find((item) => item.visible !== false) || calendars[0];
    return calendar?.id || CAL_PERSONAL_ID;
  });
  const [repeat, setRepeat] = useState<EventRepeatFrequency>(event?.repeat ?? "never");
  const [repeatUntil, setRepeatUntil] = useState(event?.repeatUntil);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showEndDayPicker, setShowEndDayPicker] = useState(false);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [showUntilPicker, setShowUntilPicker] = useState(false);

  const applyStartTime = (next: string) => {
    const normalized = normalizeTime(next);
    setStartTime(normalized);
    const startDate = dateFromTime(normalized, day);
    const endDate = dateFromTime(endTime, day);
    if (endDate <= startDate) {
      const bumped = new Date(startDate);
      bumped.setHours(bumped.getHours() + 1);
      setEndTime(formatTime(bumped));
    }
  };

  const pickRepeat = () => {
    Alert.alert(
      "Repeat",
      undefined,
      [
        ...REPEAT_OPTIONS.map((option) => ({
          text: option.label,
          onPress: () => {
            setRepeat(option.key);
            if (option.key === "never") setRepeatUntil(undefined);
          },
        })),
        { text: "Cancel", style: "cancel" as const },
      ],
    );
  };

  const save = () => {
    const clean = title.trim();
    if (!clean) {
      Alert.alert("Title needed", "Give the event a name.");
      return;
    }
    const calendar = findCalendar(calendars, calendarId) || calendars[0];
    onSave({
      id: event?.id ?? `lifeos-${Date.now()}`,
      title: clean,
      start: `${day}T${normalizeTime(startTime)}`,
      end: `${endDay < day ? day : endDay}T${normalizeTime(endTime)}`,
      source: event?.source ?? "LifeOS",
      calendarId: calendar?.id || CAL_PERSONAL_ID,
      color: calendar?.color,
      notes: notes.trim() || undefined,
      location: eventPlaceLabel(location) || undefined,
      url: coalesceEventMeetingUrl({ url: extractMeetingUrl(link) || link.trim() || undefined, location, notes }),
      weekdaysOnly: weekdaysOnly || undefined,
      repeat: repeat === "never" ? undefined : repeat,
      repeatUntil: repeat === "never" ? undefined : repeatUntil,
      repeatExceptions: repeat === "never" ? undefined : event?.repeatExceptions,
    });
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalBackdrop}>
        <View style={[styles.importCard, { backgroundColor: theme.surface }]}>
          <Text style={[styles.importTitle, { color: theme.text }]}>{event ? "Edit event" : "New event"}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.composerScroll} contentContainerStyle={styles.composerContent}>
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="What’s happening?"
              placeholderTextColor={theme.muted}
              style={[styles.importInput, { color: theme.text, borderColor: theme.border }]}
            />
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Date</Text>
            {Platform.OS === "ios" ? (
              <View style={styles.pickerRow}>
                <DateTimePicker
                  value={dateFromDayKey(day)}
                  mode="date"
                  display="compact"
                  themeVariant={pickerTheme}
                  onChange={(_, date) => {
                    if (date) {
                      const next = toDateKey(date);
                      setDay(next);
                      if (endDay < next) setEndDay(next);
                    }
                  }}
                />
              </View>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Pick date"
                  onPress={() => setShowDatePicker(true)}
                  style={[styles.pickerButton, { borderColor: theme.border }]}
                >
                  <Feather name="calendar" size={16} color={theme.accent} />
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{formatDayLabel(day)}</Text>
                </Pressable>
                {showDatePicker ? (
                  <DateTimePicker
                    value={dateFromDayKey(day)}
                    mode="date"
                    display="default"
                    onChange={(picked, date) => {
                      setShowDatePicker(false);
                      if (picked.type !== "dismissed" && date) setDay(toDateKey(date));
                    }}
                  />
                ) : null}
              </>
            )}
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Ends on</Text>
            {Platform.OS === "ios" ? (
              <View style={styles.pickerRow}>
                <DateTimePicker
                  value={dateFromDayKey(endDay)}
                  mode="date"
                  display="compact"
                  minimumDate={dateFromDayKey(day)}
                  themeVariant={pickerTheme}
                  onChange={(_, date) => {
                    if (date) setEndDay(toDateKey(date));
                  }}
                />
              </View>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Pick end date"
                  onPress={() => setShowEndDayPicker(true)}
                  style={[styles.pickerButton, { borderColor: theme.border }]}
                >
                  <Feather name="calendar" size={16} color={theme.accent} />
                  <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{formatDayLabel(endDay)}</Text>
                </Pressable>
                {showEndDayPicker ? (
                  <DateTimePicker
                    value={dateFromDayKey(endDay)}
                    mode="date"
                    display="default"
                    minimumDate={dateFromDayKey(day)}
                    onChange={(picked, date) => {
                      setShowEndDayPicker(false);
                      if (picked.type !== "dismissed" && date) setEndDay(toDateKey(date));
                    }}
                  />
                ) : null}
              </>
            )}
            <View style={styles.weekdayRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: theme.text, marginTop: 0 }]}>Weekdays only</Text>
                <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>Mon–Fri until the end date</Text>
              </View>
              <Switch value={weekdaysOnly} onValueChange={setWeekdaysOnly} />
            </View>
            <View style={styles.timeRow}>
              <View style={styles.timeField}>
                <Text style={[styles.fieldLabel, { color: theme.muted }]}>Start</Text>
                {Platform.OS === "ios" ? (
                  <View style={styles.pickerRow}>
                    <DateTimePicker
                      value={dateFromTime(startTime, day)}
                      mode="time"
                      display="compact"
                      minuteInterval={5}
                      themeVariant={pickerTheme}
                      onChange={(_, date) => {
                        if (date) applyStartTime(formatTime(date));
                      }}
                    />
                  </View>
                ) : (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Pick start time"
                      onPress={() => setShowStartPicker(true)}
                      style={[styles.pickerButton, { borderColor: theme.border }]}
                    >
                      <Feather name="clock" size={16} color={theme.accent} />
                      <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
                        {formatTimeLabel(startTime)}
                      </Text>
                    </Pressable>
                    {showStartPicker ? (
                      <DateTimePicker
                        value={dateFromTime(startTime, day)}
                        mode="time"
                        display="default"
                        minuteInterval={5}
                        onChange={(picked, date) => {
                          setShowStartPicker(false);
                          if (picked.type !== "dismissed" && date) applyStartTime(formatTime(date));
                        }}
                      />
                    ) : null}
                  </>
                )}
              </View>
              <View style={styles.timeField}>
                <Text style={[styles.fieldLabel, { color: theme.muted }]}>End</Text>
                {Platform.OS === "ios" ? (
                  <View style={styles.pickerRow}>
                    <DateTimePicker
                      value={dateFromTime(endTime, day)}
                      mode="time"
                      display="compact"
                      minuteInterval={5}
                      themeVariant={pickerTheme}
                      onChange={(_, date) => {
                        if (date) setEndTime(formatTime(date));
                      }}
                    />
                  </View>
                ) : (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Pick end time"
                      onPress={() => setShowEndPicker(true)}
                      style={[styles.pickerButton, { borderColor: theme.border }]}
                    >
                      <Feather name="clock" size={16} color={theme.accent} />
                      <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
                        {formatTimeLabel(endTime)}
                      </Text>
                    </Pressable>
                    {showEndPicker ? (
                      <DateTimePicker
                        value={dateFromTime(endTime, day)}
                        mode="time"
                        display="default"
                        minuteInterval={5}
                        onChange={(picked, date) => {
                          setShowEndPicker(false);
                          if (picked.type !== "dismissed" && date) setEndTime(formatTime(date));
                        }}
                      />
                    ) : null}
                  </>
                )}
              </View>
            </View>
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Location</Text>
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder="Room, campus, address…"
              placeholderTextColor={theme.muted}
              style={[styles.importInput, { color: theme.text, borderColor: theme.border }]}
            />
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Link</Text>
            <TextInput
              value={link}
              onChangeText={setLink}
              placeholder="Zoom, Teams, or Webex link"
              placeholderTextColor={theme.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[styles.importInput, { color: theme.text, borderColor: theme.border }]}
            />
            {detectMeetingProvider(link) && (extractMeetingUrl(link) || /^https?:\/\//i.test(link.trim())) ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => {
                  const url = extractMeetingUrl(link) || link.trim();
                  if (url) void Linking.openURL(url);
                }}
                style={styles.joinRow}
              >
                <Feather name="video" size={14} color={theme.accent} />
                <Text
                  style={{
                    color: theme.accent,
                    fontSize: 12,
                    fontWeight: "800",
                    textDecorationLine: "underline",
                  }}
                >
                  {meetingJoinLabel(detectMeetingProvider(link)!)}
                </Text>
              </Pressable>
            ) : link.trim() ? (
              <Text style={{ color: theme.muted, fontSize: 12, marginTop: 4 }}>
                Paste a Zoom, Teams, or Webex URL — it’ll show as a join link.
              </Text>
            ) : null}
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Notes</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Optional details"
              placeholderTextColor={theme.muted}
              multiline
              style={[styles.notesInput, { color: theme.text, borderColor: theme.border }]}
            />
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Calendar</Text>
            <View style={styles.calPickRow}>
              {calendars.map((cal) => {
                const on = calendarId === cal.id;
                return (
                  <Pressable
                    key={cal.id}
                    onPress={() => setCalendarId(cal.id)}
                    style={[
                      styles.calPickChip,
                      {
                        borderColor: on ? cal.color : theme.border,
                        backgroundColor: on ? `${cal.color}22` : theme.bg,
                      },
                    ]}
                  >
                    <View style={[styles.calFilterDot, { backgroundColor: cal.color }]} />
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }}>{cal.name}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.fieldLabel, { color: theme.muted }]}>Repeat</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pick repeat frequency"
              onPress={pickRepeat}
              style={[styles.pickerButton, { borderColor: theme.border }]}
            >
              <Feather name="repeat" size={16} color={theme.accent} />
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{repeatLabel(repeat)}</Text>
            </Pressable>
            {repeat !== "never" ? (
              <>
                <View style={styles.cardHeadRow}>
                  <Text style={[styles.fieldLabel, { color: theme.muted, marginTop: 0 }]}>End repeat</Text>
                  {repeatUntil ? (
                    <Pressable onPress={() => setRepeatUntil(undefined)}>
                      <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>Clear</Text>
                    </Pressable>
                  ) : null}
                </View>
                {Platform.OS === "ios" ? (
                  repeatUntil ? (
                    <View style={styles.pickerRow}>
                      <DateTimePicker
                        value={dateFromDayKey(repeatUntil)}
                        mode="date"
                        display="compact"
                        minimumDate={dateFromDayKey(day)}
                        themeVariant={pickerTheme}
                        onChange={(_, date) => {
                          if (date) setRepeatUntil(toDateKey(date));
                        }}
                      />
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => setRepeatUntil(day)}
                      style={[styles.pickerButton, { borderColor: theme.border }]}
                    >
                      <Feather name="calendar" size={16} color={theme.accent} />
                      <Text style={{ color: theme.muted, fontSize: 15, fontWeight: "600" }}>Never — tap to end on a date</Text>
                    </Pressable>
                  )
                ) : (
                  <>
                    <Pressable
                      onPress={() => setShowUntilPicker(true)}
                      style={[styles.pickerButton, { borderColor: theme.border }]}
                    >
                      <Feather name="calendar" size={16} color={theme.accent} />
                      <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>
                        {repeatUntil ? formatDayLabel(repeatUntil) : "Never"}
                      </Text>
                    </Pressable>
                    {showUntilPicker ? (
                      <DateTimePicker
                        value={dateFromDayKey(repeatUntil || day)}
                        mode="date"
                        display="default"
                        minimumDate={dateFromDayKey(day)}
                        onChange={(picked, date) => {
                          setShowUntilPicker(false);
                          if (picked.type !== "dismissed" && date) setRepeatUntil(toDateKey(date));
                        }}
                      />
                    ) : null}
                  </>
                )}
              </>
            ) : null}
          </ScrollView>
          <View style={styles.row}>
            <ActionButton label="Cancel" quiet onPress={onClose} />
            <ActionButton label={event ? "Save" : "Add event"} onPress={save} />
          </View>
          {onDelete ? (
            <Pressable onPress={onDelete}>
              <Text style={[styles.deleteLink, { color: theme.danger }]}>Delete event</Text>
            </Pressable>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  calFilterDot: { width: 8, height: 8, borderRadius: 4 },
  calPickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4, marginBottom: 4 },
  calPickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 38,
  },
  cardHeadRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  joinRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, alignSelf: "flex-start" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  importCard: {
    width: "100%",
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 10,
    overflow: "hidden",
  },
  composerScroll: { maxHeight: 420 },
  composerContent: { gap: 4, paddingBottom: 4 },
  importTitle: { fontSize: 17, fontWeight: "800" },
  fieldLabel: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.4, marginTop: 6 },
  importInput: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 14 },
  notesInput: { minHeight: 72, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, textAlignVertical: "top" },
  timeRow: { flexDirection: "row", gap: 10 },
  timeField: { flex: 1 },
  pickerRow: { flexDirection: "row", alignItems: "center", minHeight: 36, marginVertical: 4 },
  pickerButton: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  weekdayRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8, marginBottom: 4 },
  row: { flexDirection: "row", gap: 10 },
  deleteLink: { fontSize: 13, fontWeight: "700", textAlign: "center", marginTop: 2 },
});
