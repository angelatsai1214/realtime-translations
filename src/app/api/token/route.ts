import { AccessToken } from "livekit-server-sdk";
import { RoomAgentDispatch, RoomConfiguration } from "@livekit/protocol";
import { jsonError, jsonOk, requireCaller } from "@/lib/guard";
import { AGENT_NAME, isLanguageCode, LANGUAGE_ATTRIBUTE } from "@/lib/languages";
import { readLiveKitConfig } from "@/lib/livekit-env";
import { parsePipeline } from "@/lib/pipeline";
import { upsertRoom } from "@/lib/room-store";

export async function POST(request: Request) {
  const caller = await requireCaller(request, { mutation: true, maxPerWindow: 20 });
  if (caller instanceof Response) {
    return caller;
  }

  const config = readLiveKitConfig();
  if (!config) {
    return jsonError("LiveKit is not configured", 503, { configured: false });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON", 400);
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
    return jsonError("Enter a room code", 400);
  }
  if (!isLanguageCode(language)) {
    return jsonError("Pick a language", 400);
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

  return jsonOk({
    token: await token.toJwt(),
    url: config.url,
    identity,
    room,
    language,
    settings,
  });
}

function sanitizeRoom(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 24);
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
