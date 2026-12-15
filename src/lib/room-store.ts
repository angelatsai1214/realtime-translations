import type { PipelineSettings } from "@/lib/pipeline";
import { parsePipeline } from "@/lib/pipeline";
import { normalizeRoomCode } from "@/lib/room-code";

export type RoomRecord = {
  code: string;
  settings: PipelineSettings;
  createdAt: number;
};

const MAX_ROOMS = 40;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const rooms = new Map<string, RoomRecord>();

export function readRoom(code: string): RoomRecord | null {
  pruneRooms();
  const key = normalizeRoomCode(code);
  if (!key) {
    return null;
  }
  return rooms.get(key) ?? null;
}

export function upsertRoom(code: string, settings: PipelineSettings): RoomRecord {
  pruneRooms();
  const key = normalizeRoomCode(code);
  const existing = rooms.get(key);
  if (existing) {
    return existing;
  }
  const record: RoomRecord = {
    code: key,
    settings: parsePipeline(settings),
    createdAt: Date.now(),
  };
  rooms.set(key, record);
  if (rooms.size > MAX_ROOMS) {
    const oldest = [...rooms.values()].sort((a, b) => a.createdAt - b.createdAt)[0];
    if (oldest && oldest.code !== key) {
      rooms.delete(oldest.code);
    }
  }
  return record;
}

function pruneRooms() {
  const cutoff = Date.now() - ROOM_TTL_MS;
  for (const [key, room] of rooms) {
    if (room.createdAt < cutoff) {
      rooms.delete(key);
    }
  }
}
