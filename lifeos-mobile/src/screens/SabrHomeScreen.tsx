import Feather from "@expo/vector-icons/Feather";
import { useNavigation } from "@react-navigation/native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { ItemSheet } from "../components/sabr/ItemSheet";
import { AddBox, Line, Nook, Soft } from "../components/sabr/SabrParts";
import { Page } from "../components/UI";
import { toDateKey } from "../lib/helpers";
import { useMinute } from "../lib/house";
import { useLifeOS } from "../lib/LifeOSContext";
import { activeProjects, comingUp, dayWords, newItem, nextStep, putItem, recentWins, SABR_TITLE, SECTIONS, teaPrompt, weekOf, type Item, type SectionKey } from "../lib/sabr";
import { useSabr } from "../lib/useSabr";
import { isHubVisibleInNav } from "../lib/entitlement";
import { Focus } from "./SabrSectionScreen";

/** Come sit down. Shows a little, not everything. */
export function SabrHomeScreen() {
  const { theme, workspace } = useLifeOS();
  const { data, status, error, save } = useSabr();
  const navigation = useNavigation<any>();
  const now = useMinute();
  const today = toDateKey(now);
  const pad = useFloatingTabBarContentPadding(28);
  const [editing, setEditing] = useState<Item | null>(null);
  const go = (section: SectionKey) => navigation.navigate("SabrSection", { section });
  const openTask = (taskId: number) => navigation.navigate("TaskDetail", { taskId });

  const step = nextStep(data, workspace.tasks);
  const projects = activeProjects(data.items);
  const coming = comingUp(data, workspace.tasks, today);
  const wins = recentWins(data, workspace.tasks, today);
  const question = teaPrompt(data.weeks[weekOf(today, workspace.settings.weekStartsMonday)], today);

  return (
    <Page>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[styles.screen, { paddingBottom: pad }]}>
        <View style={[styles.hero, { backgroundColor: theme.soft }]}>
          <Cup />
          <Text style={{ color: theme.muted, fontSize: 14, fontWeight: "700" }}>{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</Text>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 30, lineHeight: 35, fontWeight: "700", letterSpacing: -0.9, textAlign: "center" }}>{SABR_TITLE}</Text>
          <Text style={{ color: theme.text, fontSize: 16, lineHeight: 23, textAlign: "center" }}>Come sit down. Let&apos;s see what life needs from me.</Text>
        </View>

        {status === "loading" ? <Soft>Warming the cup…</Soft> : null}
        {status === "error" ? <Soft>Couldn&apos;t open this right now. Nothing was lost. It&apos;ll open once you&apos;re back online.</Soft> : null}
        {error ? <Text accessibilityRole="alert" style={{ color: theme.text, fontSize: 15, fontWeight: "700" }}>{error}</Text> : null}
        {status === "ready" ? (
          <>
            <Focus today={today} onEdit={setEditing} />

            <Nook title="One next step">
              {step ? <Line text={step.text} detail={step.from} onPress={() => (step.item ? setEditing(step.item) : openTask(step.taskId!))} /> : <Soft>Nothing is asking for you right now. Breathe.</Soft>}
            </Nook>

            <Nook title="What I'm working on" action="Projects" onAction={() => go("projects")}>
              {projects.map((project) => <Line key={project.id} text={project.text} detail={project.about} onPress={() => setEditing(project)} />)}
              {projects.length ? null : <Soft>Nothing here yet. Start small.</Soft>}
            </Nook>

            {coming.length ? (
              <Nook title="Coming up">
                {coming.map((item) => <Line key={item.id} text={item.text} detail={dayWords(item.day, today)} onPress={() => (item.taskId ? openTask(item.taskId) : go(item.section ?? "home"))} />)}
              </Nook>
            ) : null}

            <Pressable accessibilityRole="button" onPress={() => go("tea")} style={({ pressed }) => [styles.tea, { backgroundColor: theme.soft, opacity: pressed ? 0.7 : 1 }]}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: theme.muted, fontSize: 14, fontWeight: "700" }}>Weekly Tea</Text>
                <Text style={{ color: theme.text, fontSize: 19, lineHeight: 25, fontWeight: "700", letterSpacing: -0.3 }}>{question ?? "You had your tea this week. Nice."}</Text>
              </View>
              <Feather name="chevron-right" size={20} color={theme.muted} />
            </Pressable>

            <Nook title="Recent wins">
              {wins.map((win) => <Line key={win.id} text={win.text} onPress={win.item ? () => setEditing(win.item!) : undefined} />)}
              {wins.length ? null : <Soft>Small ones count. Getting up counts.</Soft>}
              <AddBox placeholder="Something that went well…" onAdd={(text) => save(putItem(newItem("win", text, { day: today })))} />
            </Nook>

            <View style={styles.rooms}>
              {SECTIONS.filter((section) => section.key !== "tea").map((section) => (
                <Pressable key={section.key} accessibilityRole="button" onPress={() => go(section.key)} style={({ pressed }) => [styles.room, { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
                  <Feather name={section.icon} size={20} color={theme.accent} />
                  <Text style={{ color: theme.text, fontSize: 15, lineHeight: 20, fontWeight: "700" }}>{section.title}</Text>
                </Pressable>
              ))}
            </View>
            {isHubVisibleInNav("Treasury", workspace.settings) ? (
              <Pressable accessibilityRole="button" onPress={() => navigation.navigate("FinanceTab")} style={styles.money}>
                <Text style={{ color: theme.muted, fontSize: 15, fontWeight: "700" }}>Money lives in Finance</Text>
                <Feather name="arrow-up-right" size={16} color={theme.muted} />
              </Pressable>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      {editing ? <ItemSheet item={editing} today={today} onClose={() => setEditing(null)} /> : null}
    </Page>
  );
}

/** A little cup with some steam. */
function Cup() {
  const { theme } = useLifeOS();
  const color = theme.accent;
  return (
    <View accessible={false} style={styles.cup}>
      <View style={styles.steams}>{[14, 20, 14].map((height, index) => <View key={index} style={{ width: 3, height, borderRadius: 2, backgroundColor: color, opacity: 0.4 }} />)}</View>
      <View style={{ flexDirection: "row" }}>
        <View style={[styles.bowl, { backgroundColor: color }]} />
        <View style={[styles.handle, { borderColor: color }]} />
      </View>
      <View style={[styles.saucer, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 16 },
  hero: { borderRadius: 32, paddingHorizontal: 22, paddingTop: 24, paddingBottom: 26, alignItems: "center", gap: 8 },
  cup: { alignItems: "center", marginBottom: 6 },
  steams: { flexDirection: "row", alignItems: "flex-end", gap: 8, height: 24, marginBottom: 5, marginRight: 12 },
  bowl: { width: 52, height: 34, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  handle: { width: 15, height: 20, marginTop: 4, marginLeft: -4, borderWidth: 4, borderLeftWidth: 0, borderTopRightRadius: 11, borderBottomRightRadius: 11 },
  saucer: { width: 72, height: 5, borderRadius: 3, marginTop: 5, marginRight: 12, opacity: 0.5 },
  tea: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 26, padding: 20 },
  rooms: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  room: { width: "48.2%", minHeight: 96, borderWidth: 1, borderRadius: 24, padding: 16, justifyContent: "space-between", gap: 10 },
  money: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
});
