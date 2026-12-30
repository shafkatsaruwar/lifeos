import { memo, useMemo } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { FIELD_ART } from "../../lib/sceneArt";
import { useStrip } from "../../lib/useStrip";
import { fieldDots, type Group, type Seed } from "../../lib/careerField";

const PLANT = { sprout: require("../../../assets/field-sprout.png"), plant: require("../../../assets/field-plant.png"), bloom: require("../../../assets/field-bloom.png") };
const SEED: Partial<Record<Group, string>> = { fresh: "#F6CF6B", quiet: "rgba(222,242,232,0.5)" };
export const SEED_FAINT = "rgba(255,255,255,0.17)";

/** Where plants stand, as a share of the width and of the field's depth. The first one gets the best spot. */
const SPOTS = [[0.73, 0.72], [0.25, 0.62], [0.49, 0.8], [0.88, 0.5], [0.1, 0.84], [0.61, 0.42], [0.36, 0.38], [0.8, 0.88]];
const MOST = 1600;

const artFor = (seed: Seed) =>
  seed.group === "won" || seed.stageId === "offer" ? PLANT.bloom : seed.stageId === "assessment" || seed.stageId === "recruiter_screening" ? PLANT.sprout : PLANT.plant;

/** The sizes the art was drawn to: hills meet the sky at 216 of 470. */
export const sceneHeight = (topInset: number) => topInset + 411;

const Seeds = memo(function Seeds({ colors, dots }: { colors: string[]; dots: ReturnType<typeof fieldDots> }) {
  return (
    <>
      {colors.map((color, index) => {
        const { x, y, size } = dots[index];
        return <View key={index} style={{ position: "absolute", left: x - size / 2, top: y - size * 0.41, width: size, height: size * 0.82, borderRadius: size / 2, backgroundColor: color }} />;
      })}
    </>
  );
});

type Props = { seeds: Seed[]; plants: Seed[]; title: string; line: string; width: number; top: number; dark: boolean };

/** Every application is really in here: one seed each, newest at the front. */
export function FieldScene({ seeds, plants, title, line, width, top, dark }: Props) {
  const { id, shades } = useStrip();
  const height = sceneHeight(top);
  const horizon = (height * 216) / 470;
  const standing = plants.slice(0, SPOTS.length);
  const shown = Math.min(seeds.length, MOST);
  const { dots, spots } = useMemo(() => {
    const all = fieldDots(shown, width, horizon + 24, height - horizon - 62);
    const taken = SPOTS.slice(0, standing.length).map(([across, down]) => {
      const [x, y] = [across * width, horizon + down * (height - horizon - 40)];
      const near = all.reduce((best, dot, index) => (Math.hypot(dot.x - x, dot.y - y) < Math.hypot(all[best].x - x, all[best].y - y) ? index : best), 0);
      return all.splice(near, 1)[0];
    });
    return { dots: all, spots: taken };
  }, [shown, width, horizon, height, standing.length]);
  const colors = useMemo(() => {
    const up = new Set(plants.slice(0, SPOTS.length).map((seed) => seed.id));
    return seeds.filter((seed) => !up.has(seed.id)).slice(0, dots.length).map((seed) => SEED[seed.was ?? seed.group] ?? SEED_FAINT);
  }, [seeds, plants, dots.length]);
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={`${title}. ${line}`} style={{ position: "absolute", top: 0, left: 0, right: 0, height, overflow: "hidden" }}>
      <Image source={FIELD_ART[id][dark ? "dark" : "light"]} resizeMode="stretch" style={{ position: "absolute", width: "100%", height }} />
      <View style={[styles.sun, { left: width * 0.77 - 24, top: horizon - 58, backgroundColor: dark ? shades[7].fill : "#FFF9E6" }]} />
      <Seeds colors={colors} dots={dots} />
      {standing.map((seed, index) => {
        const { x, y, depth } = spots[index];
        const size = 70 + depth * 76;
        return <Image key={seed.id} source={artFor(seed)} style={{ position: "absolute", width: size, height: size, left: x - size / 2, top: y - (size * 112) / 120 }} />;
      })}
      <View style={{ position: "absolute", top: top + 12, left: 24, right: 24 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.title, { color: dark ? shades[7].fill : shades[0].fill }]}>{title}</Text>
        <Text style={[styles.line, { color: dark ? shades[6].fill : shades[1].fill }]}>{line}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sun: { position: "absolute", width: 48, height: 48, borderRadius: 24 },
  title: { fontSize: 44, lineHeight: 50, fontWeight: "800", letterSpacing: -1.8 },
  line: { fontSize: 16, lineHeight: 22, fontWeight: "600", marginTop: 4 },
});
