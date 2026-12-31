import Feather from "@expo/vector-icons/Feather";
import { useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { Card, Eyebrow, Page, Title } from "../components/UI";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { useLifeOS } from "../lib/LifeOSContext";
import {
  LEAD_LABELS,
  disableAllNotifications,
  getNotificationPermission,
  markPermissionAsked,
  openSystemNotificationSettings,
  requestNotificationPermission,
  resolveNotificationPrefs,
  schedulePlanned,
  scheduleWorkspaceNotificationSync,
  withNotificationPrefs,
} from "../lib/notifications";
import type { Job, NotificationLead, NotificationPrefs } from "../types";

const LEAD_OPTIONS: NotificationLead[] = ["exact", "5m", "15m", "30m", "1h", "1d"];

export function NotificationSettingsScreen() {
  const { theme, workspace, updateSettings } = useLifeOS();
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const navigation = useNavigation<any>();
  const prefs = resolveNotificationPrefs(workspace.settings);
  const [permission, setPermission] = useState<"undetermined" | "granted" | "denied">("undetermined");

  useEffect(() => {
    void getNotificationPermission().then(setPermission);
  }, []);

  const patch = async (next: Partial<NotificationPrefs>) => {
    const merged = withNotificationPrefs(workspace.settings, next);
    await updateSettings(merged);
    if (merged.notifications?.enabled) {
      scheduleWorkspaceNotificationSync({ ...workspace, settings: merged });
    } else if (next.enabled === false) {
      await disableAllNotifications();
    }
  };

  const enableMaster = async (value: boolean) => {
    if (!value) {
      await patch({ enabled: false });
      return;
    }
    const status = await requestNotificationPermission();
    setPermission(status);
    await updateSettings(markPermissionAsked(workspace.settings));
    if (status !== "granted") {
      Alert.alert(
        "Notifications are off",
        "LifeOS still works. You can enable alerts later in system Settings.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Open Settings", onPress: () => void openSystemNotificationSettings() },
        ],
      );
      await patch({ enabled: false });
      return;
    }
    await patch({ enabled: true });
  };

  const [tested, setTested] = useState(false);
  const sendTest = async () => {
    setTested(true);
    await schedulePlanned([{ id: "test", title: "LifeOS", body: "It works. This is what an alert looks like.", fireAt: new Date(Date.now() + 5_000), payload: { category: "event", targetId: "test" } }]);
    setTimeout(() => setTested(false), 6_000);
  };

  const toggleLead = (lead: NotificationLead) => {
    const current = prefs.leads;
    const next = current.includes(lead) ? current.filter((l) => l !== lead) : [...current, lead];
    if (!next.length) return;
    void patch({ leads: next });
  };

  return (
    <Page>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.screen, { paddingBottom: tabBarPad }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back}>
          <Feather name="chevron-left" size={22} color={theme.accent} />
          <Text style={{ color: theme.accent, fontWeight: "700" }}>Settings</Text>
        </Pressable>
        <Eyebrow>ALERTS</Eyebrow>
        <Title>Notifications</Title>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, marginBottom: 8 }}>
          Only the things that matter: due dates, events, focus, money and jobs. No spam.
        </Text>

        <Card>
          <View style={styles.row}>
            <View style={styles.grow}>
              <Text style={[styles.label, { color: theme.text }]}>Enable notifications</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {permission === "granted"
                  ? "Permission granted"
                  : permission === "denied"
                    ? "Permission denied — open system Settings"
                    : "We’ll ask when you turn this on"}
              </Text>
            </View>
            <Switch value={prefs.enabled && permission === "granted"} onValueChange={(v) => void enableMaster(v)} trackColor={{ true: theme.accent }} />
          </View>
          {permission === "denied" ? (
            <Pressable onPress={() => void openSystemNotificationSettings()} style={[styles.sysBtn, { borderColor: theme.border }]}>
              <Feather name="external-link" size={14} color={theme.accent} />
              <Text style={{ color: theme.accent, fontWeight: "700" }}>Open system notification settings</Text>
            </Pressable>
          ) : null}
          {prefs.enabled && permission === "granted" ? (
            <Pressable accessibilityRole="button" onPress={() => void sendTest()} style={[styles.sysBtn, { borderColor: theme.border }]}>
              <Feather name="bell" size={14} color={theme.accent} />
              <Text style={{ color: theme.accent, fontWeight: "700" }}>{tested ? "Sent. Give it 5 seconds." : "Send me a test"}</Text>
            </Pressable>
          ) : null}
        </Card>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Categories</Text>
          {(
            [
              ["tasks", "Tasks", "Open personal and work tasks"],
              ["forgotten", "Forgotten tasks", "Inbox tasks with no date. A day later, then day 3, day 7, then Saturdays."],
              ["dueDates", "Due dates", "Due today / soon / overdue"],
              ["deadlines", "Deadlines", "Assignments, exams, applications"],
              ["calendar", "Calendar / events", "Events, repeats too. Work always gets a 15 minute heads up."],
              ["focus", "Focus sessions", "Session end and wrap-up"],
              ["important", "Important reminders", "High-priority items"],
              ["careers", "Careers", "Job reminders, on the morning you picked"],
              ["money", "Money", "Bills, payday, no-spend places, and real talk on Sundays"],
              ["moneyDetails", "Show money details", "Puts names and amounts in the alert. Anyone who sees your lock screen can read them."],
            ] as const
          ).map(([key, label, hint], index, arr) => (
            <View key={key}>
              {index > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
              <View style={styles.row}>
                <View style={styles.grow}>
                  <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
                  <Text style={{ color: theme.muted, fontSize: 12 }}>{hint}</Text>
                </View>
                <Switch
                  value={prefs[key]}
                  accessibilityLabel={label}
                  disabled={!prefs.enabled || (key === "moneyDetails" && !prefs.money)}
                  onValueChange={(v) => void patch({ [key]: v })}
                  trackColor={{ true: theme.accent }}
                />
              </View>
              {index === arr.length - 1 ? null : null}
            </View>
          ))}
        </Card>

        <Jobs jobs={prefs.jobs} disabled={!prefs.enabled || !prefs.calendar} onChange={(jobs) => void patch({ jobs })} />

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Remind me</Text>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>
            LifeOS schedules at most a few reminders per item.
          </Text>
          {LEAD_OPTIONS.map((lead) => {
            const on = prefs.leads.includes(lead);
            return (
              <Pressable
                key={lead}
                disabled={!prefs.enabled}
                onPress={() => toggleLead(lead)}
                style={[
                  styles.leadChip,
                  {
                    borderColor: on ? theme.accent : theme.border,
                    backgroundColor: on ? theme.soft : theme.bg,
                    opacity: prefs.enabled ? 1 : 0.5,
                  },
                ]}
              >
                <Feather name={on ? "check-circle" : "circle"} size={16} color={on ? theme.accent : theme.muted} />
                <Text style={{ color: on ? theme.accent : theme.text, fontWeight: "700" }}>{LEAD_LABELS[lead]}</Text>
              </Pressable>
            );
          })}
        </Card>
      </ScrollView>
    </Page>
  );
}

const STEP = 5;
const LONGEST = 180;

/** Your jobs and how long each takes to get to. Start a new one, add it. Leave one, remove it. */
function Jobs({ jobs, disabled, onChange }: { jobs: Job[]; disabled: boolean; onChange: (jobs: Job[]) => void }) {
  const { theme } = useLifeOS();
  const [name, setName] = useState("");
  const typed = name.trim();
  const has = jobs.some((job) => job.name.toLowerCase() === typed.toLowerCase());
  const add = () => {
    if (!typed || has) return;
    onChange([...jobs, { name: typed, minutes: 30 }]);
    setName("");
  };
  const move = (job: Job, by: number) => onChange(jobs.map((item) => (item === job ? { ...job, minutes: Math.min(LONGEST, Math.max(0, job.minutes + by)) } : item)));
  const button = (icon: "minus" | "plus" | "x", label: string, onPress: () => void, off = false) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: disabled || off }} disabled={disabled || off} onPress={onPress} style={({ pressed }) => [styles.round, { borderColor: icon === "x" ? "transparent" : theme.border, opacity: off ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Feather name={icon} size={16} color={icon === "x" ? theme.muted : theme.accent} />
    </Pressable>
  );
  return (
    <Card>
      <Text style={[styles.cardLabel, { color: theme.text, marginBottom: 2 }]}>Where you work</Text>
      <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>LifeOS tells you when to leave, so you get there 10 minutes early.</Text>
      <View style={{ opacity: disabled ? 0.5 : 1 }}>
        {jobs.map((job) => (
          <View key={job.name} style={[styles.row, { gap: 6 }]}>
            <View style={styles.grow}>
              <Text numberOfLines={1} style={[styles.label, { color: theme.text }]}>{job.name}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{job.minutes ? `${job.minutes} min to get there` : "From home"}</Text>
            </View>
            {button("minus", `${job.name}, ${STEP} minutes less`, () => move(job, -STEP), !job.minutes)}
            {button("plus", `${job.name}, ${STEP} minutes more`, () => move(job, STEP), job.minutes >= LONGEST)}
            {button("x", `Remove ${job.name}`, () => onChange(jobs.filter((item) => item !== job)))}
          </View>
        ))}
        <View style={[styles.addJob, { borderColor: theme.border, backgroundColor: theme.bg }]}>
          <TextInput accessibilityLabel="Add a job" editable={!disabled} value={name} onChangeText={setName} onSubmitEditing={add} returnKeyType="done" autoCorrect={false} maxLength={40} placeholder={jobs.length ? "Add another job" : "Macy's"} placeholderTextColor={theme.muted} style={{ flex: 1, minHeight: 46, color: theme.text, fontSize: 16 }} />
          {button("plus", "Add it", add, !typed || has)}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  addJob: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 26, paddingLeft: 16, paddingRight: 3, paddingVertical: 3, marginTop: 8 },
  screen: { padding: 16, paddingBottom: 40, gap: 14 },
  back: { flexDirection: "row", alignItems: "center", gap: 2, marginLeft: -4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  grow: { flex: 1, minWidth: 0 },
  label: { fontWeight: "800", fontSize: 15 },
  cardLabel: { fontWeight: "800", fontSize: 15, marginBottom: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  sysBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  leadChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 44,
    marginBottom: 8,
  },
});
