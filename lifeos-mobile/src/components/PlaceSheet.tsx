import Feather from "@expo/vector-icons/Feather";
import { useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLifeOS } from "../lib/LifeOSContext";
import { resolveNotificationPrefs } from "../lib/notifications/prefs";
import { findPlace, type Place } from "../lib/placePlan";
import { allowLocation, findAddress, forgetPlace, placesNeedBuild, savePlace, usePlaces, whereIAm } from "../lib/places";
import type { Task } from "../types";
import { ActionButton, SegmentedControl } from "./UI";

type TaskPlace = NonNullable<Task["place"]>;
/** `noSpend` picks a place to keep your money away from, instead of one for a task. */
type Props = { place?: TaskPlace; noSpend?: boolean; onPick: (place: TaskPlace) => void; onClose: () => void };

/** Pick a place you've saved, or save a new one by standing there or typing its address. */
export function PlaceSheet(props: Props) {
  const places = usePlaces();
  if (!places) return null;
  return <Sheet {...props} places={places} />;
}

function Sheet({ place, noSpend, places, onPick, onClose }: Props & { places: Place[] }) {
  const { theme, workspace } = useLifeOS();
  const unknown = place && !findPlace(places, place.name) ? place.name : "";
  const [on, setOn] = useState<TaskPlace["on"]>(place?.on ?? "arrive");
  const [adding, setAdding] = useState(Boolean(unknown) || !places.length);
  const [name, setName] = useState(unknown);
  const [address, setAddress] = useState("");
  const [spot, setSpot] = useState<Omit<Place, "name"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const prefs = resolveNotificationPrefs(workspace.settings);
  const quiet = !prefs.enabled || !(noSpend ? prefs.money : prefs.tasks);

  const pick = (picked: string) => {
    onPick({ name: picked, on });
    onClose();
  };
  const locate = async (find: () => Promise<Omit<Place, "name"> | null>, missing: string) => {
    setBusy(true);
    setProblem("");
    try {
      const allowed = await allowLocation();
      if (allowed !== "yes") {
        setProblem(allowed === "no" ? "LifeOS needs your location for this. Turn it on in iPhone Settings." : "Turn on Precise Location for LifeOS in iPhone Settings. Without it, this can't tell when you're there.");
        return;
      }
      const found = await find();
      setSpot(found);
      if (!found) setProblem(missing);
    } catch {
      setProblem(missing);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const typed = name.trim();
    if (!spot || !/[\p{L}\p{N}]/u.test(typed)) return;
    await savePlace({ name: typed, ...spot });
    pick(typed);
  };
  const forget = (item: Place) =>
    Alert.alert(`Forget ${item.name}?`, "Nothing will buzz there anymore. Tasks set to it stay.", [
      { text: "Keep it", style: "cancel" },
      { text: "Forget it", style: "destructive", onPress: () => void forgetPlace(item.name) },
    ]);
  const input = [styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }];
  const muted = { color: theme.muted, fontSize: 14, lineHeight: 20 };

  const body = placesNeedBuild() ? (
    <>
      <Text style={muted}>This needs the newest LifeOS from TestFlight. An update can&apos;t add it.{noSpend ? "" : " Your task is saved, and it'll start working once you have that version."}</Text>
      <ActionButton label="Got it" onPress={onClose} />
    </>
  ) : (
    <>
      {noSpend ? null : <SegmentedControl value={on} onChange={setOn} options={[{ key: "arrive", label: "When I get there" }, { key: "leave", label: "When I leave" }]} />}
      {adding ? (
        <>
          <TextInput accessibilityLabel="Name of the place" value={name} onChangeText={setName} placeholder={noSpend ? "Name it. Target, Sephora…" : "Name it. Work, home, gym…"} placeholderTextColor={theme.muted} maxLength={40} style={input} />
          <ActionButton label="I'm here right now" icon="navigation" quiet disabled={busy} onPress={() => void locate(whereIAm, "Couldn't find where you are. Try again near a window, or type the address.")} />
          <View style={styles.find}>
            <TextInput accessibilityLabel="Address" value={address} onChangeText={setAddress} placeholder="Or type the address" placeholderTextColor={theme.muted} returnKeyType="search" onSubmitEditing={() => address.trim() && void locate(() => findAddress(address.trim()), "Couldn't find that address. Add the city.")} style={[input, { flex: 1, minWidth: 0 }]} />
            <Pressable accessibilityRole="button" accessibilityLabel="Find the address" disabled={busy || !address.trim()} onPress={() => void locate(() => findAddress(address.trim()), "Couldn't find that address. Add the city.")} style={[styles.round, { backgroundColor: theme.accent, opacity: busy || !address.trim() ? 0.4 : 1 }]}>
              <Feather name="search" size={19} color="#fff" />
            </Pressable>
          </View>
          {busy ? <ActivityIndicator color={theme.accent} /> : null}
          {spot ? (
            <View accessibilityLiveRegion="polite" style={styles.line}>
              <Feather name="map-pin" size={17} color={theme.accent} />
              <Text style={{ flex: 1, color: theme.text, fontSize: 16, fontWeight: "700" }}>{spot.address ?? "Found it"}</Text>
            </View>
          ) : null}
          {problem ? (
            <Pressable accessibilityRole="button" disabled={!/iPhone Settings/.test(problem)} onPress={() => void Linking.openSettings()}>
              <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 14, lineHeight: 20 }}>{problem}{/iPhone Settings/.test(problem) ? " Tap here to open it." : ""}</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <View>
          {places.map((item) => {
            const chosen = place && findPlace([item], place.name);
            return (
              <View key={item.name} style={[styles.row, { borderBottomColor: theme.border }]}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(chosen) }} onPress={() => pick(item.name)} style={({ pressed }) => [styles.line, { flex: 1, minHeight: 56, opacity: pressed ? 0.6 : 1 }]}>
                  <Feather name={chosen ? "check-circle" : "map-pin"} size={18} color={theme.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontSize: 16, fontWeight: "700" }}>{item.name}</Text>
                    {item.address ? <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>{item.address}</Text> : null}
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Forget ${item.name}`} onPress={() => forget(item)} style={styles.round}>
                  <Feather name="x" size={17} color={theme.muted} />
                </Pressable>
              </View>
            );
          })}
          <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={[styles.line, { minHeight: 56 }]}>
            <Feather name="plus" size={18} color={theme.accent} />
            <Text style={{ color: theme.accent, fontSize: 16, fontWeight: "700" }}>New place</Text>
          </Pressable>
        </View>
      )}
      {quiet ? <Text style={muted}>{noSpend ? "Money" : "Reminder"} alerts are off in LifeOS Settings, so this won&apos;t buzz yet.</Text> : null}
      <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>Addresses stay on this phone. LifeOS can&apos;t see where you are when it&apos;s closed. Your iPhone does the watching.</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <ActionButton label="Cancel" quiet onPress={onClose} />
        {adding ? <ActionButton label="Save place" disabled={!spot || !name.trim()} onPress={() => void save()} /> : null}
      </View>
    </>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false} style={[styles.card, { backgroundColor: theme.surface }]} contentContainerStyle={styles.inside}>
          <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 19, fontWeight: "800" }}>{unknown && adding ? `Where's ${unknown}?` : noSpend ? "No spending at" : "Remind me at a place"}</Text>
          {body}
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", paddingHorizontal: 20 },
  card: { flexGrow: 0, width: "100%", maxWidth: 460, alignSelf: "center", borderRadius: 24 },
  inside: { padding: 20, gap: 14 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 25, paddingHorizontal: 18, fontSize: 16 },
  find: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  row: { flexDirection: "row", alignItems: "center", borderBottomWidth: StyleSheet.hairlineWidth },
});
