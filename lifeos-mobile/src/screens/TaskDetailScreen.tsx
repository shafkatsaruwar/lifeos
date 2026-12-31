import Feather from "@expo/vector-icons/Feather";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ActionButton, Card, Page, SegmentedControl } from "../components/UI";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { FocusModal } from "../components/FocusModal";
import { PlaceSheet } from "../components/PlaceSheet";
import { findPlace, placeLabel } from "../lib/placePlan";
import { usePlaces } from "../lib/places";
import { useLifeOS } from "../lib/LifeOSContext";
import {
  applyCompleteTaskSessionChoice,
  applyDeleteTaskEventChoice,
  buildScheduledSessionEvent,
  eventsLinkedToTask,
  formatSessionRange,
  futureLinkedSessions,
  suggestedSessionEnd,
  unlinkTaskFromEvent,
  type CalendarEventRef,
} from "../lib/calendarTasks";
import { parseTaskRouteId, toDateKey } from "../lib/helpers";
import { PRIORITY_COLOR } from "../lib/theme";
import type { CalendarEvent, EnergyLevel, Priority, Task, TaskStatus } from "../types";

function parseDueDate(due?: string): Date {
  if (due && /^\d{4}-\d{2}-\d{2}$/.test(due)) {
    const [y, m, d] = due.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date();
}

function formatDueDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseStartTime(startTime?: string): Date {
  const date = new Date();
  if (startTime && /^\d{1,2}:\d{2}$/.test(startTime)) {
    const [h, m] = startTime.split(":").map(Number);
    date.setHours(h, m, 0, 0);
    return date;
  }
  date.setHours(9, 0, 0, 0);
  return date;
}

function formatStartTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

const STATUS_OPTIONS: TaskStatus[] = ["Not started", "In progress", "Waiting", "Blocked", "Done", "Canceled"];
const PRIORITY_OPTIONS: Priority[] = ["High", "Medium", "Low"];
const ENERGY_OPTIONS: EnergyLevel[] = ["Low", "Medium", "High"];

type SpaceOption = {
  key: string;
  label: string;
  color: string;
  kind: "inbox" | "project" | "class";
  project: string;
  classId?: string;
};

function spaceKeyForTask(task: Task) {
  if (task.classId) return `class:${task.classId}`;
  if (!task.project || task.project === "Inbox") return "inbox";
  return `project:${task.project}`;
}

function asEventRef(event: CalendarEvent): CalendarEventRef {
  return event;
}

export function TaskDetailScreen() {
  const { workspace, theme, updateTasks, updateCalendar, updateSettings } = useLifeOS();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const taskId = parseTaskRouteId(route.params?.taskId);
  const task = taskId != null ? workspace.tasks.find((t) => t.id === taskId) : undefined;
  const [focusOpen, setFocusOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const places = usePlaces();
  const [showDuePicker, setShowDuePicker] = useState(false);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [scheduleDay, setScheduleDay] = useState(() => toDateKey(new Date()));
  const [scheduleStart, setScheduleStart] = useState("09:00");
  const [scheduleEnd, setScheduleEnd] = useState("09:45");
  const [showScheduleDayPicker, setShowScheduleDayPicker] = useState(false);
  const [showScheduleStartPicker, setShowScheduleStartPicker] = useState(false);
  const [showScheduleEndPicker, setShowScheduleEndPicker] = useState(false);
  const colorScheme = useColorScheme();
  const pickerTheme = colorScheme === "dark" ? "dark" : "light";
  const calendarRefs = useMemo(
    () => workspace.calendar.map(asEventRef),
    [workspace.calendar],
  );
  const linkedSessions = useMemo(
    () => (task ? eventsLinkedToTask(task, calendarRefs) : []),
    [task, calendarRefs],
  );

  const spaces = useMemo<SpaceOption[]>(() => {
    const projectSpaces = workspace.projects.map((project) => ({
      key: `project:${project.name}`,
      label: project.name,
      color: project.color || theme.accent,
      kind: "project" as const,
      project: project.name,
    }));
    const classSpaces = workspace.classes
      .filter((course) => !course.archived)
      .map((course) => ({
        key: `class:${course.id}`,
        label: course.code,
        color: course.color || theme.accent,
        kind: "class" as const,
        project: course.code,
        classId: course.id,
      }));
    return [
      { key: "inbox", label: "Inbox", color: theme.muted, kind: "inbox", project: "Inbox" },
      ...projectSpaces,
      ...classSpaces,
    ];
  }, [theme.accent, theme.muted, workspace.classes, workspace.projects]);

  if (taskId == null || !task) {
    return (
      <Page>
        <View style={styles.missing}><Text style={{ color: theme.muted }}>Task not found.</Text></View>
      </Page>
    );
  }

  const persist = (patch: Partial<typeof task>) => updateTasks(workspace.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
  const activeSpaceKey = spaceKeyForTask(task);
  const spaceOptions =
    activeSpaceKey.startsWith("project:") && !spaces.some((space) => space.key === activeSpaceKey)
      ? [
          ...spaces,
          {
            key: activeSpaceKey,
            label: task.project || "Space",
            color: task.color || theme.accent,
            kind: "project" as const,
            project: task.project || "Inbox",
          },
        ]
      : spaces;
  const activeSpace = spaceOptions.find((space) => space.key === activeSpaceKey);
  const spaceLabel = activeSpace?.label ?? task.project ?? "Inbox";
  const spaceColor = activeSpace?.color ?? task.color ?? theme.accent;

  const routeToSpace = (space: SpaceOption) => {
    if (space.kind === "inbox") {
      persist({ project: "Inbox", classId: undefined, color: theme.accent });
      return;
    }
    if (space.kind === "project") {
      persist({ project: space.project, classId: undefined, color: space.color });
      return;
    }
    persist({ project: space.project, classId: space.classId, color: space.color });
  };

  const beginSchedule = () => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(task.due ?? "") ? task.due! : toDateKey(new Date());
    const start = task.startTime || "09:00";
    setScheduleDay(day);
    setScheduleStart(start);
    setScheduleEnd(suggestedSessionEnd(start, task.focusMinutes));
    setScheduling(true);
  };

  const confirmSchedule = () => {
    if (!scheduleDay || !scheduleStart || !scheduleEnd || scheduleEnd <= scheduleStart) {
      Alert.alert("Check times", "End time must be after start time.");
      return;
    }
    Alert.alert(
      "Schedule session?",
      `Schedule “${task.title}” on ${scheduleDay} from ${scheduleStart} to ${scheduleEnd}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          onPress: () => {
            const session = buildScheduledSessionEvent({
              task,
              day: scheduleDay,
              start: scheduleStart,
              end: scheduleEnd,
            });
            const nextEvent: CalendarEvent = {
              ...session,
              color: session.color,
              source: "LifeOS",
            };
            void updateCalendar([...workspace.calendar, nextEvent]);
            if (!task.calendarEventId) {
              void updateTasks(
                workspace.tasks.map((item) =>
                  item.id === taskId ? { ...item, calendarEventId: session.id } : item,
                ),
              );
            }
            setScheduling(false);
          },
        },
      ],
    );
  };

  const unlinkSession = (eventId: string) => {
    Alert.alert("Unlink session?", "Keeps both the task and the calendar event.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Unlink",
        onPress: () => {
          void updateTasks(unlinkTaskFromEvent(workspace.tasks, taskId, eventId));
            void updateCalendar(
              workspace.calendar.map((event) =>
                event.id === eventId ? { ...event, linkedTaskId: undefined } : event,
              ),
            );
        },
      },
    ]);
  };

  const openLinkedEvent = (eventId: string) => {
    navigation.navigate("CalendarTab" as never, {
      screen: "CalendarMain",
      params: { openEventId: eventId },
    } as never);
  };

  const markDoneWithSessionChoice = (patch: Partial<Task>) => {
    const todayKey = toDateKey(new Date());
    const upcoming = futureLinkedSessions(task, calendarRefs, todayKey);
    if (!upcoming.length) {
      persist(patch);
      return;
    }
    Alert.alert(
      "Future sessions",
      `“${task.title}” has ${upcoming.length} future calendar session${upcoming.length === 1 ? "" : "s"}. Past sessions always stay.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Keep sessions",
          onPress: () => {
            persist(patch);
          },
        },
        {
          text: "Remove future",
          style: "destructive",
          onPress: () => {
            const applied = applyCompleteTaskSessionChoice({
              tasks: workspace.tasks,
              events: workspace.calendar,
              taskId,
              todayKey,
              choice: "removeFuture",
            });
            void updateCalendar(applied.events);
            void updateTasks(
              applied.tasks.map((item) => (item.id === taskId ? { ...item, ...patch } : item)),
            );
          },
        },
      ],
    );
  };

  const setStatus = (status: TaskStatus) => {
    const patch = { status, done: status === "Done", canceled: status === "Canceled" } as const;
    if (status === "Done" && !task.done) {
      markDoneWithSessionChoice(patch);
      return;
    }
    persist(patch);
  };

  const deleteTask = () => {
    const linked = linkedSessions;
    if (!linked.length) {
      Alert.alert("Delete task", `Delete “${task.title}”? This can't be undone.`, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void updateTasks(workspace.tasks.filter((t) => t.id !== taskId));
            navigation.goBack();
          },
        },
      ]);
      return;
    }
    Alert.alert(
      "Delete task?",
      `“${task.title}” has ${linked.length} linked calendar event${linked.length === 1 ? "" : "s"}. Choose what happens to those events.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Keep events",
          onPress: () => {
            const applied = applyDeleteTaskEventChoice({
              tasks: workspace.tasks,
              events: workspace.calendar,
              taskId,
              choice: "keep",
            });
            void updateCalendar(applied.events);
            void updateTasks(applied.tasks);
            navigation.goBack();
          },
        },
        {
          text: "Delete sessions",
          style: "destructive",
          onPress: () => {
            const applied = applyDeleteTaskEventChoice({
              tasks: workspace.tasks,
              events: workspace.calendar,
              taskId,
              choice: "deleteLinked",
            });
            void updateCalendar(applied.events);
            void updateTasks(applied.tasks);
            navigation.goBack();
          },
        },
      ],
    );
  };

  const toggleChecklistItem = (index: number) => {
    const progress = task.checklistProgress ?? (task.checklist ?? []).map(() => false);
    persist({ checklistProgress: progress.map((v, i) => (i === index ? !v : v)) });
  };

  const statusDoneOrCanceled = task.status === "Done" || task.status === "Canceled" || task.done || task.canceled;

  return (
    <Page edges={["top", "bottom"]}>
      <View style={styles.headRow}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <Feather name="chevron-left" size={22} color={theme.text} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable
          accessibilityLabel="Simple checklist"
          accessibilityRole="button"
          onPress={() => navigation.navigate("SimpleChecklist", { taskId: task.id })}
          style={styles.backButton}
        >
          <Feather name="check-circle" size={20} color={theme.accent} />
        </Pressable>
        <Pressable
          accessibilityLabel="Delete task"
          accessibilityRole="button"
          onPress={deleteTask}
          style={styles.backButton}
        >
          <Feather name="trash-2" size={19} color={theme.danger} />
        </Pressable>
      </View>

      {placing ? <PlaceSheet place={task.place} onPick={(place) => void persist({ place })} onClose={() => setPlacing(false)} /> : null}
      <ScrollView contentContainerStyle={[styles.screen, { paddingBottom: tabBarPad }]}>
        <TextInput
          value={task.title}
          onChangeText={(v) => persist({ title: v })}
          style={[styles.titleInput, { color: theme.text }]}
          multiline
          placeholder="Task title"
          placeholderTextColor={theme.muted}
        />
        <View style={styles.spaceLabelRow}>
          <View style={[styles.spaceDot, { backgroundColor: spaceColor }]} />
          <Text style={[styles.spaceLabel, { color: theme.muted }]}>{spaceLabel}</Text>
        </View>

        <View style={styles.row}>
          <ActionButton label="Set as Now" icon="target" quiet onPress={() => updateSettings({ ...workspace.settings, nowTaskId: task.id })} />
          <ActionButton label="Focus" icon="play" onPress={() => setFocusOpen(true)} />
          <ActionButton
            label="Enforce focus"
            icon="zap"
            quiet
            onPress={() =>
              navigation.navigate("NowTab" as never, {
                screen: "FocusEnforcerSetup",
                params: { taskId: task.id },
              } as never)
            }
          />
        </View>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Space</Text>
          <Text style={[styles.spaceHint, { color: theme.muted }]}>Route this task to a project or class.</Text>
          <View style={styles.chipWrap}>
            {spaceOptions.map((space) => {
              const active = space.key === activeSpaceKey;
              return (
                <Pressable
                  key={space.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Move to ${space.label}`}
                  onPress={() => routeToSpace(space)}
                  style={[
                    styles.chip,
                    styles.spaceChip,
                    {
                      borderColor: active ? space.color : theme.border,
                      backgroundColor: active ? `${space.color}22` : "transparent",
                    },
                  ]}
                >
                  <View style={[styles.spaceDot, { backgroundColor: space.color }]} />
                  <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>{space.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Status</Text>
          <View style={styles.chipWrap}>
            {STATUS_OPTIONS.map((status) => (
              <Pressable
                key={status}
                onPress={() => setStatus(status)}
                style={[styles.chip, { borderColor: task.status === status ? theme.accent : theme.border, backgroundColor: task.status === status ? theme.soft : "transparent" }]}
              >
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700" }}>{status}</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card>
          <View style={styles.priorityHeaderRow}>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Priority</Text>
            <View style={[styles.priorityDot, { backgroundColor: PRIORITY_COLOR[task.priority ?? "Medium"] }]} />
          </View>
          <SegmentedControl value={task.priority ?? "Medium"} onChange={(v) => persist({ priority: v })} options={PRIORITY_OPTIONS.map((p) => ({ key: p, label: p }))} />
        </Card>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Energy</Text>
          <SegmentedControl value={task.energy ?? "Medium"} onChange={(v) => persist({ energy: v })} options={ENERGY_OPTIONS.map((e) => ({ key: e, label: e }))} />
        </Card>

        <Card>
          <View style={styles.cardHeadRow}>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Due date</Text>
            {task.due ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear due date"
                onPress={() => {
                  setShowDuePicker(false);
                  persist({ due: undefined });
                }}
              >
                <Text style={[styles.clearText, { color: theme.muted }]}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          {Platform.OS === "ios" ? (
            <View style={styles.pickerRow}>
              <DateTimePicker
                value={parseDueDate(task.due)}
                mode="date"
                display="compact"
                themeVariant={pickerTheme}
                onChange={(_, date) => {
                  if (date) persist({ due: formatDueDate(date) });
                }}
              />
            </View>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Pick due date"
                onPress={() => setShowDuePicker(true)}
                style={[styles.pickerButton, { borderColor: theme.border }]}
              >
                <Feather name="calendar" size={16} color={theme.accent} />
                <Text style={{ color: task.due ? theme.text : theme.muted, fontSize: 15, fontWeight: "600" }}>
                  {task.due || "Pick a date"}
                </Text>
              </Pressable>
              {showDuePicker ? (
                <DateTimePicker
                  value={parseDueDate(task.due)}
                  mode="date"
                  display="default"
                  onChange={(event, date) => {
                    setShowDuePicker(false);
                    if (event.type !== "dismissed" && date) persist({ due: formatDueDate(date) });
                  }}
                />
              ) : null}
            </>
          )}
        </Card>

        <Card>
          <View style={styles.cardHeadRow}>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Start time</Text>
            {task.startTime ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear start time"
                onPress={() => {
                  setShowStartPicker(false);
                  persist({ startTime: undefined });
                }}
              >
                <Text style={[styles.clearText, { color: theme.muted }]}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          {Platform.OS === "ios" ? (
            <View style={styles.pickerRow}>
              <DateTimePicker
                value={parseStartTime(task.startTime)}
                mode="time"
                display="compact"
                minuteInterval={5}
                themeVariant={pickerTheme}
                onChange={(_, date) => {
                  if (date) persist({ startTime: formatStartTime(date) });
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
                <Text style={{ color: task.startTime ? theme.text : theme.muted, fontSize: 15, fontWeight: "600" }}>
                  {task.startTime || "Pick a time"}
                </Text>
              </Pressable>
              {showStartPicker ? (
                <DateTimePicker
                  value={parseStartTime(task.startTime)}
                  mode="time"
                  display="default"
                  minuteInterval={5}
                  onChange={(event, date) => {
                    setShowStartPicker(false);
                    if (event.type !== "dismissed" && date) persist({ startTime: formatStartTime(date) });
                  }}
                />
              ) : null}
            </>
          )}
        </Card>

        {Platform.OS === "ios" ? (
          <Card>
            <View style={styles.cardHeadRow}>
              <Text style={[styles.cardLabel, { color: theme.text }]}>Remind me at a place</Text>
              {task.place ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear place" onPress={() => persist({ place: undefined })}>
                  <Text style={[styles.clearText, { color: theme.muted }]}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable accessibilityRole="button" onPress={() => setPlacing(true)} style={[styles.pickerButton, { borderColor: theme.border }]}>
              <Feather name="map-pin" size={16} color={theme.accent} />
              <Text style={{ flex: 1, color: task.place ? theme.text : theme.muted, fontSize: 15, fontWeight: "600" }}>{task.place ? placeLabel(task.place) : "Pick a place"}</Text>
            </Pressable>
            {task.place && places && !findPlace(places, task.place.name) ? <Text style={{ color: theme.danger, fontSize: 14 }}>This won&apos;t buzz yet. Tap to say where {task.place.name} is.</Text> : null}
          </Card>
        ) : null}

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Focus minutes</Text>
          <TextInput
            value={String(task.focusMinutes ?? 30)}
            onChangeText={(v) => persist({ focusMinutes: Number(v.replace(/\D/g, "")) || 0 })}
            keyboardType="number-pad"
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          />
        </Card>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Notes</Text>
          <TextInput
            value={task.notes ?? ""}
            onChangeText={(v) => persist({ notes: v })}
            multiline
            placeholder="Context, links, or a next action…"
            placeholderTextColor={theme.muted}
            style={[styles.textarea, { color: theme.text, borderColor: theme.border }]}
          />
        </Card>

        <Card>
          <View style={styles.cardHeadRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={[styles.cardLabel, { color: theme.text }]}>Scheduled Sessions</Text>
              <Text style={[styles.spaceHint, { color: theme.muted }]}>
                Calendar time blocks linked to this task. Multiple sessions are fine.
              </Text>
            </View>
            {!statusDoneOrCanceled ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Schedule Time" onPress={beginSchedule}>
                <Text style={{ color: theme.accent, fontSize: 13, fontWeight: "800" }}>Schedule</Text>
              </Pressable>
            ) : null}
          </View>
          {linkedSessions.length ? (
            <View style={styles.sessionList}>
              {linkedSessions.map((session) => (
                <View
                  key={session.id}
                  style={[styles.sessionRow, { borderColor: theme.border, backgroundColor: theme.surface }]}
                >
                  <View style={[styles.sessionDot, { backgroundColor: session.color || theme.accent }]} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: "700" }} numberOfLines={1}>
                      {session.title}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>
                      {formatSessionRange(session)}
                    </Text>
                  </View>
                  <View style={styles.sessionActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Open calendar event"
                      onPress={() => openLinkedEvent(session.id)}
                      style={[styles.sessionBtn, { borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.text, fontSize: 11, fontWeight: "700" }}>Open</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Unlink session"
                      onPress={() => unlinkSession(session.id)}
                      style={[styles.sessionBtn, { borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700" }}>Unlink</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={[styles.spaceHint, { color: theme.muted, marginBottom: 0 }]}>
              No scheduled sessions yet. Use Schedule to put a work block on the calendar.
            </Text>
          )}
          {scheduling && !statusDoneOrCanceled ? (
            <View style={[styles.scheduleForm, { borderColor: theme.border, backgroundColor: theme.soft }]}>
              <Text style={[styles.cardLabel, { color: theme.text }]}>Schedule Time</Text>
              <Text style={[styles.spaceHint, { color: theme.muted }]}>
                Title prefills from the task · suggested length {task.focusMinutes ?? 45}m
              </Text>
              {Platform.OS === "ios" ? (
                <View style={styles.schedulePickers}>
                  <View style={styles.scheduleField}>
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>Date</Text>
                    <DateTimePicker
                      value={parseDueDate(scheduleDay)}
                      mode="date"
                      display="compact"
                      themeVariant={pickerTheme}
                      onChange={(_, date) => {
                        if (date) setScheduleDay(formatDueDate(date));
                      }}
                    />
                  </View>
                  <View style={styles.scheduleField}>
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>Start</Text>
                    <DateTimePicker
                      value={parseStartTime(scheduleStart)}
                      mode="time"
                      display="compact"
                      minuteInterval={5}
                      themeVariant={pickerTheme}
                      onChange={(_, date) => {
                        if (!date) return;
                        const next = formatStartTime(date);
                        setScheduleStart(next);
                        setScheduleEnd(suggestedSessionEnd(next, task.focusMinutes));
                      }}
                    />
                  </View>
                  <View style={styles.scheduleField}>
                    <Text style={[styles.fieldLabel, { color: theme.muted }]}>End</Text>
                    <DateTimePicker
                      value={parseStartTime(scheduleEnd)}
                      mode="time"
                      display="compact"
                      minuteInterval={5}
                      themeVariant={pickerTheme}
                      onChange={(_, date) => {
                        if (date) setScheduleEnd(formatStartTime(date));
                      }}
                    />
                  </View>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <Pressable
                    onPress={() => setShowScheduleDayPicker(true)}
                    style={[styles.pickerButton, { borderColor: theme.border }]}
                  >
                    <Feather name="calendar" size={16} color={theme.accent} />
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>{scheduleDay}</Text>
                  </Pressable>
                  {showScheduleDayPicker ? (
                    <DateTimePicker
                      value={parseDueDate(scheduleDay)}
                      mode="date"
                      display="default"
                      onChange={(event, date) => {
                        setShowScheduleDayPicker(false);
                        if (event.type !== "dismissed" && date) setScheduleDay(formatDueDate(date));
                      }}
                    />
                  ) : null}
                  <Pressable
                    onPress={() => setShowScheduleStartPicker(true)}
                    style={[styles.pickerButton, { borderColor: theme.border }]}
                  >
                    <Feather name="clock" size={16} color={theme.accent} />
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>Start {scheduleStart}</Text>
                  </Pressable>
                  {showScheduleStartPicker ? (
                    <DateTimePicker
                      value={parseStartTime(scheduleStart)}
                      mode="time"
                      display="default"
                      minuteInterval={5}
                      onChange={(event, date) => {
                        setShowScheduleStartPicker(false);
                        if (event.type !== "dismissed" && date) {
                          const next = formatStartTime(date);
                          setScheduleStart(next);
                          setScheduleEnd(suggestedSessionEnd(next, task.focusMinutes));
                        }
                      }}
                    />
                  ) : null}
                  <Pressable
                    onPress={() => setShowScheduleEndPicker(true)}
                    style={[styles.pickerButton, { borderColor: theme.border }]}
                  >
                    <Feather name="clock" size={16} color={theme.accent} />
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: "600" }}>End {scheduleEnd}</Text>
                  </Pressable>
                  {showScheduleEndPicker ? (
                    <DateTimePicker
                      value={parseStartTime(scheduleEnd)}
                      mode="time"
                      display="default"
                      minuteInterval={5}
                      onChange={(event, date) => {
                        setShowScheduleEndPicker(false);
                        if (event.type !== "dismissed" && date) setScheduleEnd(formatStartTime(date));
                      }}
                    />
                  ) : null}
                </View>
              )}
              <View style={styles.row}>
                <ActionButton label="Cancel" quiet onPress={() => setScheduling(false)} />
                <ActionButton
                  label="Confirm schedule"
                  icon="calendar"
                  onPress={confirmSchedule}
                />
              </View>
            </View>
          ) : null}
        </Card>

        <Card>
          <View style={styles.cardHeadRow}>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Checklist</Text>
            <Pressable onPress={() => persist({ checklist: [...(task.checklist ?? []), ""], checklistProgress: [...(task.checklistProgress ?? []), false] })}>
              <Feather name="plus" size={18} color={theme.accent} />
            </Pressable>
          </View>
          {(task.checklist ?? []).map((item, index) => (
            <View key={index} style={styles.checkRow}>
              <Pressable
                onPress={() => toggleChecklistItem(index)}
                style={[styles.checkBox, { borderColor: theme.border }, task.checklistProgress?.[index] && { backgroundColor: theme.accent, borderColor: theme.accent }]}
              >
                {task.checklistProgress?.[index] ? <Feather name="check" size={12} color={theme.surface} /> : null}
              </Pressable>
              <TextInput
                value={item}
                onChangeText={(v) => persist({ checklist: (task.checklist ?? []).map((c, i) => (i === index ? v : c)) })}
                style={[styles.checkInput, { color: theme.text }]}
                placeholder="Step"
                placeholderTextColor={theme.muted}
              />
            </View>
          ))}
        </Card>
      </ScrollView>
      <FocusModal visible={focusOpen} task={task} onClose={() => setFocusOpen(false)} />
    </Page>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, paddingTop: 4, paddingBottom: 28, gap: 14 },
  missing: { flex: 1, alignItems: "center", justifyContent: "center" },
  headRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 4,
    paddingBottom: 2,
    minHeight: 44,
  },
  backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  titleInput: { fontSize: 26, fontWeight: "700", lineHeight: 32 },
  spaceLabelRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -6 },
  spaceLabel: { fontSize: 13, fontWeight: "700" },
  spaceHint: { fontSize: 12, lineHeight: 17, marginBottom: 8, marginTop: -2 },
  spaceDot: { width: 8, height: 8, borderRadius: 4 },
  spaceChip: { flexDirection: "row", alignItems: "center", gap: 7 },
  row: { flexDirection: "row", gap: 10 },
  cardLabel: { fontSize: 13, fontWeight: "800", marginBottom: 4 },
  priorityHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  priorityDot: { width: 10, height: 10, borderRadius: 5 },
  cardHeadRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  pickerRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 },
  pickerButton: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  clearText: { fontSize: 13, fontWeight: "700", paddingVertical: 2 },
  textarea: { minHeight: 90, borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15, textAlignVertical: "top" },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  checkBox: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  checkInput: { flex: 1, fontSize: 14, paddingVertical: 4 },
  sessionList: { gap: 8, marginTop: 4 },
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderWidth: 1,
    borderRadius: 10,
  },
  sessionDot: { width: 10, height: 10, borderRadius: 5 },
  sessionActions: { flexDirection: "row", gap: 6 },
  sessionBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  scheduleForm: {
    marginTop: 12,
    padding: 12,
    borderWidth: 1,
    borderRadius: 12,
    gap: 10,
  },
  schedulePickers: { gap: 8 },
  scheduleField: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36 },
  fieldLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
});
