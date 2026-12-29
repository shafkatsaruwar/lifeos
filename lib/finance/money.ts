/** "$1,234.50" → 123450. Works on the text, so no rounding errors. Null when it isn't an amount. */
export function parseMoney(raw: string): number | null {
  let text = raw.trim().replace(/[−–]/g, "-");
  const parens = /^\((.*)\)$/.exec(text);
  if (parens) text = `-${parens[1]}`;
  text = text.replace(/[$,\s]/g, "").replace(/^(.*)-$/, "-$1");
  const match = /^([+-]?)(\d{0,9})(?:\.(\d{0,2})0*)?$/.exec(text);
  if (!match || !(match[2] || match[3])) return null;
  const cents = Number(match[2] || 0) * 100 + Number((match[3] ?? "").padEnd(2, "0"));
  return match[1] === "-" && cents ? -cents : cents;
}

/** 123450 → "$1,234.50", and "$1,234" when `short` and there are no cents to show. */
export function formatMoney(cents: number, short = false): string {
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+$)/g, ",");
  const rest = abs % 100;
  return `${cents < 0 ? "-" : ""}$${whole}${short && !rest ? "" : `.${String(rest).padStart(2, "0")}`}`;
}

/** For filling a text box: 123450 → "1234.50". */
export const moneyInput = (cents: number) => (cents ? (Math.abs(cents) / 100).toFixed(2) : "");
