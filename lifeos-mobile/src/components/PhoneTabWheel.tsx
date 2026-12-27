import Feather from "@expo/vector-icons/Feather";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutRectangle,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
} from "react-native";
import { useLifeOS } from "../lib/LifeOSContext";
import { PAGE_COLORS } from "../lib/theme";
import { AnchoredPopover } from "./AnchoredPopover";

type Route = BottomTabBarProps["state"]["routes"][number];

type Props = {
  routes: Route[];
  activeKey?: string;
  descriptors: BottomTabBarProps["descriptors"];
  goTo: (route: Route) => void;
};

const CELL_W = 100;
const BAR_H = 64;
/** Border plus padding on both sides, so the pill sits evenly inside the bar. */
const BAR_INSET = 14;

const isPage = (route: Route) => route.name in PAGE_COLORS;

/**
 * iPhone tab bar, modeled on the Camera mode picker. The pill stays centered and the
 * tabs slide under it; whichever one stops in the pill opens. All the pages share one
 * tab with a paint strip menu. Home and the enabled environments follow it.
 */
export function PhoneTabWheel({ routes, activeKey, descriptors, goTo }: Props) {
  const { theme, workspace } = useLifeOS();
  const { width: windowW } = useWindowDimensions();
  const reduceMotion = Boolean(workspace.settings.reduceMotion);

  const pages = routes.filter(isPage);
  const active = routes.find((route) => route.key === activeKey);
  const activePage = active && isPage(active) ? active.key : undefined;

  // The page tab keeps showing the last page while an environment is open.
  const [lastPage, setLastPage] = useState(activePage ?? pages[0]?.key);
  useEffect(() => {
    if (activePage) setLastPage(activePage);
  }, [activePage]);
  const pageKey = activePage ?? lastPage;

  const cells = routes.filter((route) => route.key === pageKey || !isPage(route));
  cells.sort((a, b) => Number(isPage(b)) - Number(isPage(a)));
  const activeIndex = Math.max(0, cells.findIndex((route) => route.key === activeKey));

  // Rests three tabs wide and stretches to the full width while a finger is sliding it.
  const fullW = windowW - 28;
  const restW = Math.min(fullW, CELL_W * 3 + BAR_INSET);
  const stretch = useRef(new Animated.Value(0)).current;
  const setStretched = (on: boolean) => {
    if (reduceMotion) return;
    Animated.timing(stretch, { toValue: on ? 1 : 0, duration: 220, useNativeDriver: false }).start();
  };

  const scrollRef = useRef<ScrollView>(null);
  const scrollX = useRef(new Animated.Value(activeIndex * CELL_W)).current;
  const [initialX] = useState(activeIndex * CELL_W);
  useEffect(() => {
    scrollRef.current?.scrollTo({ x: activeIndex * CELL_W, animated: !reduceMotion });
  }, [activeIndex, reduceMotion]);

  const settle = (x: number) => {
    setStretched(false);
    const route = cells[Math.min(cells.length - 1, Math.max(0, Math.round(x / CELL_W)))];
    if (route && route.key !== activeKey) goTo(route);
  };
  const onScrollEndDrag = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, targetContentOffset } = e.nativeEvent;
    // Released right on a tab: no momentum follows, so settle here.
    if (targetContentOffset && Math.abs(targetContentOffset.x - contentOffset.x) < 1) settle(contentOffset.x);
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
      <Animated.View
        style={[
          styles.bar,
          {
            width: stretch.interpolate({ inputRange: [0, 1], outputRange: [restW, fullW] }),
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
        ]}
      >
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={CELL_W}
          decelerationRate="fast"
          contentOffset={{ x: initialX, y: 0 }}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
          onScrollBeginDrag={() => setStretched(true)}
          onScrollEndDrag={onScrollEndDrag}
          onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
          style={{ width: fullW, flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: (fullW - CELL_W) / 2 }}
        >
          {cells.map((route) => {
            const focused = route.key === activeKey;
            const page = isPage(route);
            const nested = (route.state?.index ?? 0) > 0;
            return (
              <View key={page ? "page" : route.key} ref={page ? pageCellRef : undefined} collapsable={false} style={styles.cell}>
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
                    style={styles.caret}
                  >
                    <Feather name="chevron-down" size={15} color={theme.muted} />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </Animated.ScrollView>

        {/* The pill: a second, colored copy of the tabs, seen only through the pill. Taps pass through it. */}
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.pill, { backgroundColor: (active && PAGE_COLORS[active.name]?.fill) ?? theme.surface }]}
        >
          <Animated.View style={[styles.lens, { transform: [{ translateX: Animated.multiply(scrollX, -1) }] }]}>
            {cells.map((route) => {
              const shade = PAGE_COLORS[route.name];
              const color = shade?.ink ?? theme.accent;
              return (
                // theme.soft can be see-through, so it sits on a solid surface.
                <View key={route.key} style={{ backgroundColor: theme.surface }}>
                  <View style={[styles.cell, { backgroundColor: shade?.fill ?? theme.soft }]}>
                    <View style={styles.face}>{face(route, color)}</View>
                    {isPage(route) ? (
                      <View style={styles.caret}>
                        <Feather name="chevron-down" size={15} color={color} />
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </Animated.View>
          <View style={[StyleSheet.absoluteFill, styles.pillEdge, { borderColor: `${theme.text}22` }]} />
        </View>
      </Animated.View>

      <AnchoredPopover
        visible={menuAnchor !== null}
        onClose={() => setMenuAnchor(null)}
        anchor={menuAnchor}
        width={220}
        align="center"
        style={styles.menu}
      >
        {pages.map((route) => {
          const options = descriptors[route.key]?.options ?? {};
          const shade = PAGE_COLORS[route.name];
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
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  cell: { width: CELL_W, height: BAR_H - BAR_INSET, flexDirection: "row", alignItems: "center" },
  face: { flex: 1, minWidth: 0, height: "100%", alignItems: "center", justifyContent: "center", gap: 2 },
  label: { fontSize: 10, fontWeight: "700", letterSpacing: 0.1 },
  caret: { width: 30, height: "100%", justifyContent: "center" },
  pill: {
    position: "absolute",
    width: CELL_W,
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
