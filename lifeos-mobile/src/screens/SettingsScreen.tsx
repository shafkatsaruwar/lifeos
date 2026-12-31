import Feather from "@expo/vector-icons/Feather";
import { useNavigation } from "@react-navigation/native";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useColorScheme, View } from "react-native";
import { signOut } from "firebase/auth";
import { ActionButton, Card, Eyebrow, Page, SegmentedControl, Title } from "../components/UI";
import { useFloatingTabBarContentPadding } from "../components/FloatingTabBar";
import { useLifeOS } from "../lib/LifeOSContext";
import { diagnoseWidgetSnapshot } from "../lib/widgets/snapshot";
import { API_BASE } from "../lib/api";
import { useLayout } from "../lib/layout";
import { auth } from "../lib/firebase";
import {
  DEFAULT_FOCUS_ENFORCER_PREFS,
  loadFocusEnforcerPrefs,
  saveFocusEnforcerPrefs,
  type FocusEnforcerPrefs,
} from "../lib/focusEnforcer";
import { resolveNotificationPrefs } from "../lib/notifications";
import {
  canAccessPaidHubs,
  entitlementStatusLabel,
  formatEntitlementExpiry,
  redeemPromoCode,
} from "../lib/entitlement";
import { CAREER_IOS_ENABLED } from "../lib/careerFlag";
import { CAREER_PAGE_ENABLED } from "../lib/careerPage";
import { IS_IPHONE } from "../lib/openSettings";
import { STRIPS, stripFor } from "../lib/strips";
import { SPACE_COLORS, DEFAULT_WORKSPACE_COLORS, workspaceColorFor } from "../lib/theme";
import { appearancePatchForThemeMode } from "../../../lib/appearancePrefs";
import type { CalendarDefaultView, EnergyLevel, ThemeMode } from "../types";

export function SettingsScreen() {
  const navigation = useNavigation<any>();
  const { user, workspace, theme, dark, updateSettings, sync, startOnboardingReplay } = useLifeOS();
  const { isTablet } = useLayout();
  const tabBarPad = useFloatingTabBarContentPadding(28);
  const notifPrefs = resolveNotificationPrefs(workspace.settings);
  const [name, setName] = useState(workspace.settings.preferredName ?? "");
  const [fePrefs, setFePrefs] = useState<FocusEnforcerPrefs>(DEFAULT_FOCUS_ENFORCER_PREFS);
  const [editingWorkspaceColor, setEditingWorkspaceColor] = useState<keyof typeof DEFAULT_WORKSPACE_COLORS | null>(null);
  const [promo, setPromo] = useState("");
  const systemDark = useColorScheme() === "dark";
  const themeMode = workspace.settings.themeMode ?? "system";
  const picked = stripFor(workspace.settings.accent);
  const setThemeMode = (mode: ThemeMode) => {
    const { themeMode: nextMode, personality } = appearancePatchForThemeMode(mode, systemDark);
    patchSettings({ themeMode: nextMode, personality });
  };
  const signedInWithApple = Boolean(user?.providerData?.some((p) => p.providerId === "apple.com"));
  const signedInWithGoogle = Boolean(user?.providerData?.some((p) => p.providerId === "google.com"));
  const accountLabel = signedInWithApple
    ? "Signed in with Apple"
    : signedInWithGoogle
      ? "Signed in with Google"
      : user?.email
        ? `Signed in as ${user.email}`
        : "Signed in";
  const looksLikeEmptyAppleAccount =
    signedInWithApple &&
    !signedInWithGoogle &&
    workspace.tasks.length === 0 &&
    workspace.projects.length === 0 &&
    workspace.calendar.length === 0;
  const hubsUnlocked = canAccessPaidHubs(workspace.settings.entitlement);
  const entitlementExpiry = formatEntitlementExpiry(workspace.settings.entitlement);

  useEffect(() => {
    if (!user?.uid) return;
    void loadFocusEnforcerPrefs(user.uid).then(setFePrefs);
  }, [user?.uid]);

  const patchFePrefs = (next: FocusEnforcerPrefs) => {
    setFePrefs(next);
    if (!user?.uid) return;
    void saveFocusEnforcerPrefs(user.uid, next);
  };


  const saveName = () => updateSettings({ ...workspace.settings, preferredName: name.trim() || undefined });
  const patchSettings = (patch: Partial<typeof workspace.settings>) =>
    updateSettings({ ...workspace.settings, ...patch });

  return (
    <Page>
      <ScrollView
        contentContainerStyle={[
          styles.screen,
          { paddingBottom: tabBarPad },
          workspace.settings.compactMode && styles.screenCompact,
        ]}
      >
        <Eyebrow>YOUR LIFEOS</Eyebrow>
        <Title>Settings</Title>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Profile</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{user.email}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            onBlur={saveName}
            placeholder="What should we call you?"
            placeholderTextColor={theme.muted}
            style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 12 }]}
          />
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="sliders" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Appearance</Text>
          </View>

          <View style={styles.themeRow}>
            <ThemeChoice
              label="Light"
              icon="sun"
              selected={themeMode === "light" || (themeMode === "system" && !dark)}
              activeColor={theme.accent}
              onPress={() => setThemeMode("light")}
              theme={theme}
            />
            <ThemeChoice
              label="Dark"
              icon="moon"
              selected={themeMode === "dark" || (themeMode === "system" && dark)}
              activeColor={theme.accent}
              onPress={() => setThemeMode("dark")}
              theme={theme}
            />
          </View>

          <Pressable
            onPress={() => setThemeMode("system")}
            style={[
              styles.deviceRow,
              {
                borderColor: themeMode === "system" ? theme.accent : theme.border,
                backgroundColor: themeMode === "system" ? theme.soft : theme.bg,
              },
            ]}
          >
            <Feather name="smartphone" size={15} color={themeMode === "system" ? theme.accent : theme.muted} />
            <Text style={{ color: themeMode === "system" ? theme.accent : theme.text, fontWeight: "700", fontSize: 13, flex: 1 }}>
              Match device
            </Text>
            {themeMode === "system" ? <Feather name="check" size={16} color={theme.accent} /> : null}
          </Pressable>

          <Text style={[styles.swatchLabel, { color: theme.muted }]}>Accent color</Text>
          <View style={styles.strips}>
            {STRIPS.map((strip) => {
              const selected = strip.id === picked.id;
              return (
                <Pressable key={strip.id} accessibilityLabel={strip.name} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => patchSettings({ accent: strip.accent })} style={({ pressed }) => [styles.strip, { opacity: pressed ? 0.7 : 1 }]}>
                  <View style={[styles.stripRing, { borderColor: selected ? theme.text : "transparent" }]}>
                    <View style={styles.stripPaint}>
                      {[0, 2, 3, 4, 6].map((shade) => <View key={shade} style={{ flex: 1, backgroundColor: strip.shades[shade].fill }} />)}
                    </View>
                  </View>
                  <Text numberOfLines={1} style={{ color: selected ? theme.text : theme.muted, fontSize: 12, fontWeight: selected ? "800" : "600" }}>{strip.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ color: theme.muted, fontSize: 12, marginTop: 6 }}>
            {IS_IPHONE ? "Colors all of LifeOS, and paints the Now menu to match." : "Colors all of LifeOS."}
          </Text>

          <Text style={[styles.swatchLabel, { color: theme.muted, marginTop: 16 }]}>Workspace colors</Text>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>
            Each environment gets its own tint. Tap Change to pick a new color.
          </Text>
          {(
            [
              ["life", "Life"],
              ["school", "School"],
              ["work", "Work"],
              ...(CAREER_IOS_ENABLED ? [["career", "Career"] as const] : []),
              ["studyAbroad", "Study Abroad"],
              ["treasuryOS", "Finance"],
              ["masterOS", "MasterOS"],
            ] as const
          ).map(([key, label]) => {
            const current = workspaceColorFor(workspace.settings, key);
            const editing = editingWorkspaceColor === key;
            return (
              <View key={key} style={{ marginBottom: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: editing ? 8 : 0 }}>
                  <View style={[styles.swatch, { backgroundColor: current, width: 22, height: 22, borderRadius: 11 }]} />
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13, flex: 1 }}>{label}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={editing ? `Done editing ${label} color` : `Change ${label} color`}
                    onPress={() => setEditingWorkspaceColor(open => (open === key ? null : key))}
                    style={{
                      borderWidth: 1,
                      borderColor: theme.border,
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      backgroundColor: theme.surface,
                    }}
                  >
                    <Text style={{ color: theme.text, fontSize: 12, fontWeight: "600" }}>{editing ? "Done" : "Change"}</Text>
                  </Pressable>
                </View>
                {editing ? (
                  <View style={styles.swatchGrid}>
                    {SPACE_COLORS.map((color) => {
                      const selected = color.toLowerCase() === current.toLowerCase();
                      return (
                        <Pressable
                          key={`${key}-${color}`}
                          accessibilityLabel={`Set ${label} color ${color}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => {
                            patchSettings({
                              workspaceColors: {
                                ...DEFAULT_WORKSPACE_COLORS,
                                ...workspace.settings.workspaceColors,
                                [key]: color,
                              },
                            });
                            setEditingWorkspaceColor(null);
                          }}
                          style={[
                            styles.swatch,
                            { backgroundColor: color },
                            selected && { borderColor: theme.text, borderWidth: 3 },
                          ]}
                        />
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          })}

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Compact mode</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>Tighten spacing when you want more on screen.</Text>
            </View>
            <Switch
              value={Boolean(workspace.settings.compactMode)}
              onValueChange={(value) => patchSettings({ compactMode: value })}
              trackColor={{ true: theme.accent }}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Reduce motion</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>Calmer transitions for lower sensory load.</Text>
            </View>
            <Switch
              value={Boolean(workspace.settings.reduceMotion)}
              onValueChange={(value) => patchSettings({ reduceMotion: value })}
              trackColor={{ true: theme.accent }}
            />
          </View>
        </Card>

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Focus defaults</Text>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>Used when converting ambient activity into full tasks.</Text>
          <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700", marginBottom: 6 }}>Default energy</Text>
          <SegmentedControl
            value={(workspace.settings.defaultEnergy ?? "Medium") as EnergyLevel}
            onChange={(v) => patchSettings({ defaultEnergy: v })}
            options={[{ key: "Low", label: "Low" }, { key: "Medium", label: "Medium" }, { key: "High", label: "High" }]}
          />
          <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700", marginTop: 12, marginBottom: 6 }}>Default focus minutes</Text>
          <TextInput
            value={String(workspace.settings.defaultFocusMinutes ?? 45)}
            onChangeText={(v) => patchSettings({ defaultFocusMinutes: Number(v.replace(/\D/g, "")) || 30 })}
            keyboardType="number-pad"
            style={[styles.input, { color: theme.text, borderColor: theme.border }]}
          />
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="zap" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Focus Enforcer</Text>
          </View>
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Enabled</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                Schedule starts, escalate delays, and optional live-photo checks.
              </Text>
            </View>
            <Switch
              value={fePrefs.enabled}
              onValueChange={(enabled) => patchFePrefs({ ...fePrefs, enabled })}
              trackColor={{ true: theme.accent }}
            />
          </View>
          <Text style={{ color: theme.muted, fontSize: 12, marginTop: 8 }}>
            Escalations at +{fePrefs.escalateOffsetsMin[0]} / +{fePrefs.escalateOffsetsMin[1]} / +
            {fePrefs.escalateOffsetsMin[2]} min (absolute from start)
          </Text>
          <Pressable
            onPress={() => navigation.navigate("FocusEnforcerHistory")}
            style={[styles.notifRow, { borderColor: theme.border, backgroundColor: theme.bg }]}
          >
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>History</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>On-time rate and past sessions</Text>
            </View>
            <Feather name="chevron-right" size={18} color={theme.muted} />
          </Pressable>
        </Card>

        <Card>
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Week starts Monday</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>Applies to the Calendar month grid.</Text>
            </View>
            <Switch
              value={Boolean(workspace.settings.weekStartsMonday)}
              onValueChange={(v) => patchSettings({ weekStartsMonday: v })}
              trackColor={{ true: theme.accent }}
            />
          </View>
          <Text style={{ color: theme.text, fontSize: 12, fontWeight: "700", marginTop: 14, marginBottom: 6 }}>
            Default calendar view
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>
            Opens Calendar on this tab first.
          </Text>
          <SegmentedControl
            value={
              (workspace.settings.defaultCalendarView === "month" ||
              workspace.settings.defaultCalendarView === "day" ||
              workspace.settings.defaultCalendarView === "upcoming"
                ? workspace.settings.defaultCalendarView
                : "upcoming") as CalendarDefaultView
            }
            onChange={(v) => patchSettings({ defaultCalendarView: v })}
            options={[
              { key: "upcoming" as const, label: "Upcoming" },
              { key: "month" as const, label: "Month" },
              { key: "day" as const, label: "Day" },
            ]}
          />
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="bell" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Notifications</Text>
          </View>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
            Due dates, deadlines, calendar, and focus — without spam.
          </Text>
          <Pressable
            onPress={() => navigation.navigate("NotificationSettings")}
            style={[styles.notifRow, { borderColor: theme.border, backgroundColor: theme.bg }]}
          >
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>
                {notifPrefs.enabled ? "Alerts on" : "Alerts off"}
              </Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>Categories, timing, and system permission</Text>
            </View>
            <Feather name="chevron-right" size={18} color={theme.muted} />
          </Pressable>
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="layers" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Environments</Text>
          </View>
          <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 8 }}>
            {CAREER_IOS_ENABLED || CAREER_PAGE_ENABLED
              ? "Home, School, and Career are free. Work, Finance and MasterOS need LifeOS Pro."
              : "Home and School are free. Work, Finance and MasterOS need LifeOS Pro."}
          </Text>
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>HomeOS</Text>
            </View>
            <Switch
              value={workspace.settings.enableLifeOS !== false}
              onValueChange={(value) => patchSettings({ enableLifeOS: value })}
              trackColor={{ true: theme.accent }}
            />
          </View>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>School</Text>
            </View>
            <Switch
              value={workspace.settings.enableSchoolOS !== false}
              onValueChange={(value) => patchSettings({ enableSchoolOS: value })}
              trackColor={{ true: theme.accent }}
            />
          </View>
          {CAREER_IOS_ENABLED || CAREER_PAGE_ENABLED ? (
            <>
              <View style={[styles.divider, { backgroundColor: theme.border }]} />
              <View style={styles.settingRow}>
                <View style={styles.grow}>
                  <Text style={{ color: theme.text, fontWeight: "800" }}>Career</Text>
                  <Text style={{ color: theme.muted, fontSize: 12 }}>Job search pipeline — free hub</Text>
                </View>
                <Switch
                  value={workspace.settings.enableCareerOS !== false}
                  onValueChange={(value) => patchSettings({ enableCareerOS: value })}
                  trackColor={{ true: theme.accent }}
                />
              </View>
            </>
          ) : null}
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Work · Pro</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {hubsUnlocked ? "Show the Work tab and hub" : "Unlock with LifeOS Pro"}
              </Text>
            </View>
            <Switch
              value={hubsUnlocked && workspace.settings.enableWorkOS !== false}
              onValueChange={(value) => {
                if (!hubsUnlocked && value) {
                  Alert.alert("LifeOS Pro", "Work is a Pro hub. Open the Work tab to subscribe or redeem a promo.");
                  navigation.navigate("WorkTab");
                  return;
                }
                patchSettings({ enableWorkOS: value });
              }}
              trackColor={{ true: theme.accent }}
            />
          </View>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Timesheet</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>Show the clock-in bar on Now</Text>
            </View>
            <Switch
              accessibilityLabel="Timesheet on Now"
              value={workspace.settings.showTimesheet ?? workspace.timeTracking.workHours?.enabled ?? false}
              onValueChange={(value) => patchSettings({ showTimesheet: value })}
              trackColor={{ true: theme.accent }}
            />
          </View>
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>Finance · Pro</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>What&apos;s safe to spend, bills and budget</Text>
            </View>
            <Switch
              accessibilityLabel="Finance"
              value={hubsUnlocked && workspace.settings.enableTreasuryOS !== false}
              onValueChange={(value) => {
                if (!hubsUnlocked && value) {
                  Alert.alert("LifeOS Pro", "Finance is a Pro hub. Subscribe or redeem a promo to enable it.");
                  navigation.navigate("WorkTab");
                  return;
                }
                patchSettings({ enableTreasuryOS: value });
              }}
              trackColor={{ true: theme.accent }}
            />
          </View>
          {hubsUnlocked && workspace.settings.enableTreasuryOS !== false ? (
            <Pressable accessibilityRole="button" onPress={() => navigation.navigate("FinanceTab", { lockAt: Date.now() })} style={[styles.settingRow, { minHeight: 44, marginTop: 10 }]}>
              <View style={styles.grow}>
                <Text style={{ color: theme.text, fontWeight: "800" }}>Lock Finance</Text>
                <Text style={{ color: theme.muted, fontSize: 12 }}>PIN and Face ID</Text>
              </View>
              <Feather name="chevron-right" size={18} color={theme.muted} />
            </Pressable>
          ) : null}
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.settingRow}>
            <View style={styles.grow}>
              <Text style={{ color: theme.text, fontWeight: "800" }}>MasterOS · Pro</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>
                {isTablet ? "Teaching on iPad — native Hub, Teach, Whiteboard, Grade" : "iPad only · use web at /masteros on desktop"}
              </Text>
            </View>
            <Switch
              value={hubsUnlocked && workspace.settings.enableMasterOS !== false}
              onValueChange={(value) => {
                if (!hubsUnlocked && value) {
                  Alert.alert("LifeOS Pro", "MasterOS is a Pro hub. Subscribe or redeem a promo to enable it.");
                  navigation.navigate("WorkTab");
                  return;
                }
                patchSettings({ enableMasterOS: value });
              }}
              trackColor={{ true: theme.accent }}
            />
          </View>
          {hubsUnlocked && workspace.settings.enableMasterOS !== false && isTablet ? (
            <View style={{ marginTop: 12 }}>
              <ActionButton
                label="Open MasterOS"
                icon="book-open"
                onPress={() => navigation.navigate("MasterOS")}
              />
            </View>
          ) : null}
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="map" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Intro</Text>
          </View>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
            Replay the short first-run walkthrough — name, spaces, and a first move.
          </Text>
          <View style={{ marginTop: 14 }}>
            <ActionButton
              label="Show intro again"
              icon="play"
              quiet
              onPress={() => {
                // Local replay flag — do not rely on clearing Firebase settings
                // (silent sync was restoring onboardingCompletedAt and killing the flow).
                startOnboardingReplay();
              }}
            />
          </View>
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="star" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Plan & billing</Text>
          </View>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
            {entitlementStatusLabel(workspace.settings.entitlement)}
            {hubsUnlocked && entitlementExpiry ? ` · until ${entitlementExpiry}` : ""}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12, lineHeight: 17, marginTop: 8 }}>
            Home and School are free. Pro hubs: $4.99/month, $49.99/year, or $99.99 lifetime.
          </Text>
          <TextInput
            value={promo}
            onChangeText={setPromo}
            placeholder="Enter promo code"
            placeholderTextColor={theme.muted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 12 }]}
          />
          <View style={{ marginTop: 12 }}>
            <ActionButton
              label="Redeem promo"
              icon="gift"
              quiet
              onPress={() => {
                const result = redeemPromoCode(promo);
                if (!result.ok) {
                  Alert.alert("Promo code", result.error);
                  return;
                }
                void updateSettings({ ...workspace.settings, entitlement: result.entitlement });
                setPromo("");
                Alert.alert(
                  "Unlocked",
                  result.entitlement.expiresAt
                    ? "Paid hubs are unlocked for one year."
                    : "LifeOS Pro unlocked for life.",
                );
              }}
            />
          </View>
        </Card>

        <Card>
          <View style={styles.sectionHead}>
            <View style={[styles.sectionIcon, { backgroundColor: theme.soft }]}>
              <Feather name="archive" size={14} color={theme.accent} />
            </View>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Archives</Text>
          </View>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
            Done and canceled tasks are kept in Settings → Archives on the web. Go to the web to see archived tasks.
          </Text>
          <View style={{ marginTop: 14 }}>
            <ActionButton
              label="Open archives on web"
              icon="external-link"
              quiet
              onPress={() => WebBrowser.openBrowserAsync(`${API_BASE}/?view=Settings`)}
            />
          </View>
        </Card>

        {CAREER_PAGE_ENABLED ? (
          <Card>
            <Text style={[styles.cardLabel, { color: theme.text }]}>Careers</Text>
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
              Your job search at a glance. Read-only for now.
            </Text>
            <View style={[styles.row, { marginTop: 14 }]}>
              <ActionButton label="Open Careers" icon="briefcase" quiet onPress={() => navigation.navigate("CareerPage")} />
            </View>
          </Card>
        ) : null}

        <Card>
          <Text style={[styles.cardLabel, { color: theme.text }]}>Data</Text>
          <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>
            {accountLabel}. Your mobile app reads and updates the exact same private Firebase data as LifeOS on the web (
            <Text style={{ color: theme.accent }}>lifeos-mu-three.vercel.app</Text>).
          </Text>
          {looksLikeEmptyAppleAccount ? (
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18, marginTop: 10 }}>
              This Apple account looks empty. If you already use LifeOS with Google on the web, sign out and tap Continue
              with Google to open that workspace — Apple and Google are separate accounts.
            </Text>
          ) : null}
          <View style={[styles.row, { marginTop: 14 }]}>
            <ActionButton label="Sync now" icon="refresh-cw" quiet onPress={sync} />
            <ActionButton
              label="Widget check"
              icon="grid"
              quiet
              onPress={async () => {
                let d;
                try {
                  d = await diagnoseWidgetSnapshot(workspace);
                } catch (error) {
                  Alert.alert("Widget check", `Check threw: ${error instanceof Error ? error.message : String(error)}`);
                  return;
                }
                Alert.alert(
                  "Widget check",
                  [
                    `Platform: ${d.platform}`,
                    `Native module loaded: ${d.nativeLoaded}`,
                    `Wrote snapshot: ${d.wrote}${d.writeError ? ` (${d.writeError})` : ""}`,
                    `Tasks in snapshot: ${d.snapshotTasks}`,
                    `Read back from App Group: ${d.readBackFound}`,
                    d.readBackFound ? `Read-back tasks: ${d.readBackTasks}` : null,
                    d.readBackFound ? `Read-back time: ${d.readBackUpdatedAt}` : null,
                  ]
                    .filter(Boolean)
                    .join("\n"),
                );
              }}
            />
            <ActionButton label="Sign out" icon="log-out" quiet danger onPress={() => signOut(auth)} />
          </View>
        </Card>
      </ScrollView>
    </Page>
  );
}

function ThemeChoice({
  label,
  icon,
  selected,
  activeColor,
  onPress,
  theme,
}: {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  selected: boolean;
  activeColor: string;
  onPress: () => void;
  theme: { text: string; muted: string; border: string; surface: string; soft: string };
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.themeChoice,
        {
          borderColor: selected ? activeColor : theme.border,
          backgroundColor: selected ? `${activeColor}18` : theme.surface,
        },
      ]}
    >
      <Feather name={icon} size={16} color={selected ? activeColor : theme.muted} />
      <Text style={{ color: selected ? activeColor : theme.text, fontWeight: "800", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, paddingBottom: 28, gap: 16 },
  screenCompact: { padding: 14, gap: 12 },
  cardLabel: { fontSize: 16, fontWeight: "800" },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  sectionIcon: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  notifRow: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  themeRow: { flexDirection: "row", gap: 10, marginTop: 8 },
  themeChoice: {
    flex: 1,
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  deviceRow: {
    marginTop: 10,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  swatchLabel: { fontSize: 12, fontWeight: "700", marginTop: 14, marginBottom: 8 },
  strips: { flexDirection: "row", gap: 6 },
  strip: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  stripRing: { alignSelf: "stretch", borderWidth: 2.5, borderRadius: 16, padding: 2.5 },
  stripPaint: { height: 84, borderRadius: 11, overflow: "hidden" },
  swatchGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "transparent" },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 14 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  settingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
});
