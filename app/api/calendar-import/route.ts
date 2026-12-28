import { NextRequest, NextResponse } from "next/server";
import {
  EVENT_FILE_TYPES,
  EVENT_TOOL,
  eventPrompt,
  isDateKey,
  MAX_EVENT_FILE_BASE64,
  normalizeExtractedEvents,
} from "@/lib/eventExtraction";
import { requireKeptAuth } from "@/lib/kept/server";

/** Reads grids like work schedules, where a small model can mix up the days. */
const MODEL = "claude-sonnet-5-6";

/** Long PDFs can take a while to read. */
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Reads calendar events out of one photo or PDF. Signed-in users only. The file is never stored or logged. */
export async function POST(request: NextRequest) {
  try {
    await requireKeptAuth(request);
  } catch {
    return fail("Sign in again, then retry.", 401);
  }

  const body = await request.json().catch(() => null);
  const mimeType = body?.mimeType;
  const data = body?.base64;
  if (!EVENT_FILE_TYPES.includes(mimeType) || typeof data !== "string" || !data) {
    return fail("Choose a photo or a PDF.", 400);
  }
  if (data.length > MAX_EVENT_FILE_BASE64) return fail("That file is too big. Keep it under 3 MB.", 413);

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail("AI is not configured yet. Add ANTHROPIC_API_KEY in Vercel, then redeploy.", 503);
  const today = isDateKey(body.today) ? body.today : new Date().toISOString().slice(0, 10);

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        // Covers its thinking too.
        max_tokens: 24_000,
        tools: [EVENT_TOOL],
        messages: [
          {
            role: "user",
            content: [
              {
                type: mimeType === "application/pdf" ? "document" : "image",
                source: { type: "base64", media_type: mimeType, data },
              },
              { type: "text", text: eventPrompt(today) },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(55_000),
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => null);
      console.error("calendar-import: AI request failed", response.status, problem?.error?.message);
      return fail("Could not read that file. Try a clearer photo or a different PDF.", 502);
    }

    const message = await response.json();
    // Cut off mid-list: some events would be missing without anyone knowing.
    if (message.stop_reason === "max_tokens") return fail("That file has too many events. Try fewer pages.", 422);
    const call = message.content?.find((part: { type?: string }) => part.type === "tool_use");
    if (!Array.isArray(call?.input?.events)) return fail("Could not read that file. Try a clearer photo or a different PDF.", 502);
    return NextResponse.json({ events: normalizeExtractedEvents(call.input.events) });
  } catch {
    return fail("Reading that file took too long. Try again, or try fewer pages.", 504);
  }
}
