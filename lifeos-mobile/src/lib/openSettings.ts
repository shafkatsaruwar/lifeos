import { Platform } from "react-native";

/** Only the iPhone bar has the page menu, where Settings lives. Elsewhere it opens from Now. */
export const IS_IPHONE = Platform.OS === "ios" && !Platform.isPad;

export function openSettings(navigation: { navigate: (...to: any[]) => void }) {
  if (IS_IPHONE) navigation.navigate("SettingsTab", { screen: "Settings" });
  else navigation.navigate("NowTab", { screen: "Settings" });
}
