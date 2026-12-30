import Feather from "@expo/vector-icons/Feather";
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { BubbleField, formatMoney, type Slice } from "../../lib/finance";
import { useLifeOS } from "../../lib/LifeOSContext";
import { FEATHER, GLOW } from "./FinanceLook";

type Move = { x: Animated.Value; y: Animated.Value; scale: Animated.Value };

/** Spending as bubbles that drift and bump. Hold or swipe one to throw it, tap one to grow it. */
export function FloatingBubbles({ slices, total, width }: { slices: Slice[]; total: number; width: number }) {
  const { workspace } = useLifeOS();
  const [phoneStill, setPhoneStill] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setPhoneStill);
    const change = AccessibilityInfo.addEventListener("reduceMotionChanged", setPhoneStill);
    return () => change.remove();
  }, []);
  const still = phoneStill || Boolean(workspace.settings.reduceMotion);
  const focused = useIsFocused();
  const box = useRef<View>(null);
  const field = useRef(new BubbleField()).current;
  const moves = useRef(new Map<string, Move>()).current;
  const [grown, setGrown] = useState<string | null>(null);

  const key = slices.map((slice) => `${slice.id}:${slice.share.toFixed(3)}`).join("|");
  useMemo(() => {
    field.set(slices.map(({ id, share }) => ({ id, share })), width, still);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field, key, width, still]);
  const moveFor = (id: string) => {
    let move = moves.get(id);
    if (!move) moves.set(id, (move = { x: new Animated.Value(0), y: new Animated.Value(0), scale: new Animated.Value(1) }));
    return move;
  };
  const draw = () => {
    for (const body of field.bodies) {
      const move = moveFor(body.id);
      move.x.setValue(body.x - body.base);
      move.y.setValue(body.y - body.base);
      move.scale.setValue(body.r / body.base);
    }
  };
  const drawn = useRef(false);
  if (!drawn.current) {
    drawn.current = true;
    draw();
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(draw, [key, width, still]);

  useEffect(() => {
    if (still || !focused) return;
    let frame = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let count = 0;
    let seen = true;
    let awake = AppState.currentState !== "background";
    const tick = (now: number) => {
      if (!awake) return;
      field.step(last ? (now - last) / 1000 : 0);
      last = now;
      draw();
      // Scrolled away: check back now and then instead of drawing.
      count += 1;
      if (count % 30 === 0) box.current?.measureInWindow((_, y, __, height) => { seen = y < 1400 && y + height > 0; });
      if (seen) frame = requestAnimationFrame(tick);
      else {
        last = 0;
        count = 29;
        rest = setTimeout(() => { frame = requestAnimationFrame(tick); }, 400);
      }
    };
    frame = requestAnimationFrame(tick);
    const app = AppState.addEventListener("change", (state) => {
      const next = state === "active";
      if (next && !awake) { last = 0; frame = requestAnimationFrame(tick); }
      awake = next;
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(rest);
      app.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field, focused, still, key, width]);

  const tap = (id: string) => {
    field.tap(id);
    setGrown(field.grown);
    if (still) { field.settle(); draw(); }
  };
  const latestTap = useRef(tap);
  latestTap.current = tap;

  const gesture = useMemo(() => {
    const offset = { x: 0, y: 0 };
    const pan = () =>
      Gesture.Pan()
        .runOnJS(true)
        .onStart((event) => {
          const body = field.at(event.x - event.translationX, event.y - event.translationY);
          if (!body) return;
          offset.x = body.x - event.x;
          offset.y = body.y - event.y;
          field.hold(body.id);
        })
        .onUpdate((event) => field.drag(event.x + offset.x, event.y + offset.y))
        .onEnd((event) => field.release(event.velocityX, event.velocityY))
        .onFinalize(() => field.release());
    // Sideways grabs right away. Up and down scrolls the page unless you hold for a moment first.
    const swipe = pan().activeOffsetX([-8, 8]).failOffsetY([-10, 10]);
    const hold = pan().activateAfterLongPress(140);
    const press = Gesture.Tap().runOnJS(true).maxDuration(250).onEnd((event) => {
      const body = field.at(event.x, event.y);
      if (body) latestTap.current(body.id);
    });
    return still ? press : Gesture.Race(swipe, hold, press);
  }, [field, still]);

  return (
    <GestureDetector gesture={gesture}>
      <View ref={box} collapsable={false} style={{ height: field.height, marginHorizontal: -8 }}>
        {slices.map((slice) => {
          const body = field.bodies.find((item) => item.id === slice.id);
          if (!body) return null;
          const { x, y, scale } = moveFor(slice.id);
          const size = body.base * 2;
          const small = size < 96;
          const on = grown === slice.id;
          const percent = `${Math.max(1, Math.round(slice.share * 100))}%`;
          return (
            <Animated.View key={slice.id} pointerEvents="none" style={[styles.bubble, { width: size, height: size, borderRadius: body.base, zIndex: on ? 1 : 0, transform: [{ translateX: x }, { translateY: y }, { scale }] }, on && { backgroundColor: "rgba(255,255,255,0.22)" }]}>
              {slice.used ? <View style={[styles.fill, { height: `${Math.round(slice.used * 100)}%` }]} /> : null}
              <Feather name={FEATHER[slice.icon]} size={small ? 15 : 20} color={GLOW.text} />
              <Text numberOfLines={2} style={[styles.name, small && { fontSize: 11, lineHeight: 13 }]}>{slice.name}</Text>
              {total ? <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: GLOW.text, fontSize: small ? 13 : 16, fontWeight: "800" }}>{on ? formatMoney(slice.cents, true) : percent}</Text> : null}
            </Animated.View>
          );
        })}
        {/* What VoiceOver reads and presses, since the bubbles themselves keep moving. */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {slices.map((slice) => (
            <View
              key={slice.id}
              accessible
              accessibilityRole="button"
              accessibilityState={{ selected: grown === slice.id }}
              accessibilityLabel={total ? `${slice.name}, ${formatMoney(slice.cents)}, ${Math.max(1, Math.round(slice.share * 100))}% of spending${slice.used === undefined ? "" : `, ${Math.round(slice.used * 100)}% of its budget used`}` : `${slice.name}, nothing spent yet`}
              onAccessibilityTap={() => tap(slice.id)}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bubble: { position: "absolute", left: 0, top: 0, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 7, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", backgroundColor: "rgba(255,255,255,0.1)" },
  name: { color: GLOW.text, fontSize: 12, fontWeight: "600", textAlign: "center" },
  fill: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(251,240,223,0.26)" },
});
