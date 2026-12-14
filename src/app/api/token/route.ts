import { AccessToken } from "livekit-server-sdk";
import { RoomAgentDispatch, RoomConfiguration } from "@livekit/protocol";
import { isSameOriginMutation } from "@/lib/csrf";
import { AGENT_NAME, isLanguageCode, LANGUAGE_ATTRIBUTE } from "@/lib/languages";
import { readLiveKitConfig } from "@/lib/livekit-env";
import { parsePipeline } from "@/lib/pipeline";
import { upsertRoom } from "@/lib/room-store";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, number[]>();

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const config = readLiveKitConfig();
  if (!config) {
    return Response.json(
      {
        error: "LiveKit is not configured",
        configured: false,
      },
      { status: 503 },
    );
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (tooMany(ip)) {
    return Response.json({ error: "Too many requests" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const payload = body as {
    room?: unknown;
    name?: unknown;
    language?: unknown;
    settings?: unknown;
  };

  const room = sanitizeRoom(String(payload.room ?? ""));
  const name = sanitizeName(String(payload.name ?? ""));
  const language = String(payload.language ?? "");

  if (!room) {
    return Response.json({ error: "Enter a room code" }, { status: 400 });
  }
  if (!isLanguageCode(language)) {
    return Response.json({ error: "Pick a language" }, { status: 400 });
  }
  const settings = upsertRoom(room, parsePipeline(payload.settings)).settings;

  const identity = `${slug(name)}-${randomId(6)}`;
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity,
    name,
    ttl: "2h",
    attributes: {
      [LANGUAGE_ATTRIBUTE]: language,
      transport: settings.transport,
      stt: settings.stt,
      tts: settings.tts,
      translate: settings.translate,
    },
  });
  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  token.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME })],
  });

  return Response.json({
    token: await token.toJwt(),
    url: config.url,
    identity,
    room,
    language,
    settings,
  });
}

function sanitizeRoom(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
}

function sanitizeName(value: string): string {
  const trimmed = value.trim().slice(0, 40);
  return trimmed || "Guest";
}

function slug(value: string): string {
  const ascii = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 18);
  return ascii || "guest";
}

function randomId(length: number): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

function tooMany(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}
