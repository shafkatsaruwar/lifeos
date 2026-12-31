import Feather from "@expo/vector-icons/Feather";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ActionButton, Eyebrow, IconButton, Page, Title } from "../components/UI";
import { TimesheetNowStrip } from "../components/TimesheetNowStrip";
import { ExecutiveStrip } from "../components/ExecutiveStrip";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { PlaceSheet } from "../components/PlaceSheet";
import { SearchModal } from "../components/SearchModal";
import { useLifeOS } from "../lib/LifeOSContext";
import { formatAmbientDuration, formatEventRange, getGreeting, taskIsOpen, toDateKey } from "../lib/helpers";
import { findPlace, placeLabel } from "../lib/placePlan";
import { placesNeedBuild, usePlaces } from "../lib/places";
import { useLayout } from "../lib/layout";
import { clockIn, clockOut, getActiveEntry } from "../lib/timeTracking";
import { FocusModal } from "../components/FocusModal";
import { TodayBriefSection } from "../components/TodayBriefSection";
import { buildNowGlance } from "../lib/nowGlance";
import { AmbientStartModal, AmbientWrapupModal, BreakModal } from "../components/AmbientModals";
import { RecordMemoryModal } from "../components/RecordMemoryModal";
import {
  buildCaptureCommands,
  filterCaptureCommands,
  isInstantCaptureShortcut,
  resolveCaptureAction,
} from "../lib/captureCommands";
import { createNotebook, createPage, primaryPageForNotebook } from "../lib/notebooks";
import { expandEventsInRange } from "../lib/recurrence";
import { breakLine, readWorkSpot, saveWorkSpot, shiftWindow } from "../lib/workSpot";
import { CAL_PERSONAL_ID, CAL_WORK_ID, findCalendar, isEventVisible } from "../lib/calendars";
import { agendaLines, findMovable, finishTask, movableLabel, moveItem, whenText, type Movable } from "../lib/quickActions";
import { findByName, findNotebooks, parseQuickCommand, type When } from "../lib/quickCommand";
import { executeKeptCommand } from "../lib/kept/shared";
import { loadKeptHub, saveKeptHub } from "../lib/kept/store";
import { resolveNotificationPrefs } from "../lib/notifications/prefs";
import { isSpeechRecognitionAvailable, startDictation } from "../lib/speechRecognition";
import {
  captureAddWorkDeliverable,
  captureAddWorkMeeting,
  captureAddWorkProject,
  captureAddWorkTask,
  mergeCalendarWithWorkMeetings,
} from "../lib/workos";
import type { CalendarEvent, Notebook, Project, Task } from "../types";

const IS_IPHONE = Platform.OS === "ios" && !Platform.isPad;

export function NowScreen() {
  const {
    user,
    workspace,
    theme,
    updateSettings,
    updateTasks,
    updateCalendar,
    updateProjects,
    updateWork,
    updateTimeTracking,
    upsertNotebookPage,
    updateNotebookHub,
  } = useLifeOS();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { isTablet } = useLayout();
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const places = usePlaces();
  /** A task that needs to be told where its place is. */
  const [placing, setPlacing] = useState<{ id: number; place: NonNullable<Task["place"]> } | null>(null);
  const [focusOpen, setFocusOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [ambientWrapupOpen, setAmbientWrapupOpen] = useState(false);
  const [ambientStartOpen, setAmbientStartOpen] = useState(false);
  const [breakOpen, setBreakOpen] = useState(false);
  const [captureInput, setCaptureInput] = useState("");
  const [captureFocused, setCaptureFocused] = useState(false);
  const captureBlurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [listening, setListening] = useState(false);
  const stopListening = useRef<(() => void) | null>(null);
  const calendarRef = useRef(workspace.calendar);
  calendarRef.current = workspace.calendar;
  const tasksRef = useRef(workspace.tasks);
  tasksRef.current = workspace.tasks;

  const openTimesheet = () =>
    navigation.navigate("WorkTab", { screen: "WorkDashboard", params: { openTimesheet: true } });

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(
    () => () => {
      if (captureBlurTimer.current) clearTimeout(captureBlurTimer.current);
      stopListening.current?.();
    },
    [],
  );

  useEffect(() => {
    if (!route.params?.openFocus) return;
    const focusTask =
      workspace.tasks.find((t) => t.focusSessionRunning && taskIsOpen(t)) ||
      workspace.tasks.find((t) => t.focusSessionStarted && taskIsOpen(t) && (t.focusRemainingSeconds ?? 0) > 0);
    if (focusTask) {
      if (workspace.settings.nowTaskId !== focusTask.id) {
        void updateSettings({ ...workspace.settings, nowTaskId: focusTask.id });
      }
      setFocusOpen(true);
    }
    navigation.setParams?.({ openFocus: undefined });
  }, [route.params?.openFocus, workspace.tasks]);

  const current = workspace.tasks.find((task) => task.id === workspace.settings.nowTaskId && taskIsOpen(task));
  const focusTask =
    current ||
    workspace.tasks.find((t) => t.focusSessionRunning && taskIsOpen(t)) ||
    workspace.tasks.find((t) => t.focusSessionStarted && taskIsOpen(t) && (t.focusRemainingSeconds ?? 0) > 0);

  const showCaptureCommands = workspace.settings.showCaptureCommands !== false;
  const enableWorkOS = workspace.settings.enableWorkOS !== false;
  const enableStudyAbroad = workspace.settings.enableStudyAbroad !== false;
  const commands = useMemo(
    () => buildCaptureCommands({ enableWorkOS, enableStudyAbroad }),
    [enableWorkOS, enableStudyAbroad],
  );
  const captureQuery = captureInput.startsWith("/") ? captureInput.trim().toLowerCase() : "";
  const filteredCommands = useMemo(() => {
    if (!captureQuery) return showCaptureCommands && captureFocused ? commands : [];
    return filterCaptureCommands(commands, captureQuery);
  }, [captureQuery, captureFocused, commands, showCaptureCommands]);
  const showSuggestions =
    filteredCommands.length > 0 && (captureFocused || Boolean(captureQuery));

  const finishCaptureCommand = () => {
    if (captureBlurTimer.current) clearTimeout(captureBlurTimer.current);
    setCaptureInput("");
    setCaptureFocused(false);
  };

  const newInboxTask = (id: number, title: string, minor?: boolean): Task => ({
    id,
    title: title.trim() || "New task",
    project: "Inbox",
    priority: minor ? "Low" : "Medium",
    focusMinutes: minor ? 5 : workspace.settings.defaultFocusMinutes ?? 30,
    energy: minor ? "Low" : workspace.settings.defaultEnergy ?? "Medium",
    status: "Not started",
    checklist: [],
    checklistProgress: [],
  });

  const addCapturedTask = (title: string, minor?: boolean) => {
    const id = Date.now();
    const task = newInboxTask(id, title, minor);
    void updateTasks([...workspace.tasks, task]);
    if (!workspace.settings.nowTaskId) {
      void updateSettings({ ...workspace.settings, nowTaskId: id });
    }
  };

  const addCapturedAssignment = (title: string) => {
    const activeClasses = workspace.classes.filter((course) => !course.archived);
    if (!activeClasses.length) {
      Alert.alert("Add a course first", "Assignments need a course in School OS.");
      navigation.navigate("SchoolTab", { screen: "AcademicCreate", params: { kind: "course" } });
      return;
    }
    const course = activeClasses[0];
    void updateTasks([
      ...workspace.tasks,
      {
        id: Date.now(),
        title: title.trim() || "New assignment",
        classId: course.id,
        project: "Inbox",
        color: course.color ?? theme.accent,
        due: toDateKey(new Date()),
        priority: "Medium",
        academicType: "Assignment",
        focusMinutes: workspace.settings.defaultFocusMinutes ?? 45,
        energy: workspace.settings.defaultEnergy ?? "Medium",
        status: "Not started",
        checklist: [],
        checklistProgress: [],
      },
    ]);
  };

  const runCaptureCommand = (raw: string) => {
    const action = resolveCaptureAction(raw, { enableWorkOS, enableStudyAbroad });
    if (action.type === "none") return false;
    if (action.type === "insertPrefix") {
      setCaptureInput(action.text);
      return true;
    }
    if (action.type === "workDisabled") {
      Alert.alert("Work OS off", "Enable Work OS in Settings to use /w work commands.");
      finishCaptureCommand();
      return true;
    }
    if (action.type === "studyAbroadWebOnly") {
      Alert.alert("Study Abroad", "Study Abroad capture commands are available on the LifeOS web app.");
      finishCaptureCommand();
      return true;
    }
    if (action.type === "instant") {
      switch (action.command) {
        case "clock": {
          const active = getActiveEntry(workspace.timeTracking);
          if (active) void updateTimeTracking(clockOut(workspace.timeTracking));
          else {
            void updateTimeTracking(
              clockIn(workspace.timeTracking, {
                clientName: workspace.timeTracking.defaultClientName,
                title: current?.title || "Work session",
              }),
            );
          }
          break;
        }
        case "timesheet":
          openTimesheet();
          break;
        case "focus":
          if (focusTask) setFocusOpen(true);
          break;
        case "break":
          setBreakOpen(true);
          break;
        case "ambient":
          setAmbientStartOpen(true);
          break;
        case "spaces":
          navigation.navigate("LifeTab", { screen: "ProjectsDirectory" });
          break;
        case "executive":
          navigation.navigate("ExecutiveHome");
          break;
      }
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addTask") {
      addCapturedTask(action.title, action.minor);
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addAssignment") {
      addCapturedAssignment(action.title);
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addProject") {
      const name = action.name.trim() || "New project";
      if (workspace.projects.some((p) => p.name === name)) {
        Alert.alert("Name taken", "Another project already uses that name.");
      } else {
        const project: Project = {
          name,
          color: workspace.projects.length % 2 === 0 ? "#625af6" : "#4b8bdc",
          kind: "finishable",
        };
        void updateProjects([...workspace.projects, project]);
      }
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addNote") {
      const notebook = createNotebook(action.title.trim() || "Untitled note", {
        context: { type: "personal", label: "Personal" },
      });
      const page = createPage(notebook.id, 0, "ruled");
      void updateNotebookHub({
        ...workspace.notebookHub,
        notebooks: [notebook, ...workspace.notebookHub.notebooks],
      }).then(() => upsertNotebookPage(page));
      finishCaptureCommand();
      navigation.navigate("LibraryTab", {
        screen: "PageCanvas",
        params: { notebookId: notebook.id, pageId: page.id },
      });
      return true;
    }
    if (action.type === "addWorkTask") {
      void updateWork(captureAddWorkTask(workspace.work, action.title));
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addWorkProject") {
      void updateWork(captureAddWorkProject(workspace.work, action.name));
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addWorkDeliverable") {
      void updateWork(captureAddWorkDeliverable(workspace.work, action.title));
      finishCaptureCommand();
      return true;
    }
    if (action.type === "addWorkMeeting") {
      void updateWork(captureAddWorkMeeting(workspace.work, action.title));
      finishCaptureCommand();
      return true;
    }
    return false;
  };

  const openNotebook = (notebook: Notebook) => {
    const page = primaryPageForNotebook(workspace.notebookPages, notebook.id);
    navigation.navigate(
      "LibraryTab",
      page
        ? { screen: "PageCanvas", params: { notebookId: notebook.id, pageId: page.id } }
        : { screen: "NotebookDetail", params: { notebookId: notebook.id } },
    );
  };

  const pickOne = <T,>(items: T[], label: (item: T) => string, run: (item: T) => void) => {
    if (items.length === 1) return run(items[0]);
    Alert.alert("Which one?", undefined, [
      ...items.slice(0, 6).map((item) => ({ text: label(item), onPress: () => run(item) })),
      { text: "Cancel", style: "cancel" as const },
    ]);
  };

  const finishNamed = (task: Task) => {
    void updateTasks(finishTask(tasksRef.current, task.id));
    Alert.alert("Done", task.title, [
      {
        text: "Undo",
        onPress: () => void updateTasks(tasksRef.current.map((item) => (item.id === task.id ? task : item))),
      },
      { text: "OK", style: "cancel" },
    ]);
  };

  const moveNamed = (item: Movable<CalendarEvent, Task>, to: When) => {
    const result = moveItem(
      item,
      to,
      { calendar: calendarRef.current, tasks: tasksRef.current },
      { subscriptionIds: (workspace.settings.icalSubscriptions ?? []).map((feed) => feed.id) },
    );
    if (!result.ok) {
      Alert.alert("Not moved", result.message);
      return;
    }
    const save = (next: { calendar: CalendarEvent[]; tasks: Task[] }) =>
      void (item.kind === "event" ? updateCalendar(next.calendar) : updateTasks(next.tasks));
    save(result);
    Alert.alert("Moved", [item.title, result.when, result.note].filter(Boolean).join("\n"), [
      { text: "Undo", onPress: () => save(result.undo({ calendar: calendarRef.current, tasks: tasksRef.current })) },
      { text: "OK", style: "cancel" },
    ]);
  };

  const runKept = async (command: { type: "keep"; name: string; location: string } | { type: "locate"; name: string }) => {
    try {
      const hub = await loadKeptHub(user.uid);
      if (command.type === "locate") {
        const found = executeKeptCommand(hub, { kind: "FIND", query: command.name }, { includePrivate: true });
        if (!found.ok) Alert.alert("Not in Kept", `I don’t know where “${command.name}” is. Tell me with “my ${command.name} is in the drawer”.`);
        else Alert.alert("Kept", (found.items ?? []).map((item) => `${item.name}: ${item.location}`).join("\n"));
        return;
      }
      const saved = executeKeptCommand(hub, { kind: "SAVE", name: command.name, location: command.location }, { includePrivate: true });
      if (!saved.ok) {
        Alert.alert("Kept", saved.message);
        return;
      }
      await saveKeptHub(user.uid, saved.hub);
      Alert.alert("Saved in Kept", `${command.name}: ${command.location}`, [
        { text: "Undo", onPress: () => void saveKeptHub(user.uid, hub).catch(() => Alert.alert("Kept", "Couldn’t undo. Check your connection.")) },
        { text: "OK", style: "cancel" },
      ]);
    } catch {
      Alert.alert("Kept", "Couldn’t reach Kept. Check your connection and try again.");
    }
  };

  const showExamples = () =>
    Alert.alert(
      "Things you can say",
      [
        "Add lunch at noon on Friday",
        "Remind me to call Mom tomorrow at 5pm",
        "Remind me to clock in when I get to work",
        "What’s on Wednesday?",
        "Done with laundry",
        "Move lunch to Thursday at 1pm",
        "Levi’s, lunch 5:30-6, break 7-7:20",
        "My passport is in the top drawer",
        "Where’s my passport?",
        "Open notebook chem 204",
      ].join("\n\n"),
    );

  /** Plain-English commands. Returns false when the text isn't one. */
  const runQuickCommand = (raw: string) => {
    const command = parseQuickCommand(raw);
    if (!command) return false;
    if (command.type === "incomplete") {
      // Leave the text in the box so it can be finished.
      Alert.alert("Almost", command.message);
      return true;
    }
    if (command.type === "openNotebook") {
      const matches = findNotebooks(workspace.notebookHub.notebooks, command.name);
      if (!matches.length) {
        Alert.alert("No notebook found", `Nothing in your Library matches “${command.name}”.`);
        return true;
      }
      finishCaptureCommand();
      pickOne(matches, (notebook) => notebook.name, openNotebook);
      return true;
    }
    if (command.type === "agenda") {
      const events = enableWorkOS ? mergeCalendarWithWorkMeetings(workspace.calendar, workspace.work) : workspace.calendar;
      const lines = agendaLines(events.filter((event) => isEventVisible(event, workspace.calendars)), workspace.tasks, command.day);
      finishCaptureCommand();
      Alert.alert(whenText(command.day), lines.length ? lines.join("\n") : "Nothing planned.", [
        { text: "Open calendar", onPress: () => navigation.navigate("CalendarTab") },
        { text: "OK", style: "cancel" },
      ]);
      return true;
    }
    if (command.type === "finish") {
      const matches = findByName(workspace.tasks.filter(taskIsOpen), (task) => task.title, command.name);
      if (!matches.length) {
        Alert.alert("No task found", `No open task matches “${command.name}”.`);
        return true;
      }
      finishCaptureCommand();
      pickOne(matches, (task) => task.title, finishNamed);
      return true;
    }
    if (command.type === "move") {
      const matches = findMovable(workspace.calendar, workspace.tasks, command.name);
      if (!matches.length) {
        Alert.alert("Nothing to move", `No upcoming event or open task matches “${command.name}”.`);
        return true;
      }
      finishCaptureCommand();
      pickOne(matches, movableLabel, (item) => moveNamed(item, command.to));
      return true;
    }
    if (command.type === "workSpot") {
      const day = toDateKey(new Date());
      const slip = readWorkSpot(command.text, shiftWindow(expandEventsInRange(workspace.calendar, day, day), day));
      const saved = saveWorkSpot(workspace.calendar, day, slip, { color: findCalendar(workspace.calendars, CAL_WORK_ID)?.color ?? "#3B82F6", id: String(Date.now()) });
      void updateCalendar(saved.calendar);
      finishCaptureCommand();
      Alert.alert(slip.spot || "On your calendar", slip.breaks.map(breakLine).join("\n"), [
        { text: "Undo", onPress: () => void updateCalendar(saved.undo(calendarRef.current)) },
        { text: "OK", style: "cancel" },
      ]);
      return true;
    }
    if (command.type === "keep" || command.type === "locate") {
      finishCaptureCommand();
      void runKept(command);
      return true;
    }
    if (command.type === "remind" && command.place) {
      const place = { ...command.place, name: findPlace(places ?? [], command.place.name)?.name ?? command.place.name };
      const id = Date.now();
      void updateTasks([...workspace.tasks, { ...newInboxTask(id, command.title), place }]);
      finishCaptureCommand();
      if (Platform.OS !== "ios" || placesNeedBuild() || !findPlace(places ?? [], place.name)) {
        setPlacing({ id, place });
        return true;
      }
      const prefs = resolveNotificationPrefs(workspace.settings);
      Alert.alert("Added to your tasks", [command.title, placeLabel(place), prefs.enabled && prefs.tasks ? null : "Reminder alerts are off in Settings, so this won’t buzz."].filter(Boolean).join("\n"), [
        { text: "Undo", onPress: () => void updateTasks(tasksRef.current.filter((item) => item.id !== id)) },
        { text: "OK", style: "cancel" },
      ]);
      return true;
    }
    if (command.type === "remind") {
      const id = Date.now();
      const task: Task = { ...newInboxTask(id, command.title), due: command.due, startTime: command.startTime };
      void updateTasks([...workspace.tasks, task]);
      finishCaptureCommand();
      const prefs = resolveNotificationPrefs(workspace.settings);
      const buzzes = prefs.enabled && (prefs.tasks || prefs.dueDates) && prefs.leads.includes("exact");
      const note = !command.due
        ? "No day set, so it’s just on your list."
        : buzzes
          ? null
          : "Reminder alerts are off in Settings, so this won’t buzz.";
      Alert.alert("Added to your tasks", [task.title, command.due && whenText(command.due, command.startTime), note].filter(Boolean).join("\n"), [
        { text: "Undo", onPress: () => void updateTasks(tasksRef.current.filter((item) => item.id !== id)) },
        { text: "OK", style: "cancel" },
      ]);
      return true;
    }
    const calendar = findCalendar(workspace.calendars, CAL_PERSONAL_ID) ?? workspace.calendars[0];
    const event: CalendarEvent = {
      id: `lifeos-${Date.now()}`,
      title: command.title,
      start: command.start,
      end: command.end,
      source: "LifeOS",
      calendarId: calendar?.id ?? CAL_PERSONAL_ID,
      color: calendar?.color,
    };
    void updateCalendar([...workspace.calendar, event]);
    finishCaptureCommand();
    const day = new Date(event.start).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
    Alert.alert("Added to your calendar", `${event.title}\n${day}\n${formatEventRange(event)}`, [
      { text: "Undo", onPress: () => void updateCalendar(calendarRef.current.filter((item) => item.id !== event.id)) },
      { text: "OK", style: "cancel" },
    ]);
    return true;
  };

  /** Tap to talk, tap again to run it. Anything that isn't a command stays in the box. */
  const toggleListening = async () => {
    if (listening) {
      stopListening.current?.();
      stopListening.current = null;
      setListening(false);
      runQuickCommand(captureInput);
      return;
    }
    let heard = "";
    setCaptureInput("");
    setListening(true);
    stopListening.current = await startDictation({
      onEnd: () => {
        stopListening.current?.();
        stopListening.current = null;
        setListening(false);
      },
      onResult: (spoken, isFinal) => {
        const next = `${heard} ${spoken}`.trim();
        setCaptureInput(next);
        if (isFinal) heard = next;
      },
      onError: (message) => {
        setListening(false);
        if (message === "not-allowed") Alert.alert("Microphone needed", "Allow speech recognition in Settings to talk to LifeOS.");
        else if (message !== "no-speech") Alert.alert("Couldn’t hear that", "Try again, or type it in.");
      },
    });
  };

  const handleCaptureFocus = () => {
    if (captureBlurTimer.current) clearTimeout(captureBlurTimer.current);
    setCaptureFocused(true);
  };

  const handleCaptureBlur = () => {
    captureBlurTimer.current = setTimeout(() => setCaptureFocused(false), 160);
  };

  const greeting = getGreeting(new Date(), workspace.settings.preferredName || "there");
  const ambient = workspace.settings.ambientActivity;
  const glance = useMemo(
    () =>
      buildNowGlance({
        tasks: workspace.tasks,
        calendar: workspace.calendar,
        habits: workspace.life.habits,
        settings: workspace.settings,
        memories: workspace.settings.dayMemories,
      }),
    [workspace.tasks, workspace.calendar, workspace.life.habits, workspace.settings],
  );

  const shell = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
  };

  return (
    <Page>
      {placing ? <PlaceSheet place={placing.place} onPick={(place) => void updateTasks(tasksRef.current.map((item) => (item.id === placing.id ? { ...item, place } : item)))} onClose={() => setPlacing(null)} /> : null}
      <ScrollView contentContainerStyle={[styles.screen, { paddingBottom: tabBarPad }]}>
        <View style={styles.headerRow}>
          <View style={styles.grow}>
            <Eyebrow>ONE THING, ON PURPOSE</Eyebrow>
            <Title>{greeting}</Title>
          </View>
          <IconButton icon="search" label="Search LifeOS" onPress={() => setSearchOpen(true)} />
          {IS_IPHONE ? null : <IconButton icon="settings" label="Settings" onPress={() => navigation.navigate("Settings")} />}
        </View>
        <Text style={[styles.lede, { color: theme.muted }]}>
          One thing in front of you. The rest of the house is a glance away.
        </Text>

        {!ambient ? (
          <View style={styles.captureWrap}>
            <View style={[styles.captureBar, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Feather name="terminal" size={16} color={theme.accent} />
              <TextInput
                value={captureInput}
                onChangeText={setCaptureInput}
                placeholder={listening ? "Listening… tap the square when you’re done" : "Tell LifeOS what to do, or type /"}
                placeholderTextColor={theme.muted}
                returnKeyType="go"
                onFocus={handleCaptureFocus}
                onBlur={handleCaptureBlur}
                onSubmitEditing={() => {
                  if (runCaptureCommand(captureInput) || runQuickCommand(captureInput)) return;
                  if (captureInput.trim()) {
                    addCapturedTask(captureInput.trim());
                    finishCaptureCommand();
                  }
                }}
                style={[styles.captureInput, { color: theme.text }]}
              />
              {isSpeechRecognitionAvailable() ? (
                <Pressable
                  onPress={() => void toggleListening()}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={listening ? "Stop and run command" : "Speak a command"}
                >
                  <Feather name={listening ? "square" : "mic"} size={18} color={listening ? theme.danger : theme.accent} />
                </Pressable>
              ) : null}
            </View>
            <Pressable onPress={showExamples} hitSlop={6} accessibilityRole="button">
              <Text style={[styles.captureHint, { color: theme.muted }]}>
                Try “what’s on Wednesday?” <Text style={{ color: theme.accent }}>See all</Text>
              </Text>
            </Pressable>
            <Text style={[styles.captureHint, { color: theme.muted }]}>
              /t · /tm · /asg · /break · /focus · /clock
              {enableWorkOS ? " · /w task" : ""}
            </Text>
            {showSuggestions ? (
              <View style={[styles.captureSuggestions, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                {filteredCommands.map((cmd) => (
                  <Pressable
                    key={cmd.shortcut}
                    onPress={() => {
                      if (isInstantCaptureShortcut(cmd.shortcut)) {
                        runCaptureCommand(cmd.shortcut);
                      } else {
                        setCaptureInput(`${cmd.shortcut} `);
                        handleCaptureFocus();
                      }
                    }}
                    style={({ pressed }) => [styles.captureSuggestionRow, pressed && { opacity: 0.65 }]}
                  >
                    <Text style={[styles.captureShortcut, { color: theme.accent }]}>{cmd.shortcut}</Text>
                    <Text style={[styles.captureDesc, { color: theme.muted }]} numberOfLines={1}>
                      {cmd.desc}
                    </Text>
                  </Pressable>
                ))}
                {showCaptureCommands ? (
                  <Pressable
                    onPress={() => void updateSettings({ ...workspace.settings, showCaptureCommands: false })}
                    style={styles.captureDismiss}
                  >
                    <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700" }}>Hide command hints</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* iPhone has its own Executive tab; on iPad this row is the way in. */}
        {IS_IPHONE ? null : <ExecutiveStrip />}

        <TimesheetNowStrip
          theme={theme}
          on={workspace.settings.showTimesheet}
          timeTracking={workspace.timeTracking}
          workTitle={current?.title}
          onChange={(next) => void updateTimeTracking(next)}
          onOpenTimesheet={openTimesheet}
        />

        {ambient ? (
          <Pressable
            onPress={() => setAmbientWrapupOpen(true)}
            style={[styles.ambientStrip, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Feather name="clock" size={16} color={theme.accent} />
            <View style={styles.grow}>
              <Text style={[styles.ambientTitle, { color: theme.text }]}>{ambient.title}</Text>
              <Text style={[styles.ambientMeta, { color: theme.muted }]}>
                {formatAmbientDuration(now - new Date(ambient.startedAt).getTime())} so far
              </Text>
            </View>
            <Feather name="arrow-right" size={16} color={theme.muted} />
          </Pressable>
        ) : null}

        <View style={[styles.block, shell]}>
          <View style={styles.nowHead}>
            <View style={styles.grow}>
              <Text style={[styles.kicker, { color: theme.muted }]}>NOW</Text>
              {current ? (
                <>
                  <Text style={[styles.nowTitle, { color: theme.text }]}>{current.title}</Text>
                  <Text style={[styles.nowMeta, { color: theme.muted }]}>
                    {current.project || "Personal"} · {current.focusMinutes ?? 25} min
                  </Text>
                </>
              ) : (
                <>
                  <Text style={[styles.nowTitle, { color: theme.text }]}>Nothing claiming you</Text>
                  <Text style={[styles.nowMeta, { color: theme.muted }]}>
                    Pick a next choice when you’re ready.
                  </Text>
                </>
              )}
            </View>
            {current ? (
              <Pressable onPress={() => updateSettings({ ...workspace.settings, nowTaskId: null })} hitSlop={8}>
                <Text style={{ color: theme.accent, fontWeight: "800", fontSize: 12 }}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          {current ? (
            <View style={[styles.nowActions, { borderTopColor: theme.border }]}>
              <ActionButton label="Focus" icon="target" onPress={() => setFocusOpen(true)} />
              <ActionButton
                label="Open"
                icon="external-link"
                quiet
                onPress={() => navigation.navigate("TaskDetail", { taskId: current.id })}
              />
              <ActionButton
                label="Done"
                icon="check"
                quiet
                onPress={() => {
                  updateTasks(
                    workspace.tasks.map((task) =>
                      task.id === current.id
                        ? { ...task, done: true, completedAt: new Date().toISOString(), status: "Done" }
                        : task,
                    ),
                  );
                  updateSettings({ ...workspace.settings, nowTaskId: null });
                }}
              />
            </View>
          ) : null}
          <TodayBriefSection variant="inset" onOpenFocus={() => setFocusOpen(true)} />
        </View>

        <View style={[styles.block, shell]}>
          <View style={[styles.weekHead, { borderBottomColor: theme.border }]}>
            <View style={styles.grow}>
              <Text style={[styles.kicker, { color: theme.muted }]}>THIS WEEK · {glance.rangeLabel}</Text>
              <Text style={[styles.weekLine, { color: theme.text }]}>{glance.line}</Text>
            </View>
            <View style={styles.percentWrap}>
              <Text style={[styles.percent, { color: theme.text }]}>{glance.percent}%</Text>
              <Text style={[styles.percentHint, { color: theme.muted }]}>kept</Text>
            </View>
          </View>
          <View style={styles.grid}>
            <Tile
              title="Tasks"
              count={glance.tasksOpen === 1 ? "1 open" : `${glance.tasksOpen} open`}
              borderColor={theme.border}
              textColor={theme.text}
              mutedColor={theme.muted}
              onPress={() => navigation.navigate("TasksTab")}
            />
            <Tile
              title="Habits"
              count={
                glance.habitsTotal
                  ? `${glance.habitsKept} of ${glance.habitsTotal} kept`
                  : "none yet"
              }
              borderColor={theme.border}
              textColor={theme.text}
              mutedColor={theme.muted}
              lastCol
              onPress={() =>
                navigation.navigate("LifeTab", {
                  screen: "HubCollection",
                  params: { scope: "life", collection: "habits" },
                })
              }
            />
            <Tile
              title="Calendar"
              count={glance.nextEventLabel}
              borderColor={theme.border}
              textColor={theme.text}
              mutedColor={theme.muted}
              lastRow
              onPress={() => navigation.navigate("CalendarTab")}
            />
            <Tile
              title="Memories"
              count={
                glance.memoriesToday === 0
                  ? "none yet today"
                  : glance.memoriesToday === 1
                    ? "1 today"
                    : `${glance.memoriesToday} today`
              }
              borderColor={theme.border}
              textColor={theme.text}
              mutedColor={theme.muted}
              lastCol
              lastRow
              onPress={() => setMemoryOpen(true)}
            />
          </View>
        </View>
      </ScrollView>

      {focusTask ? <FocusModal visible={focusOpen} task={focusTask} onClose={() => setFocusOpen(false)} /> : null}
      <SearchModal visible={searchOpen} onClose={() => setSearchOpen(false)} />
      <RecordMemoryModal visible={memoryOpen} onClose={() => setMemoryOpen(false)} />
      <AmbientWrapupModal
        visible={ambientWrapupOpen}
        activity={ambient ?? null}
        onClose={() => setAmbientWrapupOpen(false)}
      />
      <AmbientStartModal visible={ambientStartOpen} onClose={() => setAmbientStartOpen(false)} />
      <BreakModal visible={breakOpen} onClose={() => setBreakOpen(false)} />
    </Page>
  );
}

function Tile({
  title,
  count,
  onPress,
  borderColor,
  textColor,
  mutedColor,
  lastCol,
  lastRow,
}: {
  title: string;
  count: string;
  onPress: () => void;
  borderColor: string;
  textColor: string;
  mutedColor: string;
  lastCol?: boolean;
  lastRow?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          borderRightColor: borderColor,
          borderBottomColor: borderColor,
          borderRightWidth: lastCol ? 0 : StyleSheet.hairlineWidth,
          borderBottomWidth: lastRow ? 0 : StyleSheet.hairlineWidth,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <Text style={[styles.tileTitle, { color: textColor }]}>{title}</Text>
      <Text style={[styles.tileCount, { color: mutedColor }]} numberOfLines={2}>
        {count}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  screen: { padding: 20, paddingBottom: 36, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  lede: { fontSize: 13, lineHeight: 18, marginTop: -6 },
  captureWrap: { gap: 6 },
  captureBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  captureInput: { flex: 1, fontSize: 14, minHeight: 28, padding: 0 },
  captureHint: { fontSize: 11, fontWeight: "600", paddingHorizontal: 4 },
  captureSuggestions: {
    borderWidth: 1,
    borderRadius: 14,
    overflow: "hidden",
  },
  captureSuggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(15,23,42,0.08)",
  },
  captureShortcut: { fontSize: 13, fontWeight: "800", minWidth: 72 },
  captureDesc: { flex: 1, fontSize: 12, fontWeight: "600" },
  captureDismiss: { paddingHorizontal: 14, paddingVertical: 10, alignItems: "center" },
  block: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  weekHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  kicker: { fontSize: 10, fontWeight: "800", letterSpacing: 0.7 },
  weekLine: { fontSize: 14, fontWeight: "600", marginTop: 5 },
  percentWrap: { alignItems: "flex-end" },
  percent: { fontSize: 22, fontWeight: "800", lineHeight: 24 },
  percentHint: { fontSize: 10, fontWeight: "700", marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  tile: { width: "50%", paddingHorizontal: 14, paddingVertical: 12, minHeight: 72 },
  tileTitle: { fontSize: 13, fontWeight: "800" },
  tileCount: { fontSize: 12, marginTop: 3, lineHeight: 16 },
  nowHead: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 14 },
  nowTitle: { fontSize: 20, fontWeight: "800", marginTop: 6, lineHeight: 24 },
  nowMeta: { fontSize: 13, marginTop: 3, lineHeight: 18 },
  nowActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
  ambientStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  ambientTitle: { fontSize: 15, fontWeight: "800" },
  ambientMeta: { fontSize: 12, marginTop: 2 },
});
