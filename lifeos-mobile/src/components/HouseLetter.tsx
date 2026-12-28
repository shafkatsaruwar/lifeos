import Feather from "@expo/vector-icons/Feather";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HouseColors, LetterLink, LetterPart, SkyName } from "../lib/house";
import { SKY_ART } from "../lib/houseArt";

type Props = {
  visible: boolean;
  heading: string;
  letter: LetterPart[][];
  sky: SkyName;
  colors: HouseColors;
  reduceMotion: boolean;
  onClose: () => void;
  onLink: (link: LetterLink) => void;
};

/** The letter that comes out before the house. The last paragraph asks what's next, so it's a little quieter. */
export function HouseLetter({ visible, heading, letter, sky, colors, reduceMotion, onClose, onLink }: Props) {
  const insets = useSafeAreaInsets();
  // Georgia is on every iPhone, so the letter never waits for its font.
  const [ready] = useFonts({ Lora: require("../../assets/fonts/Lora-Regular.ttf") });
  const fontFamily = ready ? "Lora" : "Georgia";
  const ink = colors.dark ? "#EAF4F6" : colors.text;
  const gold = colors.dark ? "#FFCB66" : "#8C5207";

  return (
    <Modal visible={visible} animationType={reduceMotion ? "fade" : "slide"} onRequestClose={onClose}>
      <StatusBar style={colors.dark ? "light" : "dark"} />
      <View style={styles.page}>
        {/* The dusk sky is too bright at the bottom to read on, so evenings get the night sky. */}
        <Image source={SKY_ART[sky === "dusk" ? "night" : sky]} resizeMode="stretch" style={styles.sky} />
        <ScrollView contentContainerStyle={[styles.letter, { paddingTop: insets.top + 34, paddingBottom: insets.bottom + 32 }]}>
          <Text style={[styles.heading, { color: colors.dark ? "#9CC3CF" : colors.sub }]} maxFontSizeMultiplier={1.3}>
            {heading}
          </Text>
          {letter.map((paragraph, index) => (
            <Text
              key={index}
              maxFontSizeMultiplier={1.3}
              style={[styles.paragraph, { fontFamily, color: index === letter.length - 1 ? colors.sub : ink }]}
            >
              {paragraph.map((part, partIndex) =>
                part.link ? (
                  <Text
                    key={partIndex}
                    accessibilityRole="link"
                    onPress={() => onLink(part.link!)}
                    style={{ color: gold, textDecorationLine: "underline", textDecorationColor: `${gold}77` }}
                  >
                    {part.text}
                  </Text>
                ) : (
                  part.text
                ),
              )}
            </Text>
          ))}
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close letter"
          onPress={onClose}
          hitSlop={8}
          style={({ pressed }) => [styles.close, { top: insets.top + 12, backgroundColor: colors.button, opacity: pressed ? 0.6 : 1 }]}
        >
          <Feather name="x" size={22} color={colors.text} />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  sky: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  letter: { paddingHorizontal: 30, flexGrow: 1 },
  heading: { fontSize: 14, fontWeight: "700", marginBottom: 22, marginRight: 60 },
  paragraph: { fontSize: 27, lineHeight: 38, marginBottom: 20 },
  close: { position: "absolute", right: 20, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
