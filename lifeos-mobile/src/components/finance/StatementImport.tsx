import Feather from "@expo/vector-icons/Feather";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLifeOS } from "../../lib/LifeOSContext";
import {
  formatMoney,
  importRows,
  looksFlipped,
  parseStatement,
  reviewStatement,
  type Account,
  type FinanceData,
  type FinancePatch,
  type ReviewRow,
  type StatementRow,
} from "../../lib/finance";
import { ActionButton } from "../UI";
import { Choices, FinanceSheet } from "./FinanceSheet";

type Props = { data: FinanceData; onSave: (patch: FinancePatch) => void; onClose: () => void };

/** Reads a bank's CSV on the phone and shows every row before anything is saved. */
export function StatementImport({ data, onSave, onClose }: Props) {
  const { theme } = useLifeOS();
  const accounts = data.accounts.filter((account) => !account.archived);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [rows, setRows] = useState<StatementRow[] | null>(null);
  const [flip, setFlip] = useState(false);
  const [review, setReview] = useState<ReviewRow[]>([]);
  const [open, setOpen] = useState("");
  const [error, setError] = useState("");
  const account = accounts.find((item) => item.id === accountId);
  const count = review.filter((row) => row.include).length;

  const compare = (target: Account, next: StatementRow[], flipped: boolean) => {
    setFlip(flipped);
    setReview(reviewStatement(data, target, next, flipped));
  };
  const pick = async () => {
    if (!account) return;
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ["text/csv", "text/comma-separated-values", "text/plain", "public.comma-separated-values-text"], copyToCacheDirectory: true });
      const file = result.assets?.[0];
      if (result.canceled || !file) return;
      if ((file.size ?? 0) > 5_000_000) return setError("That file is too big. Export a shorter time range.");
      const statement = parseStatement(await FileSystem.readAsStringAsync(file.uri));
      // The copy the picker made holds bank details, so don't leave it around.
      void FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => {});
      if (!statement.ok) return setError(statement.error);
      setRows(statement.rows);
      compare(account, statement.rows, looksFlipped(account, statement.rows));
    } catch {
      setError("Couldn't open that file. Try downloading it again.");
    }
  };
  const change = (key: string, next: Partial<ReviewRow>) => setReview((current) => current.map((row) => (row.key === key ? { ...row, ...next } : row)));
  const kindOf = (row: ReviewRow) => (row.type === "expense" ? `c:${row.categoryId ?? ""}` : row.type);
  const kinds = (row: ReviewRow) => [
    ...(row.cents > 0 ? [{ value: "income", label: "Money in" }] : []),
    { value: "c:", label: row.cents > 0 ? "Refund" : "No category" },
    ...data.categories.filter((item) => !item.archived).map((item) => ({ value: `c:${item.id}`, label: item.name })),
    { value: "transfer", label: "Moved my own money" },
  ];

  return (
    <FinanceSheet
      title="Import a statement"
      onClose={onClose}
      error={error}
      footer={
        <View style={{ flex: 1 }}>
          {rows ? (
            <ActionButton
              label={count ? `Add ${count}` : "Nothing new to add"}
              disabled={!count || !account}
              onPress={() => {
                if (!account) return;
                onSave(importRows(data, account, review, new Date().toISOString()));
                onClose();
              }}
            />
          ) : (
            <ActionButton label="Choose the CSV file" icon="file-text" onPress={() => void pick()} />
          )}
        </View>
      }
    >
      <View style={{ gap: 8 }}>
        <Text style={[styles.label, { color: theme.text }]}>Which account is it from?</Text>
        <Choices
          value={accountId}
          options={accounts.map((item) => ({ value: item.id, label: item.name }))}
          onChange={(id) => {
            setAccountId(id);
            const next = accounts.find((item) => item.id === id);
            if (rows && next) compare(next, rows, looksFlipped(next, rows));
          }}
        />
      </View>
      {rows && account ? (
        <>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: flip }} onPress={() => compare(account, rows, !flip)} style={styles.flip}>
            <Feather name={flip ? "check-square" : "square"} size={20} color={theme.accent} />
            <Text style={{ flex: 1, color: theme.text, fontSize: 14 }}>Swap plus and minus, if spending shows up as money in</Text>
          </Pressable>
          <View style={[styles.rows, { borderColor: theme.border }]}>
            {review.map((row, index) => {
              const fixed = Boolean(row.match || row.bill);
              const label = row.note ?? kinds(row).find((item) => item.value === kindOf(row))?.label;
              return (
                <View key={row.key} style={[index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
                  <View style={[styles.row, !row.include && { opacity: 0.55 }]}>
                    <Pressable accessibilityRole="checkbox" accessibilityLabel={`Add ${row.description}`} accessibilityState={{ checked: row.include }} hitSlop={10} onPress={() => change(row.key, { include: !row.include })}>
                      <Feather name={row.include ? "check-square" : "square"} size={20} color={theme.accent} />
                    </Pressable>
                    <Pressable accessibilityRole="button" disabled={fixed || !row.include} onPress={() => setOpen(open === row.key ? "" : row.key)} style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={{ color: theme.text, fontSize: 14, fontWeight: "700" }}>{row.description}</Text>
                      <Text style={{ color: theme.muted, fontSize: 13, marginTop: 2 }}>
                        {new Date(`${row.date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {label}
                        {fixed || !row.include ? "" : "  Change"}
                      </Text>
                    </Pressable>
                    <Text style={[styles.amount, { color: row.cents > 0 ? theme.success : theme.text }]}>{row.cents > 0 ? "+" : ""}{formatMoney(row.cents)}</Text>
                  </View>
                  {open === row.key && row.include && !fixed ? (
                    <View style={{ padding: 12, paddingTop: 0 }}>
                      <Choices
                        value={kindOf(row)}
                        options={kinds(row)}
                        onChange={(value) => {
                          const next = value.startsWith("c:") ? { type: "expense" as const, categoryId: value.slice(2) || undefined } : { type: value as ReviewRow["type"], categoryId: undefined };
                          change(row.key, { ...next, note: undefined, paysId: undefined });
                          setOpen("");
                        }}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </>
      ) : (
        <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
          Download your transactions as CSV from your bank&apos;s website and save the file to your phone. It&apos;s read here on the phone, and only the rows you add are saved.
        </Text>
      )}
    </FinanceSheet>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15, fontWeight: "700" },
  flip: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  rows: { borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, minHeight: 60 },
  amount: { fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
