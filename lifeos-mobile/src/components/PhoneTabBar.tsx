import Feather from "@expo/vector-icons/Feather";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutRectangle,
} from "react-native";
import { useLifeOS } from "../lib/LifeOSContext";
import { PAGE_TABS, pageShades } from "../lib/strips";
import type { Theme } from "../lib/theme";
import { AnchoredPopover } from "./AnchoredPopover";

type Route = BottomTabBarProps["state"]["routes"][number];

type Props = {
  theme: Theme;
  routes: Route[];
  activeKey?: string;
  descriptors: BottomTabBarProps["descriptors"];
  goTo: (route: Route) => void;
};

const BAR_H = 64;
/** Border plus padding on both sides, so the pill sits evenly inside the bar. */
const BAR_INSET = 14;

const isPage = (route: Route) => PAGE_TABS.includes(route.name);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * iPhone tab bar. The tabs stay put and only the pill moves: drag it over the tabs and
 * the one it stops on opens. All the pages share one tab with a paint strip menu.
 * Home and the enabled environments follow it.
 */
export function PhoneTabBar({ theme, routes, activeKey, descriptors, goTo }: Props) {
  const { workspace } = useLifeOS();
  const { width: windowW } = useWindowDimensions();
  const reduceMotion = Boolean(workspace.settings.reduceMotion);

  const shades = pageShades(workspace.settings.accent);

  const pages = routes.filter(isPage);
  const active = routes.find((route) => route.key === activeKey);
  const activePage = active && isPage(active) ? active.key : undefined;

  // The page tab keeps showing the last page while an environment is open.
  const [lastPage, setLastPage] = useState(activePage ?? pages[0]?.key);
  useEffect(() => {
    // Settings is somewhere you pop into, so the tab goes back to the page before it.
    if (activePage && active?.name !== "SettingsTab") setLastPage(activePage);
  }, [activePage, active?.name]);
  const pageKey = activePage ?? lastPage;

  const cells = routes.filter((route) => route.key === pageKey || !isPage(route));
  cells.sort((a, b) => Number(isPage(b)) - Number(isPage(a)));
  const activeIndex = Math.max(0, cells.findIndex((route) => route.key === activeKey));

  const barW = windowW - 28;
  const cellW = (barW - BAR_INSET) / cells.length;
  const caretW = Math.min(34, cellW * 0.28);

  const pillX = useRef(new Animated.Value(activeIndex * cellW)).current;
  const movePillTo = (index: number) => {
    if (reduceMotion) pillX.setValue(index * cellW);
    else Animated.spring(pillX, { toValue: index * cellW, useNativeDriver: true, friction: 9, tension: 90, overshootClamping: true }).start();
  };
  useEffect(() => {
    movePillTo(activeIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, cellW]);

  // The responder is made once, so it reads the latest values from here.
  const latest = { activeIndex, cellW, cells, goTo, movePillTo };
  const live = useRef(latest);
  live.current = latest;
  const pan = useRef(
    PanResponder.create({
      // Taps go to the tabs; a sideways drag anywhere on the bar moves the pill.
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 5 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => pillX.setValue(dragX(g.dx)),
      onPanResponderRelease: (_, g) => {
        const { activeIndex: from, cellW: w, cells: tabs, goTo: open, movePillTo: move } = live.current;
        // A quick flick carries the pill a little further.
        const index = Math.round(clamp(dragX(g.dx) + g.vx * 80, 0, (tabs.length - 1) * w) / w);
        move(index);
        if (index !== from) open(tabs[index]);
      },
      onPanResponderTerminate: () => live.current.movePillTo(live.current.activeIndex),
    }),
  ).current;
  const dragX = (dx: number) => {
    const { activeIndex: from, cellW: w, cells: tabs } = live.current;
    return clamp(from * w + dx, 0, (tabs.length - 1) * w);
  };

  const pageCellRef = useRef<View>(null);
  const [menuAnchor, setMenuAnchor] = useState<LayoutRectangle | null>(null);
  const openMenu = () =>
    pageCellRef.current?.measureInWindow((x, y, width, height) => setMenuAnchor({ x, y, width, height }));

  const face = (route: Route, color: string) => {
    const options = descriptors[route.key]?.options ?? {};
    return (
      <>
        {options.tabBarIcon?.({ focused: route.key === activeKey, color, size: 20 })}
        <Text numberOfLines={1} style={[styles.label, { color }]}>
          {typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title ?? route.name}
        </Text>
      </>
    );
  };

  return (
    <>
      <View {...pan.panHandlers} style={[styles.bar, { width: barW, backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.row}>
          {cells.map((route) => {
            const focused = route.key === activeKey;
            const page = isPage(route);
            const nested = (route.state?.index ?? 0) > 0;
            return (
              <View key={page ? "page" : route.key} ref={page ? pageCellRef : undefined} collapsable={false} style={[styles.cell, { width: cellW }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={String(descriptors[route.key]?.options.title ?? route.name)}
                  onPress={() => (page && focused && !nested ? openMenu() : goTo(route))}
                  style={styles.face}
                >
                  {face(route, theme.muted)}
                </Pressable>
                {page ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Choose a page"
                    accessibilityState={{ expanded: menuAnchor !== null }}
                    onPress={openMenu}
                    style={[styles.caret, { width: caretW }]}
                  >
                    <Feather name="chevron-down" size={15} color={theme.muted} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>

        {/* The pill: a window onto a second, colored copy of the tabs. Taps pass through it. */}
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.pill, { width: cellW, transform: [{ translateX: pillX }] }]}
        >
          <Animated.View style={[styles.lens, { transform: [{ translateX: Animated.multiply(pillX, -1) }] }]}>
            {cells.map((route) => {
              const shade = shades[route.name];
              const color = shade?.ink ?? theme.accent;
              return (
                // theme.soft can be see-through, so it sits on a solid surface.
                <View key={route.key} style={{ backgroundColor: theme.surface }}>
                  <View style={[styles.cell, { width: cellW, backgroundColor: shade?.fill ?? theme.soft }]}>
                    <View style={styles.face}>{face(route, color)}</View>
                    {isPage(route) ? (
                      <View style={[styles.caret, { width: caretW }]}>
                        <Feather name="chevron-down" size={15} color={color} />
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Animated.View>
          <View style={[StyleSheet.absoluteFill, styles.pillEdge, { borderColor: `${theme.text}22` }]} />
        </Animated.View>
      </View>

      <AnchoredPopover
        visible={menuAnchor !== null}
        onClose={() => setMenuAnchor(null)}
        anchor={menuAnchor}
        width={264}
        align="leading"
        style={styles.menu}
      >
        {pages.map((route) => {
          const options = descriptors[route.key]?.options ?? {};
          const shade = shades[route.name];
          const selected = route.key === pageKey;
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
              style={({ pressed }) => [styles.menuRow, { backgroundColor: shade.fill, opacity: pressed ? 0.8 : 1 }]}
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
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: BAR_H,
    borderRadius: 999,
    borderWidth: 1,
    padding: BAR_INSET / 2 - 1,
  },
  row: { flexDirection: "row" },
  cell: { height: BAR_H - BAR_INSET, flexDirection: "row", alignItems: "center" },
  face: { flex: 1, minWidth: 0, height: "100%", alignItems: "center", justifyContent: "center", gap: 2 },
  label: { fontSize: 10, fontWeight: "700", letterSpacing: 0.1 },
  caret: { height: "100%", justifyContent: "center" },
  pill: {
    position: "absolute",
    left: BAR_INSET / 2 - 1,
    top: BAR_INSET / 2 - 1,
    height: BAR_H - BAR_INSET,
    borderRadius: 999,
    overflow: "hidden",
  },
  pillEdge: { borderRadius: 999, borderWidth: 1.5 },
  lens: { position: "absolute", left: 0, top: 0, bottom: 0, flexDirection: "row" },
  /** Paint strip: the bands run edge to edge. */
  menu: { paddingVertical: 0 },
  menuRow: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18 },
  menuText: { flex: 1, gap: 1 },
  menuLabel: { fontSize: 16, fontWeight: "700" },
  menuPaint: { fontSize: 11, fontWeight: "500", letterSpacing: 0.2 },
});
