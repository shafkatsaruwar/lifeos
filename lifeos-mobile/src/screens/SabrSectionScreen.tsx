import Feather from "@expo/vector-icons/Feather";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { ItemSheet } from "../components/sabr/ItemSheet";
import { AddBox, Chip, Line, Nook, Private, Soft } from "../components/sabr/SabrParts";
import { WeeklyTea } from "../components/sabr/WeeklyTea";
import { ActionButton, IconButton, Page } from "../components/UI";
import { biometricName } from "../lib/biometrics";
import { readField } from "../lib/careerField";
import { taskIsOpen, toDateKey } from "../lib/helpers";
import { useMinute } from "../lib/house";
import { useLifeOS } from "../lib/LifeOSContext";
import { canBringIn, dayWords, ERRANDS, errands, focusFor, isDone, mustRest, newItem, NOTHING_YET, putItem, SECTIONS, startProject, toggle, withStatus, type Group, type Item, type SectionKey } from "../lib/sabr";
import { useCareer } from "../lib/useCareer";
import { useSabr } from "../lib/useSabr";
import { isHubVisibleInNav } from "../lib/entitlement";

export function SabrSectionScreen() {
  const { theme, workspace } = useLifeOS();
  const { data, error, save } = useSabr();
  const navigation = useNavigation<any>();
  const key = useRoute<any>().params?.section as SectionKey;
  const section = SECTIONS.find((item) => item.key === key) ?? SECTIONS[0];
  const today = toDateKey(useMinute());
  const pad = useFloatingTabBarContentPadding(28);
  const [editing, setEditing] = useState<Item | null>(null);
  const linked = editing?.kind === "project" ? workspace.projects.find((project) => project.name.trim().toLowerCase() === editing.text.trim().toLowerCase()) : undefined;

  const group = (item: Group) => <GroupNook key={item.kind} group={item} today={today} onEdit={setEditing} />;
  return (
    <Page>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.screen, { paddingBottom: pad }]}>
        <View style={styles.head}>
          <IconButton icon="chevron-left" label="Back" onPress={() => navigation.goBack()} />
          <View style={{ flex: 1 }}>
            <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 26, lineHeight: 31, fontWeight: "700", letterSpacing: -0.7 }}>{section.title}</Text>
            <Soft>{section.line}</Soft>
          </View>
        </View>
        {error ? <Text accessibilityRole="alert" style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{error}</Text> : null}

        {section.key === "home" ? <><Focus today={today} onEdit={setEditing} /><Errands today={today} /></> : null}
        {section.key === "work" ? <CareerPeek today={today} /> : null}
        {section.key === "projects" ? <Projects today={today} onEdit={setEditing} /> : null}
        {section.key === "tea" ? <WeeklyTea today={today} /> : null}
        {section.key === "body" ? (
          data.settings.body ? <BodyPages>{section.groups.map(group)}</BodyPages> : (
            <Nook title="Only if you want it">
              <Soft>A soft place for medication, appointments, and how you feel. It stays off your dashboard. An appointment only shows up there as “An appointment”.</Soft>
              <View style={{ alignItems: "flex-start", marginTop: 8 }}><ActionButton label="Turn it on" onPress={() => save({ "settings/body": true })} /></View>
            </Nook>
          )
        ) : section.key === "projects" ? null : section.groups.map(group)}
        {section.key === "body" || section.key === "faith" ? <FaceSwitch /> : null}
        {section.key === "body" && data.settings.body ? (
          <Pressable accessibilityRole="button" onPress={() => Alert.alert("Put this section away?", "Nothing gets deleted. You can turn it back on any time.", [{ text: "Keep it", style: "cancel" }, { text: "Put it away", onPress: () => save({ "settings/body": null }) }])} style={styles.quiet}>
            <Text style={{ color: theme.muted, fontSize: 15, fontWeight: "700" }}>Put this section away</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {editing ? (
        <ItemSheet
          item={editing}
          today={today}
          onOpenProject={linked ? () => { setEditing(null); navigation.navigate("ProjectDetail", { projectName: linked.name }); } : undefined}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Page>
  );
}

/** With Face ID on, one tap opens the whole section instead of one card at a time. */
function BodyPages({ children }: { children: React.ReactNode }) {
  const { locked } = useSabr();
  return locked ? <Nook title="Body & Energy"><Private>{null}</Private></Nook> : <>{children}</>;
}

function GroupNook({ group, today, onEdit }: { group: Group; today: string; onEdit: (item: Item) => void }) {
  const { theme } = useLifeOS();
  const { data, save } = useSabr();
  const [showDone, setShowDone] = useState(false);
  const items = data.items.filter((item) => item.kind === group.kind);
  const done = group.check === "once" ? items.filter((item) => item.done) : [];
  const open = items.filter((item) => !done.includes(item)).sort((a, b) => (group.dated ? (a.day ?? "9").localeCompare(b.day ?? "9") : 0));
  const line = (item: Item) => (
    <Line
      key={item.id}
      text={item.text}
      detail={[!item.done && item.day ? dayWords(item.day, today) : "", item.note, group.long ? new Date(item.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""].filter(Boolean).join(" · ")}
      lines={group.long ? 6 : 3}
      checked={isDone(item, today)}
      onCheck={group.check ? () => save(toggle(item, today)) : undefined}
      onPress={() => onEdit(item)}
    />
  );
  const inside = (
    <>
      {open.map(line)}
      {items.length ? null : <Soft>{group.empty ?? NOTHING_YET}</Soft>}
      {items.length && !open.length ? <Soft>All clear here.</Soft> : null}
      {done.length ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDone }} onPress={() => setShowDone(!showDone)} style={styles.more}>
          <Text style={{ color: theme.muted, fontSize: 14, fontWeight: "700" }}>{showDone ? "Hide the done ones" : `${done.length} done`}</Text>
        </Pressable>
      ) : null}
      {showDone ? done.map(line) : null}
      <AddBox placeholder={group.add} long={group.long} onAdd={(text) => save(putItem(newItem(group.kind, text)))} />
    </>
  );
  return <Nook title={group.title}>{group.kind === "journal" ? <Private>{inside}</Private> : inside}</Nook>;
}

export function Focus({ today, onEdit }: { today: string; onEdit: (item: Item) => void }) {
  const { data, save } = useSabr();
  const focus = focusFor(data.items, today);
  return (
    <Nook title="Today's focus">
      {focus ? (
        <Line text={focus.text} detail={focus.done ? "Done. That was enough for today." : undefined} checked={Boolean(focus.done)} onCheck={() => save(toggle(focus, today))} onPress={() => onEdit(focus)} />
      ) : (
        <AddBox placeholder="One thing is enough…" onAdd={(text) => save(putItem(newItem("focus", text, { day: today })))} />
      )}
    </Nook>
  );
}

/** These are normal LifeOS tasks, so tapping one opens the same task page as everywhere else. */
function Errands({ today }: { today: string }) {
  const { workspace, updateTasks } = useLifeOS();
  const navigation = useNavigation<any>();
  const open = errands(workspace.tasks).filter(taskIsOpen).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  const finish = (id: number) => void updateTasks(workspace.tasks.map((task) => (task.id === id ? { ...task, done: true, status: "Done", completedAt: new Date().toISOString() } : task)));
  return (
    <Nook title="Errands and home" action="All tasks" onAction={() => navigation.navigate("TasksTab")}>
      {open.map((task) => <Line key={task.id} text={task.title} detail={task.due ? dayWords(task.due.slice(0, 10), today) : undefined} checked={false} onCheck={() => finish(task.id)} onPress={() => navigation.navigate("TaskDetail", { taskId: task.id })} />)}
      {open.length ? null : <Soft>{NOTHING_YET}</Soft>}
      <AddBox placeholder="Pick up, drop off, fix…" onAdd={(title) => void updateTasks([...workspace.tasks, { id: Date.now(), title, project: ERRANDS, priority: "Medium", focusMinutes: workspace.settings.defaultFocusMinutes ?? 30, energy: "Low", status: "Not started", done: false }])} />
    </Nook>
  );
}

/** Applications live in Careers. This only reads them. */
function CareerPeek({ today }: { today: string }) {
  const { workspace, user } = useLifeOS();
  const navigation = useNavigation<any>();
  const { hub } = useCareer(user.uid, workspace.career);
  const field = readField(hub, today, workspace.settings.weekStartsMonday);
  const go = isHubVisibleInNav("Career", workspace.settings) ? () => navigation.navigate("CareerPageTab") : undefined;
  const waiting = field.counts.find((item) => item.group === "fresh")?.count ?? 0;
  const nudges = new Set([...field.due, ...field.nudge].map((seed) => seed.id)).size;
  const talk = field.growing[0];
  return (
    <Nook title="Job search" action={go ? "Open Careers" : undefined} onAction={go}>
      <Line text="Applications" detail={waiting ? `${waiting} waiting to hear back` : "None out right now. Plant one when you're ready."} onPress={go} />
      <Line text="Interviews" detail={talk ? [[talk.company || talk.title, talk.next].filter(Boolean).join(", "), talk.due ? dayWords(talk.due, today) : ""].filter(Boolean).join(" · ") : "Nothing lined up yet. It'll come."} onPress={go} />
      <Line text="Follow-ups" detail={nudges ? `${nudges === 1 ? "One" : nudges} could use a hello` : "Nobody to chase today."} onPress={go} />
    </Nook>
  );
}

function Projects({ today, onEdit }: { today: string; onEdit: (item: Item) => void }) {
  const { theme, workspace } = useLifeOS();
  const { data, save } = useSabr();
  const [all, setAll] = useState(false);
  const mine = data.items.filter((item) => item.kind === "project");
  const outside = canBringIn(data.items, workspace.projects.map((project) => project.name));
  const about = (name: string) => workspace.projects.find((project) => project.name === name)?.desc;
  const row = (item: Item) => <Line key={item.id} text={item.text} detail={[item.about, item.next ? `Next: ${item.next}` : "", item.day && item.status === "Active" ? dayWords(item.day, today) : ""].filter(Boolean).join(" · ")} onPress={() => onEdit(item)} />;
  const active = mine.filter((item) => item.status === "Active");
  const resting = mine.filter((item) => item.status === "Paused" || item.status === "Waiting");
  const past = mine.filter((item) => item.status === "Finished" || item.status === "Let Go");
  // With two going already, the sheet asks which one rests.
  const start = (item: Item) => (mustRest(data.items, item.id).length ? onEdit(withStatus(item, "Active", today)) : save(putItem(withStatus(item, "Active", today))));
  return (
    <>
      <Nook title="Active">
        {active.map(row)}
        {active.length ? (active.length === 1 ? <Soft>Room for one more, if you want it.</Soft> : null) : <Soft>{NOTHING_YET}</Soft>}
        <AddBox placeholder="Name a project…" onAdd={(text) => save(putItem(startProject(data.items, text)))} />
        {active.length > 1 ? <Soft>Two is a full cup. New ones wait below till there&apos;s room.</Soft> : null}
      </Nook>
      {resting.length ? (
        <Nook title="Resting">
          {resting.map((item) => (
            <View key={item.id} style={styles.pair}>
              <View style={{ flex: 1 }}>{row({ ...item, about: [item.status === "Waiting" ? "Waiting" : "", item.about].filter(Boolean).join(" · ") })}</View>
              <Chip label="Start" onPress={() => start(item)} />
            </View>
          ))}
        </Nook>
      ) : null}
      {outside.length ? (
        <Nook title="Already in LifeOS">
          <Soft>Tap one to bring it in. It stays where it is, too.</Soft>
          <View style={styles.chips}>
            {(all ? outside : outside.slice(0, 8)).map((name) => <Chip key={name} label={name} onPress={() => save(putItem({ ...startProject(data.items, name), about: about(name) }))} />)}
            {outside.length > 8 && !all ? <Chip label={`${outside.length - 8} more`} onPress={() => setAll(true)} /> : null}
          </View>
        </Nook>
      ) : null}
      {past.length ? (
        <Nook title="Finished or let go">
          {past.map((item) => (
            <View key={item.id} style={styles.pair}>
              <Feather name={item.status === "Finished" ? "check" : "wind"} size={18} color={theme.accent} />
              <View style={{ flex: 1 }}><Line text={item.text} detail={item.status === "Finished" ? "Finished" : "Let go, and that's okay"} onPress={() => onEdit(item)} /></View>
            </View>
          ))}
        </Nook>
      ) : null}
    </>
  );
}

function FaceSwitch() {
  const { theme } = useLifeOS();
  const { face, setFace } = useSabr();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => void biometricName().then(setName), []);
  if (!name && !face) return null;
  const label = `Keep my private pages behind ${name ?? "a lock"}`;
  return (
    <View style={styles.pair}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{label}</Text>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>Body &amp; Energy and your journal, on this phone.</Text>
      </View>
      <Switch accessibilityLabel={label} value={face} onValueChange={setFace} trackColor={{ true: theme.accent }} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 16 },
  head: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 4 },
  more: { minHeight: 44, justifyContent: "center" },
  quiet: { minHeight: 48, alignItems: "center", justifyContent: "center" },
  pair: { flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
});
