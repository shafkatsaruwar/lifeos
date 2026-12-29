import Feather from "@expo/vector-icons/Feather";
import { useIsFocused } from "@react-navigation/native";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLifeOS } from "../../lib/LifeOSContext";
import { biometricCheck, biometricFor, biometricName } from "../../lib/biometrics";
import {
  closeLock,
  enterPin,
  isOpen,
  openLock,
  PHONE_AWAY_MS,
  PIN_LENGTH,
  PIN_PROMPT,
  signedInJustNow,
  startPin,
  touchLock,
  type FinanceLock,
  type FinancePatch,
  type PinTask,
} from "../../lib/finance";
import { auth } from "../../lib/firebase";
import { GLOW, GlowBackdrop } from "./FinanceLook";

const digest = (text: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);

/** Open while Finance is on screen, and for a minute after you leave it. */
export function useFinanceLock(lock: FinanceLock | undefined) {
  const focused = useIsFocused();
  const [appState, setAppState] = useState(AppState.currentState);
  const [, redraw] = useState(0);
  const refresh = useCallback(() => redraw((count) => count + 1), []);
  useEffect(() => {
    const sub = AppState.addEventListener("change", setAppState);
    return () => sub.remove();
  }, []);
  const here = focused && appState === "active";
  useEffect(() => {
    if (!lock || !here) return;
    // Checks before counting this moment as "here", since timers sleep while the app is away.
    const tick = () => (isOpen(lock, PHONE_AWAY_MS) ? touchLock() : refresh());
    tick();
    const timer = setInterval(tick, 5_000);
    return () => clearInterval(timer);
  }, [lock, here, refresh]);
  return {
    here,
    open: isOpen(lock, PHONE_AWAY_MS),
    /** Hides the numbers from the app switcher. */
    covered: Boolean(lock) && appState !== "active",
    refresh,
    lockNow: () => { closeLock(); refresh(); },
  };
}

export function PinEntry({ task, lock, onDone, glow }: { glow?: boolean; task: PinTask; lock?: FinanceLock; onDone: (result: { lock?: FinanceLock; patch?: FinancePatch }) => void }) {
  const { theme } = useLifeOS();
  const [state, setState] = useState(() => startPin(task));
  const [pin, setPin] = useState("");
  const input = useRef<TextInput>(null);
  const change = async (value: string) => {
    const next = value.replace(/\D/g, "").slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length < PIN_LENGTH) return;
    const result = await enterPin(task, state, next, lock, digest);
    setPin("");
    if ("done" in result) onDone(result);
    else setState(result);
  };
  return (
    <View style={styles.pin}>
      <Text style={{ color: glow ? GLOW.text : theme.text, fontSize: 16, fontWeight: "700" }}>{PIN_PROMPT[state.step]}</Text>
      <TextInput
        ref={input}
        accessibilityLabel={PIN_PROMPT[state.step]}
        autoFocus
        secureTextEntry
        keyboardType="number-pad"
        textContentType="none"
        autoComplete="off"
        maxLength={PIN_LENGTH}
        value={pin}
        onChangeText={(value) => void change(value)}
        style={[styles.input, glow ? { color: GLOW.text, borderColor: "rgba(255,255,255,0.4)", backgroundColor: GLOW.glass } : { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
      />
      <Text accessibilityRole="alert" style={{ color: glow ? GLOW.cream : theme.danger, fontSize: 14, fontWeight: "700", minHeight: 20, textAlign: "center" }}>{state.error ?? ""}</Text>
    </View>
  );
}

export function LockedFinance({ lock, here, onOpen, onReset }: { lock: FinanceLock; here: boolean; onOpen: () => void; onReset: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const fresh = signedInJustNow(auth?.currentUser?.metadata.lastSignInTime);

  const check = async () => {
    if (!(await biometricCheck())) return;
    openLock(lock);
    onOpen();
  };
  const asked = useRef(false);
  useEffect(() => {
    if (!here || asked.current) return;
    asked.current = true;
    void (async () => {
      if ((await biometricFor()) !== lock.hash) return;
      const found = await biometricName();
      setName(found);
      if (found) await check();
    })();
    // Asks once each time Finance locks. The button asks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here]);

  return (
    <GlowBackdrop>
      <Feather name="lock" size={30} color={GLOW.cream} />
      <Text accessibilityRole="header" style={{ color: GLOW.text, fontSize: 26, fontWeight: "700", letterSpacing: -0.5 }}>Finance is locked</Text>
      <PinEntry glow task="open" lock={lock} onDone={onOpen} />
      {name ? <GlassPill label={`Use ${name}`} onPress={() => void check()} /> : null}
      {fresh ? (
        <GlassPill
          label="Forgot it? Turn off the PIN"
          onPress={() =>
            Alert.alert("Turn off the PIN?", "You just signed in, so LifeOS knows it's you.", [
              { text: "Cancel", style: "cancel" },
              { text: "Turn off", style: "destructive", onPress: onReset },
            ])
          }
        />
      ) : (
        <Text style={{ color: GLOW.soft, fontSize: 14, lineHeight: 20, textAlign: "center", maxWidth: 290 }}>
          Forgot it? Sign out of LifeOS and back in, then come here to turn it off.
        </Text>
      )}
    </GlowBackdrop>
  );
}

function GlassPill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.pill, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: GLOW.text, fontSize: 15, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pin: { alignItems: "center", gap: 12, paddingTop: 6 },
  input: { width: 190, height: 62, borderWidth: 1, borderRadius: 16, textAlign: "center", fontSize: 30, letterSpacing: 12, paddingLeft: 12 },
  pill: { minHeight: 46, paddingHorizontal: 20, borderRadius: 23, justifyContent: "center", backgroundColor: GLOW.glass },
});
