import { useRef } from "react";
import { AccessibilityInfo, Animated } from "react-native";
import { useLifeOS } from "./LifeOSContext";

/** A quick "nope" shake. Stays put when motion is reduced. */
export function useJiggle() {
  const { workspace } = useLifeOS();
  const x = useRef(new Animated.Value(0)).current;
  const jiggle = async () => {
    if (workspace.settings.reduceMotion || (await AccessibilityInfo.isReduceMotionEnabled())) return;
    x.setValue(0);
    Animated.sequence([-12, 12, -9, 9, -5, 5, 0].map((toValue) => Animated.timing(x, { toValue, duration: 55, useNativeDriver: true }))).start();
  };
  return { style: { transform: [{ translateX: x }] }, jiggle };
}
