import { isSameOriginMutation } from "@/lib/csrf";
import { parsePipeline } from "@/lib/pipeline";
import { readRoom, upsertRoom } from "@/lib/room-store";
import { normalizeRoomCode } from "@/lib/room-code";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const { code } = await params;
  const room = readRoom(code);
  if (!room) {
    return Response.json({ error: "Room not started yet" }, { status: 404 });
  }
  return Response.json(room);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const { code } = await params;
  const key = normalizeRoomCode(code);
  if (!key) {
    return Response.json({ error: "Enter a room code" }, { status: 400 });
  }
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const payload = body as { settings?: unknown };
  const room = upsertRoom(key, parsePipeline(payload.settings));
  return Response.json(room);
}
