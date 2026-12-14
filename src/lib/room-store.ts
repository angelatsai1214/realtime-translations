import type { PipelineSettings } from "@/lib/pipeline";
import { parsePipeline } from "@/lib/pipeline";
import { normalizeRoomCode } from "@/lib/room-code";

export type RoomRecord = {
  code: string;
  settings: PipelineSettings;
  createdAt: number;
};

const rooms = new Map<string, RoomRecord>();

export function readRoom(code: string): RoomRecord | null {
  const key = normalizeRoomCode(code);
  if (!key) {
    return null;
  }
  return rooms.get(key) ?? null;
}

export function upsertRoom(code: string, settings: PipelineSettings): RoomRecord {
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
  return record;
}
