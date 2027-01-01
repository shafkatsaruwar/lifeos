import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

type Api = typeof import("expo-local-authentication");

/** Only in builds made after Face ID was added. Older installs still get updates, and loading it there would crash them. */
function api(): Api | null {
  if (!requireOptionalNativeModule("ExpoLocalAuthentication")) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require("expo-local-authentication") as Api;
}

/** True on an install that is too old for Face ID. A new build fixes it, an update can't. */
export const biometricsNeedBuild = () => !requireOptionalNativeModule("ExpoLocalAuthentication");

/** "Face ID" or "Touch ID", or null when this device can't do it. */
export async function biometricName(): Promise<string | null> {
  try {
    const auth = api();
    if (!auth || !(await auth.hasHardwareAsync()) || !(await auth.isEnrolledAsync())) return null;
    const face = (await auth.supportedAuthenticationTypesAsync()).includes(auth.AuthenticationType.FACIAL_RECOGNITION);
    return Platform.OS === "ios" ? (face ? "Face ID" : "Touch ID") : face ? "face unlock" : "fingerprint";
  } catch {
    return null;
  }
}

// No phone passcode as a backup: someone you lent your phone to may know it. The PIN is the backup.
const FINANCE = { promptMessage: "Open Finance", cancelLabel: "Use PIN", disableDeviceFallback: true, fallbackLabel: "" };

export async function biometricCheck(words: import("expo-local-authentication").LocalAuthenticationOptions = FINANCE): Promise<boolean> {
  try {
    return Boolean((await api()?.authenticateAsync(words))?.success);
  } catch {
    return false;
  }
}

/** Kept on this phone, tied to the current PIN. Changing the PIN anywhere turns it off here. */
const KEY = "lifeos-finance-biometric";
export const biometricFor = () => AsyncStorage.getItem(KEY).catch(() => null);
export const setBiometricFor = (hash: string | null) => (hash ? AsyncStorage.setItem(KEY, hash) : AsyncStorage.removeItem(KEY)).catch(() => {});
