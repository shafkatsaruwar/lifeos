import Feather from "@expo/vector-icons/Feather";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { StatusBar } from "expo-status-bar";
import { useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutRectangle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnchoredPopover } from "../components/AnchoredPopover";
import { HouseLetter } from "../components/HouseLetter";
import { PlanTomorrowModal } from "../components/PlanTomorrowModal";
import { useLifeOS } from "../lib/LifeOSContext";
import { isHabitDone } from "../lib/habits";
import { getGreeting, taskIsOpen, toDateKey } from "../lib/helpers";
import { houseColors, houseLetter, houseLine, partOfDay, skyName, useMinute, type HouseColors, type LetterLink } from "../lib/house";
import { GLOW, MOON, STARS, SUN, type RoomKey } from "../lib/houseArt";
import { HOUSE_ART } from "../lib/sceneArt";
import { useStrip } from "../lib/useStrip";
import { useLayout } from "../lib/layout";
import { collectLifeDaySignals } from "../lib/lifeDaySignals";
import { buildInbox } from "../lib/notifications";
import { createNotebook, createPage } from "../lib/notebooks";
import { expandEventsInRange } from "../lib/recurrence";
import { filterLifeProjects, isWorkLinkedTask } from "../lib/workos";
import type { CalendarEvent, Project } from "../types";

// The house is drawn 390 wide, from the smoke (y 228) to its floor (y 710), with 44 of yard below.
const TOP = 228;
const FLOOR = 710;
const YARD = 44;
const ROOM = { width: 149, height: 112 };

const ROOMS: { key: RoomKey; label: string; x: number; y: number }[] = [
  { key: "notes", label: "Notes", x: 43, y: 352 },
  { key: "gallery", label: "Gallery", x: 198, y: 352 },
  { key: "projects", label: "Projects", x: 43, y: 470 },
  { key: "recipes", label: "Recipes", x: 198, y: 470 },
  { key: "habits", label: "Habits", x: 43, y: 588 },
  { key: "day", label: "Day log", x: 198, y: 588 },
];

/**
 * Kept in memory only: the letter stays away while the app is open or in the
 * background, and comes back after the app is closed and opened again.
 */
let letterRead = false;

type Box = { position: "absolute"; left: number; top: number; width: number; height: number };
type MenuItem = { icon: keyof typeof Feather.glyphMap; label: string; onPress: () => void };

/** Home, as a house. A room's lights are on when there's something in it. */
export function LifeDashboardScreen() {
  const { theme, workspace, updateTasks, updateNotebookHub, upsertNotebookPage, updateProjects } = useLifeOS();
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { isTablet } = useLayout();
  const now = useMinute();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [headerBottom, setHeaderBottom] = useState(insets.top + 140);
  const [letterOpen, setLetterOpen] = useState(!letterRead);
  const [planTomorrowOpen, setPlanTomorrowOpen] = useState(false);
  const [menu, setMenu] = useState<{ items: MenuItem[]; anchor: LayoutRectangle } | null>(null);
  const addRef = useRef<View>(null);
  const shedRef = useRef<View>(null);

  const sky = skyName(now);
  const colors = houseColors(sky, workspace.settings.accent);
  const scene = HOUSE_ART[useStrip().id];
  const art = colors.dark ? scene.night : scene.day;
  const today = toDateKey(now);
  const { life } = workspace;

  const projects = useMemo(() => filterLifeProjects(workspace.projects, workspace.work), [workspace.projects, workspace.work]);

  const urgent = useMemo(
    () =>
      workspace.tasks.filter(
        (task) =>
          !task.classId &&
          !isWorkLinkedTask(task, workspace.work) &&
          taskIsOpen(task) &&
          (task.priority === "High" || Boolean(task.due && task.due.slice(0, 10) <= today)),
      ).length,
    [workspace.tasks, workspace.work, today],
  );

  const next = useMemo(() => nextEvent(workspace.calendar, now), [workspace.calendar, now]);

  const lastNote = useMemo(
    () =>
      workspace.notebookHub.notebooks
        .filter((notebook) => notebook.context?.type !== "class" && !notebook.trashedAt)
        .reduce((latest, notebook) => (notebook.updatedAt > latest ? notebook.updatedAt : latest), ""),
    [workspace.notebookHub.notebooks],
  );

  const loggedToday = useMemo(
    () =>
      collectLifeDaySignals({
        life,
        tasks: workspace.tasks,
        momentumLog: workspace.settings.momentumLog,
        dayMemories: workspace.settings.dayMemories,
      }).filter((signal) => signal.dayKey === today).length,
    [life, workspace.tasks, workspace.settings.momentumLog, workspace.settings.dayMemories, today],
  );

  const habitsDone = life.habits.filter((habit) => isHabitDone(habit, today)).length;
  const count = (items: unknown[]) => ({ lit: items.length > 0, detail: items.length ? String(items.length) : "" });
  const rooms: Record<RoomKey, { lit: boolean; detail: string }> = {
    trips: count(life.trips),
    notes: {
      lit: Boolean(lastNote),
      detail: lastNote ? new Date(lastNote).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "",
    },
    gallery: count(life.gallery),
    projects: count(projects),
    recipes: count(life.recipes),
    habits: { lit: life.habits.length > 0, detail: life.habits.length ? `${habitsDone}/${life.habits.length}` : "" },
    day: { lit: loggedToday > 0, detail: loggedToday ? String(loggedToday) : "" },
  };

  const openCollection = (collection: string, startAdd = false) =>
    navigation.navigate("HubCollection", { scope: "life", collection, startAdd });

  const enter = (room: RoomKey) => {
    if (room === "notes") navigation.navigate("LibraryTab");
    else if (room === "projects") navigation.navigate("ProjectsDirectory");
    else if (room === "day") navigation.navigate("LifeDay");
    else openCollection(room);
  };

  const createTask = async () => {
    const id = Date.now();
    await updateTasks([
      ...workspace.tasks,
      {
        id,
        title: "New task",
        project: "Inbox",
        priority: "Medium",
        focusMinutes: workspace.settings.defaultFocusMinutes ?? 30,
        energy: workspace.settings.defaultEnergy ?? "Medium",
        status: "Not started",
        checklist: [],
        checklistProgress: [],
      },
    ]);
    navigation.navigate("TasksTab", { screen: "TaskDetail", params: { taskId: id } });
  };

  const createNote = async () => {
    const hub = workspace.notebookHub;
    const notebook = createNotebook("Untitled note", { context: { type: "personal", label: "Personal" } });
    const page = createPage(notebook.id, 0, "ruled");
    await updateNotebookHub({ ...hub, notebooks: [notebook, ...hub.notebooks] });
    await upsertNotebookPage(page);
    navigation.navigate("LibraryTab", {
      screen: "PageCanvas",
      params: { notebookId: notebook.id, pageId: page.id },
    });
  };

  const createProject = () => {
    Alert.prompt(
      "New project",
      "Give this project a name",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Create",
          onPress: async (value?: string) => {
            const nameNext = (value || "").trim() || `New project ${workspace.projects.length + 1}`;
            if (workspace.projects.some((p) => p.name === nameNext)) {
              Alert.alert("Name taken", "Another project already uses that name.");
              return;
            }
            await updateProjects([...workspace.projects, { name: nameNext, kind: "finishable", color: theme.accent }]);
            navigation.navigate("ProjectDetail", { projectName: nameNext });
          },
        },
      ],
      "plain-text",
    );
  };

  const openMenu = (ref: React.RefObject<View | null>, items: MenuItem[]) =>
    ref.current?.measureInWindow((x, y, width, height) => setMenu({ items, anchor: { x, y, width, height } }));

  const addItems: MenuItem[] = [
    { icon: "edit-3", label: "New note", onPress: () => void createNote() },
    { icon: "check-square", label: "New task", onPress: () => void createTask() },
    { icon: "folder-plus", label: "New project", onPress: createProject },
    { icon: "map", label: "New trip", onPress: () => openCollection("trips", true) },
    { icon: "sunrise", label: "Plan tomorrow", onPress: () => setPlanTomorrowOpen(true) },
    { icon: "bell", label: "Notifications", onPress: () => navigation.navigate("NotificationCenter") },
  ];
  if (isTablet && workspace.settings.enableMasterOS !== false) {
    addItems.push({ icon: "book-open", label: "Mastery", onPress: () => navigation.navigate("MasterOS") });
  }

  const shedItems: MenuItem[] = [
    { icon: "tool", label: "Tools", onPress: () => openCollection("tools") },
    { icon: "book-open", label: "Media", onPress: () => openCollection("media") },
    { icon: "activity", label: "Trainings", onPress: () => openCollection("trainings") },
    { icon: "image", label: "Vision board", onPress: () => openCollection("vision") },
  ];

  const closeLetter = () => {
    letterRead = true;
    setLetterOpen(false);
  };

  const followLetter = (link: LetterLink) => {
    closeLetter();
    if (link === "tasks") navigation.navigate("TasksTab");
    else if (link === "calendar") navigation.navigate("CalendarTab");
    else if (link === "projects" || link === "notes" || link === "habits") enter(link);
    // iOS can't open one sheet while another is still sliding away.
    else if (link === "plan") setTimeout(() => setPlanTomorrowOpen(true), 450);
  };

  const inboxCount = buildInbox(workspace).filter((item) => item.bucket === "today").length;
  const name = workspace.settings.preferredName?.trim() || "there";

  const projectNames = new Set(projects.map((project) => project.name));
  const letter = houseLetter({
    now,
    urgent,
    next,
    greeting: getGreeting(now, name),
    projects: projects.length,
    openInProjects: workspace.tasks.filter((task) => taskIsOpen(task) && projectNames.has(task.project ?? "")).length,
    lastNote,
    habits: { done: habitsDone, total: life.habits.length },
  });

  // Fit the whole house between the greeting and the tab bar, on any phone.
  const scale = size.width ? Math.min(size.width / 390, (size.height - headerBottom - 6) / (FLOOR - TOP + YARD), 1.8) : 0;
  const left = (size.width - 390 * scale) / 2;
  const floorY = size.height - YARD * scale;
  const at = (x: number, y: number, width: number, height: number): Box => ({
    position: "absolute",
    left: left + x * scale,
    top: floorY - (FLOOR - y) * scale,
    width: width * scale,
    height: height * scale,
  });

  return (
    <View
      style={[styles.scene, { backgroundColor: colors.ground }]}
      onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
    >
      {focused ? <StatusBar style={colors.dark ? "light" : "dark"} /> : null}
      {scale > 0 ? (
        <View style={StyleSheet.absoluteFill}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Image source={scene.sky[sky]} resizeMode="stretch" style={{ position: "absolute", width: size.width, height: floorY }} />
            {sky === "night" ? <Image source={STARS} style={{ position: "absolute", width: size.width, height: (size.width * 260) / 390 }} /> : null}
            <Image source={sky === "night" ? MOON : SUN} style={sky === "night" ? at(310, 242, 40, 40) : at(292, 230, 76, 76)} />
            <Image
              source={art.land}
              resizeMode="stretch"
              style={{ position: "absolute", left: 0, width: size.width, height: 238 * scale, top: floorY - 238 * scale }}
            />
            {colors.dark
              ? ROOMS.filter((room) => rooms[room.key].lit).map((room) => (
                  <Image key={room.key} source={GLOW} style={at(room.x + 75 - 130, room.y + 56 - 110, 260, 220)} />
                ))
              : null}
            <Image source={art.shell} style={at(0, 228, 390, 484)} />
          </View>

          <Room
            label="Trips"
            {...rooms.trips}
            art={art.rooms.trips}
            style={at(64, 252, 262, 90)}
            onPress={() => enter("trips")}
          >
            <Text style={[styles.attic, { top: 66 * scale, lineHeight: 22 * scale, fontSize: 13 * scale, color: colors.text }]} allowFontScaling={false}>
              Trips{rooms.trips.detail ? ` · ${rooms.trips.detail}` : ""}
            </Text>
          </Room>
          {ROOMS.map((room) => (
            <Room
              key={room.key}
              label={room.label}
              {...rooms[room.key]}
              art={art.rooms[room.key]}
              style={at(room.x, room.y, ROOM.width, ROOM.height)}
              onPress={() => enter(room.key)}
            >
              {room.key === "projects" ? <PaintCans projects={projects} scale={scale} fallback={theme.accent} /> : null}
              <View style={[styles.plate, { height: 28 * scale, paddingHorizontal: 10 * scale }]}>
                <Text numberOfLines={1} allowFontScaling={false} style={[styles.roomLabel, { fontSize: 13.5 * scale, color: colors.text }]}>
                  {room.label}
                </Text>
                <Text numberOfLines={1} allowFontScaling={false} style={{ fontSize: 11.5 * scale, color: colors.sub }}>
                  {rooms[room.key].detail}
                </Text>
              </View>
            </Room>
          ))}

          <Pressable
            ref={shedRef}
            accessibilityRole="button"
            accessibilityLabel="Shed. Tools, media, trainings and vision board"
            onPress={() => openMenu(shedRef, shedItems)}
            hitSlop={{ top: 6, bottom: 4, left: 12, right: 12 }}
            style={({ pressed }) => [styles.shed, { right: left + 33 * scale, top: floorY + 4 * scale, gap: 7 * scale, opacity: pressed ? 0.7 : 1 }]}
          >
            <Text allowFontScaling={false} style={[styles.roomLabel, { fontSize: 13 * scale, color: colors.text }]}>Shed</Text>
            <Image source={art.shed} style={{ width: 40 * scale, height: 34 * scale }} />
          </Pressable>
        </View>
      ) : null}

      <View
        style={[styles.header, { paddingTop: insets.top + 8 }]}
        onLayout={(event) => setHeaderBottom(event.nativeEvent.layout.y + event.nativeEvent.layout.height)}
      >
        <View style={styles.grow}>
          <Text style={[styles.greeting, { color: colors.text }]} maxFontSizeMultiplier={1.2}>
            {getGreeting(now, name).replace(", ", ",\n")}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => (urgent ? navigation.navigate("TasksTab") : navigation.navigate("CalendarTab"))}
          >
            <Text style={[styles.line, { color: colors.sub }]} maxFontSizeMultiplier={1.25} numberOfLines={3}>
              {houseLine({ now, urgent, next })}
            </Text>
          </Pressable>
        </View>
        {inboxCount > 0 ? (
          <RoundButton icon="bell" label={`${inboxCount} notifications`} colors={colors} onPress={() => navigation.navigate("NotificationCenter")}>
            <View style={[styles.badge, { backgroundColor: theme.danger }]}>
              <Text style={styles.badgeText} allowFontScaling={false}>{inboxCount > 9 ? "9+" : inboxCount}</Text>
            </View>
          </RoundButton>
        ) : null}
        <View ref={addRef} collapsable={false}>
          <RoundButton icon="plus" label="Add something" colors={colors} onPress={() => openMenu(addRef, addItems)} />
        </View>
      </View>

      <AnchoredPopover visible={menu !== null} onClose={() => setMenu(null)} anchor={menu?.anchor ?? null} width={210}>
        {menu?.items.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="menuitem"
            onPress={() => {
              setMenu(null);
              item.onPress();
            }}
            style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Feather name={item.icon} size={18} color={theme.accent} />
            <Text style={[styles.menuLabel, { color: theme.text }]}>{item.label}</Text>
          </Pressable>
        ))}
      </AnchoredPopover>
      <HouseLetter
        visible={focused && letterOpen}
        heading={partOfDay(now)}
        letter={letter}
        sky={sky}
        colors={colors}
        reduceMotion={Boolean(workspace.settings.reduceMotion)}
        onClose={closeLetter}
        onLink={followLetter}
      />
      <PlanTomorrowModal visible={planTomorrowOpen} onClose={() => setPlanTomorrowOpen(false)} />
    </View>
  );
}

/** The next thing on the calendar that isn't over yet. */
function nextEvent(calendar: CalendarEvent[], now: Date) {
  const week = new Date(now);
  week.setDate(week.getDate() + 6);
  const today = toDateKey(now);
  return expandEventsInRange(calendar, today, toDateKey(week))
    .filter((event) => {
      if (event.start.slice(0, 10) > today) return true;
      // All-day events count for the whole day.
      if (event.start.slice(11, 16) === "00:00") return (event.end ?? event.start).slice(0, 10) >= today;
      return new Date(event.end ?? event.start) > now;
    })
    .sort((a, b) => a.start.localeCompare(b.start))[0];
}

/** Pressing a dark room turns its light on. */
function Room({
  label,
  lit,
  detail,
  art,
  style,
  onPress,
  children,
}: {
  label: string;
  lit: boolean;
  detail: string;
  art: { on: number | object; off: number | object };
  style: Box;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, detail || (lit ? "" : "Empty")].filter(Boolean).join(", ")}
      onPress={onPress}
      style={style}
    >
      {({ pressed }) => (
        <>
          <Image source={(lit || pressed ? art.on : art.off) as number} style={styles.roomArt} />
          {children}
        </>
      )}
    </Pressable>
  );
}

/** Up to four projects, as cans of their own color on the workbench. */
function PaintCans({ projects, scale, fallback }: { projects: Project[]; scale: number; fallback: string }) {
  return (
    <>
      {projects.slice(0, 4).map((project, index) => {
        const color = project.color || fallback;
        return (
          <View key={project.name} style={{ position: "absolute", left: (21 + index * 28) * scale, top: 35 * scale, width: 24 * scale, height: 25 * scale }}>
            <View style={{ position: "absolute", left: 2 * scale, top: 3 * scale, width: 20 * scale, height: 22 * scale, borderRadius: 3 * scale, backgroundColor: color }} />
            <View style={{ height: 5 * scale, borderRadius: 2 * scale, backgroundColor: color }} />
            <View style={{ position: "absolute", left: 2 * scale, top: 11 * scale, width: 20 * scale, height: 6 * scale, backgroundColor: "rgba(255,255,255,0.35)" }} />
          </View>
        );
      })}
    </>
  );
}

function RoundButton({
  icon,
  label,
  colors,
  onPress,
  children,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  colors: HouseColors;
  onPress: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { backgroundColor: colors.button, opacity: pressed ? 0.6 : 1 }]}
    >
      <Feather name={icon} size={icon === "plus" ? 22 : 19} color={colors.text} />
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingHorizontal: 24 },
  grow: { flex: 1, minWidth: 0 },
  greeting: { fontSize: 30, lineHeight: 35, fontWeight: "800", letterSpacing: -0.6 },
  line: { fontSize: 15.5, lineHeight: 21, marginTop: 7 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 1, right: 0, minWidth: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  badgeText: { color: "#FFF", fontSize: 9, fontWeight: "800" },
  roomArt: { width: "100%", height: "100%" },
  plate: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  roomLabel: { fontWeight: "700" },
  attic: { position: "absolute", left: 0, right: 0, textAlign: "center", fontWeight: "700" },
  shed: { position: "absolute", flexDirection: "row", alignItems: "center" },
  menuRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18 },
  menuLabel: { fontSize: 15, fontWeight: "600" },
});
