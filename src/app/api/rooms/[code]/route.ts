import { jsonError, jsonOk, requireCaller } from "@/lib/guard";
import { parsePipeline } from "@/lib/pipeline";
import { readRoom, upsertRoom } from "@/lib/room-store";
import { normalizeRoomCode } from "@/lib/room-code";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const caller = await requireCaller(request, { mutation: false });
  if (caller instanceof Response) {
    return caller;
  }
  const { code } = await params;
  const room = readRoom(code);
  if (!room) {
    return jsonError("Room not started yet", 404);
  }
  return jsonOk(room);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const caller = await requireCaller(request, { mutation: true });
  if (caller instanceof Response) {
    return caller;
  }
  const { code } = await params;
  const key = normalizeRoomCode(code);
  if (!key) {
    return jsonError("Enter a room code", 400);
  }
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const payload = body as { settings?: unknown };
  const room = upsertRoom(key, parsePipeline(payload.settings));
  return jsonOk(room);
}
