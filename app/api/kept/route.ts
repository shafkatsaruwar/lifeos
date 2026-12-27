import { NextRequest, NextResponse } from "next/server";
import { executeKeptCommand, searchKept } from "@/lib/kept/execute";
import { resolveKeptIntent, validateKeptCommand } from "@/lib/kept/intents";
import { normalizeKeptHub } from "@/lib/kept/normalize";
import { loadKeptHub, requireKeptAuth, saveKeptHub, serverTimestamp } from "@/lib/kept/server";
import type { KeptCommand, KeptHub } from "@/lib/kept/types";
import { emptyKeptHub } from "@/lib/kept/types";

const MAX_UTTERANCE = 500;

function jsonError(error: unknown) {
  const message = error instanceof Error ? error.message : "Kept request failed.";
  const status = typeof (error as { status?: number })?.status === "number"
    ? (error as { status: number }).status
    : message.includes("Sign in")
      ? 401
      : 500;
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: NextRequest) {
  try {
    const { uid, idToken } = await requireKeptAuth(request);
    const hub = await loadKeptHub(uid, idToken);
    const q = request.nextUrl.searchParams.get("q")?.trim() || "";
    const includePrivate = request.nextUrl.searchParams.get("private") !== "0";
    const items = q
      ? searchKept(hub, q, { includePrivate })
      : hub.items.filter((i) => !i.forgottenAt && !i.archived);
    return NextResponse.json({ hub, items });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { uid, idToken } = await requireKeptAuth(request);
    const body = await request.json().catch(() => ({}));
    const action = typeof body.action === "string" ? body.action : "";
    const serverNow = serverTimestamp();
    let hub = await loadKeptHub(uid, idToken);

    if (action === "list") {
      return NextResponse.json({ hub });
    }

    if (action === "intent") {
      const utterance = typeof body.utterance === "string" ? body.utterance.trim().slice(0, MAX_UTTERANCE) : "";
      if (!utterance) return NextResponse.json({ error: "Say or type something first." }, { status: 400 });

      const intent = resolveKeptIntent(utterance, hub, { includePrivate: true });
      return NextResponse.json({ intent, serverNow });
    }

    if (action === "execute") {
      const command = validateKeptCommand(body.command);
      if (!command) return NextResponse.json({ error: "Invalid Kept command." }, { status: 400 });

      const result = executeKeptCommand(hub, command as KeptCommand, {
        serverNow,
        includePrivate: true,
      });

      if (result.ok && (command.kind === "SAVE" || command.kind === "UPDATE" || command.kind === "FORGET")) {
        await saveKeptHub(uid, idToken, result.hub);
        hub = result.hub;
      }

      return NextResponse.json({ ...result, hub, serverNow });
    }

    if (action === "upsert-hub") {
      // Client may sync a full hub after local edits; timestamps rewritten server-side.
      const incoming = normalizeKeptHub(body.hub ?? emptyKeptHub(), serverNow);
      const merged: KeptHub = {
        ...incoming,
        items: incoming.items.map((item) => {
          const prev = hub.items.find((i) => i.id === item.id);
          return {
            ...item,
            createdAt: prev?.createdAt || serverNow,
            updatedAt: serverNow,
          };
        }),
        updatedAt: serverNow,
      };
      await saveKeptHub(uid, idToken, merged);
      return NextResponse.json({ ok: true, hub: merged, serverNow });
    }

    return NextResponse.json({ error: "Unknown Kept action." }, { status: 400 });
  } catch (error) {
    return jsonError(error);
  }
}
