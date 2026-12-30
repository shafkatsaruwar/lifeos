import DateTimePicker from "@react-native-community/datetimepicker";
import { useState, type ReactNode } from "react";
import { Alert, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLifeOS } from "../../lib/LifeOSContext";
import { LOG_ANYWAY, oneLine, hintOf, type Field, type FinancePatch, type Form, type Values } from "../../lib/finance";
import { toDateKey } from "../../lib/helpers";
import { useJiggle } from "../../lib/useJiggle";
import { ActionButton, IconButton } from "../UI";

/** Bottom sheet used by every Finance form. */
export function FinanceSheet({ title, onClose, footer, error, shake, children }: { title: string; onClose: () => void; footer?: ReactNode; error?: string; shake?: ReturnType<typeof useJiggle>["style"]; children: ReactNode }) {
  const { theme, workspace } = useLifeOS();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType={workspace.settings.reduceMotion ? "fade" : "slide"} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.layer}>
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View style={[styles.sheet, shake, { backgroundColor: theme.surface, marginTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.head}>
            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>
            <IconButton icon="x" label="Close" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.body}>{children}</ScrollView>
          {error ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Choices({ value, options, onChange }: { value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const { theme } = useLifeOS();
  return (
    <View style={styles.choices}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(option.value)}
            style={[styles.choice, { backgroundColor: on ? theme.text : theme.bg, borderColor: on ? theme.text : theme.border }]}
          >
            <Text style={{ color: on ? theme.surface : theme.text, fontSize: 14, fontWeight: "700" }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { theme, dark } = useLifeOS();
  const [open, setOpen] = useState(Platform.OS === "ios");
  const date = new Date(`${value}T12:00:00`);
  return (
    <View style={{ alignItems: "flex-start" }}>
      {Platform.OS === "ios" ? null : (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={[styles.input, { borderColor: theme.border, justifyContent: "center" }]}>
          <Text style={{ color: theme.text }}>{date.toLocaleDateString()}</Text>
        </Pressable>
      )}
      {open ? (
        <DateTimePicker
          value={date}
          mode="date"
          display={Platform.OS === "ios" ? "compact" : "default"}
          themeVariant={dark ? "dark" : "light"}
          onChange={(event, picked) => {
            if (Platform.OS !== "ios") setOpen(false);
            if (event.type !== "dismissed" && picked) onChange(toDateKey(picked));
          }}
        />
      ) : null}
    </View>
  );
}

export function FinanceForm({ form, onSave, onClose }: { form: Form; onSave: (patch: FinancePatch) => void; onClose: () => void }) {
  const { theme } = useLifeOS();
  const [values, setValues] = useState<Values>(form.initial);
  const [error, setError] = useState("");
  const [warned, setWarned] = useState(false);
  const shake = useJiggle();
  const set = (key: string, value: string | boolean) => {
    setError("");
    setWarned(false);
    setValues((current) => ({ ...current, [key]: value }));
  };
  const submit = () => {
    const result = form.submit(values);
    if ("error" in result) {
      setError(result.error);
      if (result.short) void shake.jiggle();
      return;
    }
    if (result.warning && !warned) {
      setError(oneLine(result.warning));
      setWarned(true);
      void shake.jiggle();
      return;
    }
    onSave(result.patch);
    onClose();
  };
  const remove = form.remove;
  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.bg, borderColor: theme.border }];

  const control = (field: Field) => {
    const value = values[field.key];
    if (field.type === "choice") return <Choices value={String(value)} options={field.options ?? []} onChange={(next) => set(field.key, next)} />;
    if (field.type === "date") return <DateField value={String(value)} onChange={(next) => set(field.key, next)} />;
    const money = field.type === "money";
    return (
      <View style={{ justifyContent: "center" }}>
        <TextInput
          accessibilityLabel={field.label}
          value={String(value ?? "")}
          onChangeText={(next) => set(field.key, next)}
          keyboardType={money ? "decimal-pad" : "default"}
          placeholder={money ? "0.00" : field.placeholder}
          placeholderTextColor={theme.muted}
          selectTextOnFocus={money}
          style={[inputStyle, money && styles.money]}
        />
        {money ? <Text style={[styles.dollar, { color: theme.muted }]}>$</Text> : null}
      </View>
    );
  };

  return (
    <FinanceSheet
      title={form.title}
      onClose={onClose}
      error={error}
      shake={shake.style}
      footer={
        <>
          {remove ? (
            <ActionButton
              label={remove.label}
              quiet
              onPress={() =>
                Alert.alert(form.title, remove.confirm, [
                  { text: "Cancel", style: "cancel" },
                  { text: remove.label, style: "destructive", onPress: () => { onSave(remove.patch); onClose(); } },
                ])
              }
            />
          ) : null}
          <View style={{ flex: 1 }}><ActionButton label={warned ? LOG_ANYWAY : form.submitLabel} onPress={submit} /></View>
        </>
      }
    >
      {form.fields.filter((field) => !field.show || field.show(values)).map((field) =>
        field.type === "toggle" ? (
          <View key={field.label} style={styles.toggle}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { color: theme.text }]}>{field.label}</Text>
              {hintOf(field, values) ? <Text style={[styles.hint, { color: theme.muted }]}>{hintOf(field, values)}</Text> : null}
            </View>
            <Switch accessibilityLabel={field.label} value={Boolean(values[field.key])} onValueChange={(next) => set(field.key, next)} trackColor={{ true: theme.accent }} />
          </View>
        ) : (
          <View key={field.label} style={{ gap: 8 }}>
            <Text style={[styles.label, { color: theme.text }]}>{field.label}</Text>
            {control(field)}
            {hintOf(field, values) ? <Text style={[styles.hint, { color: theme.muted }]}>{hintOf(field, values)}</Text> : null}
          </View>
        ),
      )}
    </FinanceSheet>
  );
}

const styles = StyleSheet.create({
  layer: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0008" },
  sheet: { flexShrink: 1, width: "100%", maxWidth: 620, alignSelf: "center", borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 6 },
  title: { flex: 1, fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18, gap: 20 },
  footer: { flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingTop: 10 },
  error: { paddingHorizontal: 20, paddingBottom: 4, fontSize: 14, fontWeight: "700" },
  label: { fontSize: 15, fontWeight: "700" },
  hint: { fontSize: 13, lineHeight: 18 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, justifyContent: "center" },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, fontSize: 16 },
  money: { paddingLeft: 30, fontSize: 20, fontWeight: "700", minHeight: 54 },
  dollar: { position: "absolute", left: 14, fontSize: 18 },
  toggle: { flexDirection: "row", alignItems: "center", gap: 14 },
});
