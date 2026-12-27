/** @jest-environment node */
import { NextRequest } from "next/server";
import { POST } from "../app/api/ai/route";

const ACTIONS = [
  { action: "parse-task", input: "Call mom tomorrow" },
  { action: "breakdown", task: { title: "Essay" } },
  { action: "copilot", question: "What now?" },
  { action: "focus-enforcer-verify", taskTitle: "Essay", mimeType: "image/jpeg", imageBase64: "AAAA" },
];

describe("POST /api/ai sign-in", () => {
  const realFetch = global.fetch;
  const urls: string[] = [];
  const askedAi = () => urls.filter((url) => url.includes("anthropic")).length;

  beforeEach(() => {
    urls.length = 0;
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "test";
    process.env.ANTHROPIC_API_KEY = "test";
    global.fetch = jest.fn(async (url: any, init: any) => {
      urls.push(String(url));
      if (String(url).includes("identitytoolkit")) {
        const good = JSON.parse(init.body).idToken === "good";
        return { ok: good, json: async () => (good ? { users: [{ localId: "u1" }] } : {}) };
      }
      const text = JSON.stringify({ title: "Call mom", steps: ["Open doc"], answer: "Start small", match: true, confidence: 1 });
      return { ok: true, json: async () => ({ content: [{ type: "text", text }] }) };
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  const post = (body: unknown, token?: string) =>
    POST(
      new NextRequest("http://localhost/api/ai", {
        method: "POST",
        headers: token ? { authorization: `Bearer ${token}` } : {},
        body: JSON.stringify(body),
      }),
    );

  it.each(ACTIONS)("$action: no sign-in or a bad one gets 401 and never reaches the AI", async (body) => {
    expect((await post(body)).status).toBe(401);
    expect((await post(body, "bad")).status).toBe(401);
    expect(askedAi()).toBe(0);
  });

  it.each(ACTIONS)("$action: still works when signed in", async (body) => {
    expect((await post(body, "good")).status).toBe(200);
    expect(askedAi()).toBe(1);
  });
});
