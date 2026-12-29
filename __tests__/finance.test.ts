import {
  addMonths, applyPatch, balanceOf, billsDue, dropRecord, emptyFinance, formatMoney, importRows, looksFlipped, markBillRecorded, nextAfter,
  normalizeFinance, occurrences, overview, parseMoney, parseStatement, payBill, putRecord, removeAccount, reviewStatement, safeToSpend, setBalance,
  packBubbles, spendingSlices, spentIn, splitMoney, treasuryCategories, waitingSlices, type Account, type Bill, type FinanceData, type Transaction,
} from "../lib/finance";

const TODAY = "2026-12-29";
const NOON = "2026-12-29T17:00:00.000Z";
const LATER = "2026-12-29T18:00:00.000Z";
let n = 0;
const account = (id: string, kind: Account["kind"], balance: number, extra: Partial<Account> = {}): Account => ({ id, name: id, kind, balance, balanceDate: TODAY, balanceAt: NOON, ...extra });
const tx = (extra: Partial<Transaction>): Transaction => ({ id: `t${(n += 1)}`, type: "expense", cents: -1000, accountId: "check", date: TODAY, description: "Thing", status: "posted", postedAt: LATER, source: "manual", ...extra });
const bill = (extra: Partial<Bill> = {}): Bill => ({ id: "rent", name: "Rent", cents: 40000, due: "2027-01-01", repeat: "monthly", ...extra });
const data = (extra: Partial<FinanceData> = {}): FinanceData => ({ ...emptyFinance(), accounts: [account("check", "checking", 100000)], ...extra });
const PAYDAY = { payday: { date: "2027-01-08", repeat: "biweekly" as const } };
/** Saves a patch and reads it back, like the cloud does. */
const save = (from: FinanceData, patch: Record<string, unknown>) => {
  const raw = Object.fromEntries((["accounts", "transactions", "bills", "categories", "reserves"] as const).map((kind) => [kind, Object.fromEntries(from[kind].map((item) => [item.id, item]))]));
  return normalizeFinance(applyPatch({ ...raw, settings: from.settings }, patch));
};
const lines = (input: FinanceData) => Object.fromEntries(safeToSpend(input, TODAY).lines.map((line) => [line.key, line.cents]));

describe("money", () => {
  it("reads amounts exactly", () => {
    expect(["$1,234.56", "0.29", "1.1", ".5", "(12.00)", "-7", "19.99-", "4,607", "5.000"].map(parseMoney)).toEqual([123456, 29, 110, 50, -1200, -700, -1999, 460700, 500]);
    expect(["", "abc", "1.234", "12/31", "-", "1e5", "9999999999"].map(parseMoney)).toEqual([null, null, null, null, null, null, null]);
    expect([formatMoney(123450), formatMoney(-5), formatMoney(460700, true), formatMoney(460750, true)]).toEqual(["$1,234.50", "-$0.05", "$4,607", "$4,607.50"]);
  });
});

describe("days", () => {
  it("handles short months, leap years and repeats", () => {
    expect([addMonths("2027-01-31", 1), addMonths("2028-01-31", 1), addMonths("2026-12-31", 1)]).toEqual(["2027-02-28", "2028-02-29", "2027-01-31"]);
    expect(occurrences("2027-01-31", "monthly", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(nextAfter("2026-12-15", "biweekly", "2026-12-29")).toBe("2027-01-12");
  });
});

describe("balances", () => {
  it("adds only what happened after the balance was typed in", () => {
    const d = data({ transactions: [
      tx({ cents: -500 }),
      tx({ cents: -700, postedAt: "2026-12-29T16:00:00.000Z" }),
      tx({ cents: -900, source: "csv" }),
      tx({ cents: -1100, date: "2026-12-20" }),
      tx({ cents: -1300, status: "pending" }),
      tx({ cents: -1500, date: "2026-12-30" }),
    ] });
    expect(balanceOf(d, d.accounts[0], TODAY)).toBe(99500);
    expect(balanceOf(d, d.accounts[0], "2026-12-30")).toBe(98000);
  });

  it("moves money without counting it as income or spending", () => {
    const d = data({ accounts: [account("check", "checking", 100000), account("save", "savings", 5000)], transactions: [tx({ type: "transfer", cents: 20000, toAccountId: "save" })] });
    const o = overview(d, TODAY);
    expect(d.accounts.map((item) => balanceOf(d, item, TODAY))).toEqual([80000, 25000]);
    expect([o.income, o.spent, o.safe.available, o.savings]).toEqual([0, 0, 80000, 25000]);
  });

  it("takes refunds off spending", () => {
    const d = data({ transactions: [tx({ cents: -5000 }), tx({ cents: 2000 })] });
    expect([overview(d, TODAY).spent, overview(d, TODAY).income]).toEqual([3000, 0]);
  });
});

describe("safe to spend", () => {
  it("holds back each thing once and explains it", () => {
    const d = data({
      settings: PAYDAY,
      transactions: [tx({ cents: -2500, status: "pending", description: "Gas" })],
      bills: [bill(), bill({ id: "late", name: "Phone", cents: 5000, due: "2027-01-20" })],
      reserves: [{ id: "r", name: "Emergency", cents: 10000, emergency: true }],
    });
    const safe = safeToSpend(d, TODAY);
    expect(safe).toMatchObject({ available: 100000, committed: 52500, safe: 47500, until: "2027-01-08", hasPayday: true });
    expect(lines(d)).toEqual({ pending: 2500, bills: 40000, reserves: 10000 });
  });

  it("never counts money that hasn't arrived", () => {
    const d = data({ transactions: [tx({ type: "income", cents: 90000, status: "pending" }), tx({ type: "income", cents: 80000, date: "2026-12-31" })] });
    expect(safeToSpend(d, TODAY)).toMatchObject({ available: 100000, safe: 100000 });
    expect(overview(d, TODAY).income).toBe(0);
  });

  it("leaves savings, business money and hidden accounts out", () => {
    const d = data({ accounts: [account("check", "checking", 1000), account("cash", "cash", 500), account("save", "savings", 9000), account("biz", "business", 9000), account("old", "checking", 9000, { archived: true })] });
    expect(safeToSpend(d, TODAY).available).toBe(1500);
  });

  it("goes below zero when you're short, and keeps overdue bills", () => {
    const d = data({ accounts: [account("check", "checking", 30000)], settings: PAYDAY, bills: [bill({ due: "2026-12-20", repeat: "once" })] });
    expect(safeToSpend(d, TODAY).safe).toBe(-10000);
    expect(overview(d, TODAY).health).toBe("short");
    expect(billsDue(d, "2027-01-08", TODAY)[0].overdue).toBe(true);
  });

  it("shares essentials over the days until payday, less what's spent and billed", () => {
    const food = { id: "food", name: "Food", essential: true, budget: 31000 };
    // $10 a day: 3 days left in December, then 7 in January. The other $60 left isn't needed.
    const d = data({ settings: PAYDAY, categories: [food], transactions: [tx({ cents: -22000, categoryId: "food", date: "2026-12-10" })] });
    expect(lines(d)).toEqual({ essentials: 3000 + 7000 });
    // Only $5 left this month, so only $5 is held for it.
    const low = { ...d, transactions: [tx({ cents: -30500, categoryId: "food", date: "2026-12-10" })] };
    expect(lines(low)).toEqual({ essentials: 500 + 7000 });
    // Rent in the same category is on the bills line, not on both.
    const home = data({ settings: PAYDAY, categories: [{ id: "home", name: "Home", essential: true, budget: 40000 }], bills: [bill({ categoryId: "home" })], transactions: [tx({ cents: -40000, categoryId: "home", date: "2026-12-01" })] });
    expect(lines(home)).toEqual({ bills: 40000 });
  });

  it("sets aside new card charges but not old card debt, and doesn't add the card payment twice", () => {
    const card = account("visa", "credit", -50000, { carried: 50000 });
    const accounts = [account("check", "checking", 100000), card];
    expect(lines(data({ accounts }))).toEqual({});
    const charged = data({ accounts, transactions: [tx({ accountId: "visa", cents: -3000 }), tx({ accountId: "visa", cents: -1000, status: "pending" })] });
    expect(lines(charged)).toEqual({ cards: 4000 });
    const withBill = { ...charged, bills: [bill({ id: "v", name: "Visa payment", cents: 2500, toAccountId: "visa" })] };
    expect(lines(withBill)).toEqual({ bills: 2500, cards: 1500 });
    // Paying pays new charges first, then the old debt goes down for good.
    const paid = data({ accounts, transactions: [tx({ accountId: "visa", cents: -3000, date: "2026-12-30" }), tx({ type: "transfer", cents: 10000, toAccountId: "visa", date: "2026-12-30", postedAt: "2026-12-30T20:00:00Z" }), tx({ accountId: "visa", cents: -2000, date: "2026-12-31" })] });
    const safe = safeToSpend(paid, "2026-12-31");
    expect([safe.available, safe.committed, balanceOf(paid, card, "2026-12-31")]).toEqual([90000, 2000, -45000]);
    // Typing in a new balance keeps the split.
    expect(setBalance(paid, card, -45000, "2026-12-31", "2026-12-31T21:00:00Z").carried).toBe(43000);
  });
});

describe("bills", () => {
  it("records a payment once, and undoes it when the payment is deleted", () => {
    const d = data({ settings: PAYDAY, bills: [bill({ categoryId: "home" })] });
    const paid = save(d, payBill(d.bills[0], "2027-01-01", { accountId: "check", cents: 40000, date: TODAY }, LATER));
    expect(paid.transactions[0]).toMatchObject({ type: "expense", cents: -40000, categoryId: "home" });
    expect(safeToSpend(paid, TODAY)).toMatchObject({ available: 60000, committed: 0, safe: 60000 });
    expect(billsDue(paid, "2027-02-02", TODAY).map((item) => item.date)).toEqual(["2027-02-01"]);
    expect(safeToSpend(save(paid, dropRecord("transactions", paid.transactions[0].id)), TODAY).safe).toBe(60000);
    expect(safeToSpend(save(d, markBillRecorded(d.bills[0], "2027-01-01")), TODAY).safe).toBe(100000);
  });

  it("makes a debt payment a move, not spending", () => {
    const d = data({ accounts: [account("check", "checking", 100000), account("loan", "debt", -460700)], bills: [bill({ toAccountId: "loan" })] });
    const paid = save(d, payBill(d.bills[0], "2027-01-01", { accountId: "check", cents: 40000, date: TODAY }, LATER));
    const o = overview(paid, TODAY);
    expect([o.debt, o.spent, o.safe.available]).toEqual([420700, 0, 60000]);
  });
});

describe("statements", () => {
  const read = (text: string) => {
    const result = parseStatement(text);
    if (!result.ok) throw new Error(result.error);
    return result;
  };

  it("reads the usual bank layouts", () => {
    expect(read('\uFEFFTransaction Date,Post Date,Description,Category,Type,Amount,Memo\r\n12/28/2026,12/29/2026,"STAR MARKET, MALDEN",Food,Sale,-23.45,\r\n').rows).toEqual([{ date: "2026-12-28", description: "STAR MARKET, MALDEN", cents: -2345 }]);
    expect(read("Beginning balance as of 12/01/2026,,\n\nDate,Description,Debit,Credit\n12/27/2026,Rent,400.00,\n12/28/2026,MACYS PAYROLL,,512.30\nTotal,,400.00,512.30").rows.map((row) => row.cents)).toEqual([-40000, 51230]);
    expect(read('"12/28/2026","-5.00","*","","COFFEE SHOP"\n"12/27/2026","-1,204.10","*","","CAR REPAIR"').rows).toEqual([{ date: "2026-12-28", description: "COFFEE SHOP", cents: -500 }, { date: "2026-12-27", description: "CAR REPAIR", cents: -120410 }]);
    expect(read("Date,Description,Debit,Credit\n12/27/2026,Rent,400.00,\nTotal,,400.00,").skipped).toBe(1);
  });

  it("says so when it can't read a file", () => {
    expect(parseStatement("hello world").ok).toBe(false);
    expect(parseStatement("").ok).toBe(false);
    expect(parseStatement("Date,Description,Amount\n").ok).toBe(false);
  });

  const statement = "Date,Description,Amount\n12/28/2026,COFFEE 12,-5.00\n12/28/2026,COFFEE 12,-5.00\n12/28/2026,GROCERY,-60.00";
  const bring = (d: FinanceData, who: string, text: string, flip = false) => {
    const into = d.accounts.find((item) => item.id === who)!;
    const review = reviewStatement(d, into, read(text).rows, flip);
    return { review, next: save(d, importRows(d, into, review, LATER)) };
  };

  it("imports two real coffees, then nothing the second time", () => {
    const first = bring(data(), "check", statement).next;
    expect(first.transactions).toHaveLength(3);
    const again = bring(first, "check", `${statement}\n12/29/2026,NEW,-1.00`);
    expect(again.review.map((row) => row.include)).toEqual([false, false, false, true]);
    expect(again.next.transactions).toHaveLength(4);
    expect(spentIn(again.next, "2026-12")).toBe(7100);
  });

  it("spots entries added by hand and clears pending ones", () => {
    const d = data({ transactions: [tx({ cents: -6000, date: "2026-12-27", description: "Star Market" }), tx({ id: "p", cents: -500, status: "pending", categoryId: "fun", date: "2026-12-27" })] });
    const { review, next } = bring(d, "check", statement);
    expect(review.map((row) => [row.include, row.match?.how])).toEqual([[true, "clear"], [true, undefined], [false, undefined]]);
    expect(next.transactions.find((item) => item.id === "p")).toMatchObject({ status: "posted", date: "2026-12-28", categoryId: "fun" });
    expect(next.transactions).toHaveLength(3);
  });

  it("joins both sides of a move, in either order", () => {
    const d = data({ accounts: [account("check", "checking", 100000), account("visa", "credit", -20000)] });
    const bank = "Date,Description,Amount\n12/26/2026,VISA AUTOPAY PYMT,-150.00";
    const card = "Date,Description,Amount\n12/27/2026,PAYMENT THANK YOU,-150.00\n12/27/2026,SHOES,80.00\n12/27/2026,HAT,20.00";
    const orders = [[["check", bank, false], ["visa", card, true]], [["visa", card, true], ["check", bank, false]]] as const;
    for (const order of orders) {
      const done = order.reduce((d2, [who, text, flip]) => bring(d2, who, text, flip).next, d);
      expect(done.transactions.filter((item) => item.type === "transfer")).toEqual([expect.objectContaining({ cents: 15000, accountId: "check", toAccountId: "visa" })]);
      expect([spentIn(done, "2026-12"), overview(done, TODAY).income]).toEqual([10000, 0]);
      const again = order.reduce((all, [who, text, flip]) => [...all, ...bring(done, who, text, flip).review], [] as { include: boolean }[]);
      expect(again.some((row) => row.include)).toBe(false);
    }
    expect(looksFlipped(d.accounts[1], read(card).rows)).toBe(true);
    expect(looksFlipped(d.accounts[0], read(card).rows)).toBe(false);
  });

  it("knows a payment to your own card by its name", () => {
    const d = data({ accounts: [account("check", "checking", 100000), account("Visa", "credit", -20000)] });
    const { next } = bring(d, "check", "Date,Description,Amount\n12/30/2026,PAYMENT TO VISA 88,-60.00\n12/30/2026,VISALIA PAYMENT,-5.00");
    expect(next.transactions.map((item) => [item.type, item.toAccountId])).toEqual(expect.arrayContaining([["transfer", "Visa"], ["expense", undefined]]));
    expect(balanceOf(next, d.accounts[1], "2026-12-30")).toBe(-14000);
  });

  it("doesn't turn a friend's money into a move", () => {
    const d = data({ accounts: [account("check", "checking", 0), account("visa", "credit", 0)], transactions: [tx({ accountId: "visa", cents: -2000, date: "2026-12-28", description: "Dinner", source: "csv" })] });
    expect(bring(d, "check", "Date,Description,Amount\n12/28/2026,ZELLE FROM SAM,20.00").review[0]).toMatchObject({ type: "income", include: true });
  });

  it("marks a bill paid when its payment shows up", () => {
    const d = data({ settings: PAYDAY, bills: [bill({ due: "2026-12-28", repeat: "monthly" })] });
    expect(safeToSpend(d, TODAY).committed).toBe(40000);
    const { review, next } = bring(d, "check", "Date,Description,Amount\n12/28/2026,LANDLORD LLC,-400.00\n12/28/2026,TV,-400.00");
    expect(review.map((row) => row.note)).toEqual(["Pays Rent", undefined]);
    expect(safeToSpend(next, TODAY).committed).toBe(0);
  });

  it("remembers the category you gave a place", () => {
    const d = data({ transactions: [tx({ description: "Grocery #44", categoryId: "food", date: "2026-11-01", cents: -100 })] });
    expect(bring(d, "check", statement).review[2].categoryId).toBe("food");
  });
});

describe("records", () => {
  it("skips broken records without touching them, and hides used accounts instead of deleting", () => {
    const raw = { accounts: { a: account("a", "checking", 5), b: { name: "bad", kind: "checking", balance: 1.5 } }, transactions: { x: null, y: { type: "expense" } }, settings: { payday: { date: "nope", repeat: "weekly" } } };
    expect(normalizeFinance(raw)).toMatchObject({ accounts: [{ id: "a" }], transactions: [], settings: {} });
    expect(normalizeFinance(null)).toEqual(emptyFinance());
    const d = data({ transactions: [tx({})] });
    expect(removeAccount(d, d.accounts[0])).toEqual({ "accounts/check/archived": true });
    expect(removeAccount(data(), d.accounts[0])).toEqual({ "accounts/check": null });
    expect(putRecord("reserves", { id: "r", name: undefined } as never)).toEqual({ "reserves/r": { id: "r" } });
  });

  it("brings in only spending categories from Treasury", () => {
    expect(treasuryCategories({ settings: { data: { categories: [{ name: "Fun", kind: "expense", target: 100 }, { name: "Travel", kind: "savings", target: 150 }] } } })).toEqual([{ name: "Fun", budget: 10000 }]);
    expect(treasuryCategories(null)).toEqual([]);
  });
});

describe("the look", () => {
  it("packs bubbles without overlaps, inside any width", () => {
    for (const width of [280, 353, 700]) {
      for (const shares of [[1], [0.5, 0.5], [0.6, 0.2, 0.1, 0.05, 0.03, 0.01, 0.01], Array(7).fill(1 / 7)]) {
        const { bubbles, height } = packBubbles(shares, width);
        bubbles.forEach((a, i) => {
          expect(a.x).toBeGreaterThanOrEqual(-0.01);
          expect(a.y).toBeGreaterThanOrEqual(-0.01);
          expect(a.x + a.size).toBeLessThanOrEqual(width + 0.01);
          expect(a.y + a.size).toBeLessThanOrEqual(height + 0.01);
          bubbles.slice(i + 1).forEach((b) => expect(Math.hypot(a.x + a.size / 2 - b.x - b.size / 2, a.y + a.size / 2 - b.y - b.size / 2)).toBeGreaterThanOrEqual((a.size + b.size) / 2));
        });
      }
    }
  });

  it("splits money and spending", () => {
    expect([splitMoney(124055), splitMoney(-5)]).toEqual([["$1,240", ".55"], ["-$0", ".05"]]);
    const d = data({ categories: [{ id: "food", name: "Food", essential: true, budget: 10000 }, { id: "fun", name: "Fun", essential: false, budget: 0 }], transactions: [tx({ cents: -7500, categoryId: "food" }), tx({ cents: -2500 }), tx({ cents: 900, categoryId: "fun" })] });
    expect(spendingSlices(d, "2026-12")).toEqual([
      { id: "food", name: "Food", cents: 7500, share: 0.75, icon: "cart", used: 0.75 },
      { id: "", name: "No category", cents: 2500, share: 0.25, icon: "other", used: undefined },
    ]);
  });
  it("remembers the list view", () => {
    const on = save(data(), { "settings/spendingList": true });
    expect(on.settings.spendingList).toBe(true);
    expect(save(on, { "settings/spendingList": null }).settings.spendingList).toBeUndefined();
  });
  it("has empty bubbles ready before anything is spent", () => {
    expect(waitingSlices(data()).map((slice) => slice.name)).toEqual(["Food", "Getting around", "Phone and internet", "Health", "Eating out", "Fun"]);
    const own = data({ categories: [{ id: "a", name: "Coffee", essential: false, budget: 5000 }, { id: "b", name: "Old", essential: false, budget: 0, archived: true }] });
    expect(waitingSlices(own)).toEqual([{ id: "a", name: "Coffee", cents: 0, share: 1, icon: "coffee", used: undefined }]);
  });
});
