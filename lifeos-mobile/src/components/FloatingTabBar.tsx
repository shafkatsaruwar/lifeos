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
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLifeOS } from "../lib/LifeOSContext";
import { CAREER_IOS_ENABLED } from "../lib/careerFlag";
import { houseColors, skyName, useMinute } from "../lib/house";
import { useLayout } from "../lib/layout";
import { sabrTheme } from "../lib/theme";
import { PhoneTabBar } from "./PhoneTabBar";

const PILL_H = 64;
const IS_IPHONE = Platform.OS === "ios" && !Platform.isPad;

function isHidden(options: BottomTabBarProps["descriptors"][string]["options"]) {
  const style = options.tabBarItemStyle as { display?: string } | undefined;
  return style?.display === "none";
}

/**
 * Floating tab bar — idle tabs are muted; the selected tab uses the app accent.
 * iPhone gets the PhoneTabBar with a draggable pill; other devices show every tab.
 * Pressable + RN Animated only (no Reanimated worklets).
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { theme: appTheme, dark, workspace } = useLifeOS();
  const insets = useSafeAreaInsets();
  const { isTablet } = useLayout();
  const reduceMotion = Boolean(workspace.settings.reduceMotion);

  const visible = state.routes.filter((route) => {
    if (!CAREER_IOS_ENABLED && route.name === "CareerTab") return false;
    return !isHidden(descriptors[route.key]?.options);
  });
  const activeKey = state.routes[state.index]?.key;
  // On the house itself, the bar stands on the same ground and matches the sky.
  const activeRoute = state.routes[state.index];
  const atHouse = activeRoute?.name === "LifeTab" && !(activeRoute.state?.index ?? 0);
  const house = houseColors(skyName(useMinute()), workspace.settings.accent);
  const theme = atHouse
    ? { ...appTheme, bg: house.ground, border: house.barBorder, surface: house.bar, soft: house.barOn, accent: house.barOnInk, muted: house.barOff, text: house.text }
    : activeRoute?.name === "SabrTab" ? sabrTheme(dark) : appTheme;
  const activeHidden = Boolean(activeKey) && !visible.some((route) => route.key === activeKey);
  const activeIndex = Math.max(
    0,
    visible.findIndex((route) => route.key === activeKey),
  );

  const [trackWidth, setTrackWidth] = useState(0);
  const indexAnim = useRef(new Animated.Value(activeIndex)).current;
  const tabW = trackWidth / Math.max(visible.length, 1);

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
          borderTopColor: atHouse ? theme.bg : theme.border,
        },
      ]}
    >
      {IS_IPHONE ? (
        <PhoneTabBar theme={theme} routes={visible} activeKey={activeKey} descriptors={descriptors} goTo={goTo} />
      ) : (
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
                    borderColor: `${theme.accent}55`,
                    backgroundColor: theme.soft,
                    transform: [{ translateX: lightTranslateX }],
                  },
                ]}
              />
            ) : null}
            {visible.map((route, index) => {
              const options = descriptors[route.key]?.options ?? {};
              const label =
                typeof options.tabBarLabel === "string"
                  ? options.tabBarLabel
                  : options.title ?? route.name;
              const focused = index === activeIndex;
              const color = focused ? theme.accent : theme.muted;
              const iconName = (options.tabBarIcon
                ? undefined
                : "circle") as keyof typeof Feather.glyphMap;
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
      )}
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
  label: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
});
