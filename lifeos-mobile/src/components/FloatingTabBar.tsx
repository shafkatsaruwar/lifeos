import Feather from "@expo/vector-icons/Feather";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type LayoutRectangle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLifeOS } from "../lib/LifeOSContext";
import { CAREER_IOS_ENABLED } from "../lib/careerFlag";
import { useLayout } from "../lib/layout";
import { PAGE_COLORS } from "../lib/theme";
import { AnchoredPopover } from "./AnchoredPopover";

const PILL_H = 64;
const IS_IPHONE = Platform.OS === "ios" && !Platform.isPad;
/** iPhone: these share one pill with a page menu. Home and the environments keep their own tab. */
const PAGE_TABS = ["NowTab", "TasksTab", "ListsTab", "CalendarTab", "KeptTab", "LibraryTab"];

function isHidden(options: BottomTabBarProps["descriptors"][string]["options"]) {
  const style = options.tabBarItemStyle as { display?: string } | undefined;
  return style?.display === "none";
}

/**
 * Floating tab bar — idle tabs are muted; the selected tab uses its page shade or the app accent.
 * iPhone folds the page tabs into one pill with a menu; other devices show every tab.
 * Pressable + RN Animated only (no Reanimated worklets).
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { theme, workspace } = useLifeOS();
  const insets = useSafeAreaInsets();
  const { isTablet } = useLayout();
  const reduceMotion = Boolean(workspace.settings.reduceMotion);

  const visible = state.routes.filter((route) => {
    if (!CAREER_IOS_ENABLED && route.name === "CareerTab") return false;
    return !isHidden(descriptors[route.key]?.options);
  });
  const activeKey = state.routes[state.index]?.key;
  const activeHidden = Boolean(activeKey) && !visible.some((route) => route.key === activeKey);
  const activeName = state.routes[state.index]?.name;

  // The page pill keeps showing the last page while an environment is open.
  const [lastPage, setLastPage] = useState(PAGE_TABS[0]);
  useEffect(() => {
    if (activeName && PAGE_TABS.includes(activeName)) setLastPage(activeName);
  }, [activeName]);
  const pageName = activeName && PAGE_TABS.includes(activeName) ? activeName : lastPage;
  const pages = IS_IPHONE ? visible.filter((route) => PAGE_TABS.includes(route.name)) : [];
  const cells = IS_IPHONE
    ? [
        ...pages.filter((route) => route.name === pageName),
        ...visible.filter((route) => !PAGE_TABS.includes(route.name)),
      ]
    : visible;
  const activeIndex = Math.max(
    0,
    cells.findIndex((route) => route.key === activeKey),
  );

  // iPhone pages each have an amber shade; environments and other devices use the app accent.
  const activeShade = IS_IPHONE && activeName ? PAGE_COLORS[activeName] : undefined;
  const pagePillRef = useRef<View>(null);
  const [menuAnchor, setMenuAnchor] = useState<LayoutRectangle | null>(null);
  const openMenu = () =>
    pagePillRef.current?.measureInWindow((x, y, width, height) => setMenuAnchor({ x, y, width, height }));

  const [trackWidth, setTrackWidth] = useState(0);
  const indexAnim = useRef(new Animated.Value(activeIndex)).current;
  const tabW = trackWidth / Math.max(cells.length, 1);

  const firstVisibleName = visible[0]?.name;
  useEffect(() => {
    if (!activeHidden || !firstVisibleName) return;
    navigation.navigate(firstVisibleName);
  }, [activeHidden, firstVisibleName, navigation]);

  useEffect(() => {
    if (reduceMotion) {
      indexAnim.setValue(activeIndex);
      return;
    }
    Animated.spring(indexAnim, {
      toValue: activeIndex,
      useNativeDriver: true,
      friction: 7,
      tension: 80,
    }).start();
  }, [activeIndex, indexAnim, reduceMotion]);

  const goTo = (route: (typeof visible)[number]) => {
    const event = navigation.emit({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });
    if (!event.defaultPrevented && state.routes[state.index]?.key !== route.key) {
      navigation.navigate(route.name);
    }
  };

  const lightTranslateX = Animated.multiply(indexAnim, tabW);

  const onTrackLayout = (e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  };

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: theme.bg,
          paddingBottom: Math.max(insets.bottom, 10),
          borderTopColor: theme.border,
        },
      ]}
    >
      <View
        style={[
          styles.pill,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <View onLayout={onTrackLayout} style={styles.track}>
          {trackWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.light,
                {
                  width: tabW,
                  borderColor: activeShade ? `${activeShade.ink}33` : `${theme.accent}55`,
                  backgroundColor: activeShade?.fill ?? theme.soft,
                  transform: [{ translateX: lightTranslateX }],
                },
              ]}
            />
          ) : null}
          {cells.map((route, index) => {
            const options = descriptors[route.key]?.options ?? {};
            const label =
              typeof options.tabBarLabel === "string"
                ? options.tabBarLabel
                : options.title ?? route.name;
            const focused = index === activeIndex;
            const color = focused ? activeShade?.ink ?? theme.accent : theme.muted;
            const iconName = (options.tabBarIcon
              ? undefined
              : "circle") as keyof typeof Feather.glyphMap;
            if (IS_IPHONE && index === 0) {
              const nested = (route.state?.index ?? 0) > 0;
              return (
                <View key="pages" ref={pagePillRef} collapsable={false} style={styles.pagePill}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={focused ? { selected: true } : {}}
                    accessibilityLabel={String(label)}
                    onPress={() => (focused && !nested ? openMenu() : goTo(route))}
                    style={styles.item}
                  >
                    {options.tabBarIcon?.({ focused, color, size: 20 })}
                    <Text numberOfLines={1} style={[styles.label, { color }]}>
                      {String(label)}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Choose a page"
                    accessibilityState={{ expanded: menuAnchor !== null }}
                    onPress={openMenu}
                    style={[styles.pagePillCaret, { width: Math.min(34, tabW * 0.28) }]}
                  >
                    <Feather name="chevron-down" size={15} color={color} />
                  </Pressable>
                </View>
              );
            }
            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={focused ? { selected: true } : {}}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? String(label)}
                onPress={() => goTo(route)}
                onLongPress={() =>
                  navigation.emit({ type: "tabLongPress", target: route.key })
                }
                style={styles.item}
              >
                {options.tabBarIcon
                  ? options.tabBarIcon({ focused, color, size: isTablet ? 22 : 20 })
                  : (
                    <Feather name={iconName} size={20} color={color} />
                  )}
                <Text numberOfLines={1} style={[styles.label, { color }]}>
                  {String(label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <AnchoredPopover
        visible={menuAnchor !== null}
        onClose={() => setMenuAnchor(null)}
        anchor={menuAnchor}
        width={220}
        align="leading"
        style={styles.menu}
      >
        {pages.map((route) => {
          const options = descriptors[route.key]?.options ?? {};
          const selected = route.name === pageName;
          const shade = PAGE_COLORS[route.name];
          return (
            <Pressable
              key={route.key}
              accessibilityRole="menuitem"
              accessibilityLabel={options.title ?? route.name}
              accessibilityState={{ selected }}
              onPress={() => {
                setMenuAnchor(null);
                goTo(route);
              }}
              style={({ pressed }) => [
                styles.menuRow,
                { backgroundColor: shade.fill, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              {options.tabBarIcon?.({ focused: selected, color: shade.ink, size: 20 })}
              <View style={styles.menuText}>
                <Text style={[styles.menuLabel, { color: shade.ink }]}>{options.title ?? route.name}</Text>
                <Text style={[styles.menuPaint, { color: shade.ink }]}>{shade.paint}</Text>
              </View>
              {selected ? <Feather name="check" size={18} color={shade.ink} /> : null}
            </Pressable>
          );
        })}
      </AnchoredPopover>
    </View>
  );
}

export const FLOATING_TAB_BAR_HEIGHT = PILL_H + 22;

export function useFloatingTabBarContentPadding(extra = 16) {
  return Math.max(8, extra);
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pill: {
    height: PILL_H,
    width: "100%",
    borderRadius: 999,
    borderWidth: 1,
    overflow: "hidden",
    paddingHorizontal: 6,
    paddingVertical: 6,
    justifyContent: "center",
  },
  track: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  light: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  item: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    zIndex: 1,
  },
  pagePill: { flex: 1, minWidth: 0, height: "100%", flexDirection: "row", alignItems: "center", zIndex: 1 },
  pagePillCaret: { height: "100%", justifyContent: "center" },
  /** Paint strip: the bands run edge to edge. */
  menu: { paddingVertical: 0 },
  menuRow: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18 },
  menuText: { flex: 1, gap: 1 },
  menuLabel: { fontSize: 16, fontWeight: "700" },
  menuPaint: { fontSize: 11, fontWeight: "500", letterSpacing: 0.2 },
  label: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
});
