/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST } from "../app/api/calendar-import/route";
import { MAX_EVENT_FILE_BASE64, normalizeExtractedEvents } from "../lib/eventExtraction";

describe("normalizeExtractedEvents", () => {
  it("builds calendar events from good data", () => {
    const [event] = normalizeExtractedEvents([
      { title: " Midterm ", date: "2027-03-04", startTime: "13:30", endTime: "15:00", location: "Olney 150" },
    ]);
    expect(event).toMatchObject({
      title: "Midterm",
      start: "2027-03-04T13:30",
      end: "2027-03-04T15:00",
      location: "Olney 150",
      source: "LifeOS",
    });
    expect(event.notes).toBeUndefined();
  });

  it("says so when the file has no time", () => {
    const [event] = normalizeExtractedEvents([{ title: "Paper due", date: "2027-03-04", notes: "5 pages" }]);
    expect(event.start).toBe("2027-03-04T09:00");
    expect(event.notes).toBe("No time listed in the file. 5 pages");
  });

  it("keeps weekly classes as one repeating event", () => {
    const [event] = normalizeExtractedEvents([
      { title: "IT 510", date: "2027-01-11", startTime: "18:00", endTime: "20:30", repeat: "weekly", repeatUntil: "2027-05-03" },
    ]);
    expect(event).toMatchObject({ repeat: "weekly", repeatUntil: "2027-05-03" });
  });

  it("drops events without a real title or date, and bad end times", () => {
    const events = normalizeExtractedEvents([
      { title: "", date: "2027-03-04" },
      { title: "Nope", date: "2027-02-30" },
      { title: "Soon", date: "next Friday" },
      null,
      { title: "Backwards", date: "2027-03-04", startTime: "15:00", endTime: "13:00" },
    ]);
    expect(events).toHaveLength(1);
    expect(events[0].end).toBeUndefined();
    expect(normalizeExtractedEvents("oops")).toEqual([]);
  });

  it("gives the same event the same id and lists it once", () => {
    const item = { title: "Lab", date: "2027-03-04", startTime: "10:00" };
    const once = normalizeExtractedEvents([item]);
    expect(normalizeExtractedEvents([item, { ...item, title: "LAB" }]).map((e) => e.id)).toEqual([once[0].id]);
  });

  it("sorts by date and handles multi-day events", () => {
    const events = normalizeExtractedEvents([
      { title: "Later", date: "2027-04-01" },
      { title: "Conference", date: "2027-03-04", endDate: "2027-03-06" },
    ]);
    expect(events.map((e) => e.title)).toEqual(["Conference", "Later"]);
    expect(events[0].end).toBe("2027-03-06T23:59");
  });
});

describe("POST /api/calendar-import", () => {
  const realFetch = global.fetch;
  const calls: { url: string; body: any }[] = [];
  let ai: { ok: boolean; status: number; body: unknown };

  beforeEach(() => {
    calls.length = 0;
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "test";
    process.env.ANTHROPIC_API_KEY = "test";
    ai = {
      ok: true,
      status: 200,
      body: { stop_reason: "tool_use", content: [{ type: "tool_use", input: { events: [{ title: "Quiz", date: "2027-02-01" }] } }] },
    };
    jest.spyOn(console, "error").mockImplementation(() => {});
    global.fetch = jest.fn(async (url: any, init: any) => {
      const body = JSON.parse(init.body);
      calls.push({ url: String(url), body });
      if (String(url).includes("identitytoolkit")) {
        const good = body.idToken === "good";
        return { ok: good, json: async () => (good ? { users: [{ localId: "u1" }] } : {}) };
      }
      return { ok: ai.ok, status: ai.status, json: async () => ai.body };
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    jest.restoreAllMocks();
  });

  const post = (body: unknown, token?: string) =>
    POST(
      new NextRequest("http://localhost/api/calendar-import", {
        method: "POST",
        headers: token ? { authorization: `Bearer ${token}` } : {},
        body: JSON.stringify(body),
      }),
    );
  const askedAi = () => calls.filter((c) => c.url.includes("anthropic"));

  it("turns away people who aren't signed in, before any AI call", async () => {
    expect((await post({ mimeType: "application/pdf", base64: "AAAA" })).status).toBe(401);
    expect((await post({ mimeType: "application/pdf", base64: "AAAA" }, "bad")).status).toBe(401);
    expect(askedAi()).toHaveLength(0);
  });

  it("rejects other file types and files that are too big", async () => {
    expect((await post({ mimeType: "text/html", base64: "AAAA" }, "good")).status).toBe(400);
    const big = "A".repeat(MAX_EVENT_FILE_BASE64 + 1);
    expect((await post({ mimeType: "application/pdf", base64: big }, "good")).status).toBe(413);
    expect(askedAi()).toHaveLength(0);
  });

  it("sends PDFs as documents and photos as images", async () => {
    const response = await post({ mimeType: "application/pdf", base64: "AAAA", today: "2026-12-27" }, "good");
    expect(response.status).toBe(200);
    expect((await response.json()).events[0]).toMatchObject({ title: "Quiz", start: "2027-02-01T09:00" });
    await post({ mimeType: "image/jpeg", base64: "AAAA" }, "good");
    const [pdf, photo] = askedAi().map((c) => c.body.messages[0].content);
    expect(pdf[0].type).toBe("document");
    expect(pdf[1].text).toContain("Today is 2026-12-27");
    expect(photo[0].type).toBe("image");
  });

  it("reports a cut-off list instead of returning part of it", async () => {
    ai.body = { stop_reason: "max_tokens", content: [] };
    expect((await post({ mimeType: "application/pdf", base64: "AAAA" }, "good")).status).toBe(422);
  });

  it("reports an AI failure", async () => {
    ai = { ok: false, status: 400, body: { error: { message: "bad file" } } };
    expect((await post({ mimeType: "image/jpeg", base64: "AAAA" }, "good")).status).toBe(502);
  });
});
