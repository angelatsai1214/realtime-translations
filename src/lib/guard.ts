import { requireIdentity } from "../../cursor/identity";
import { isSameOriginMutation } from "@/lib/csrf";

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 120;
const MAX_KEYS = 200;
const hits = new Map<string, number[]>();

export async function requireCaller(
  request: Request,
  options: { mutation: boolean; maxPerWindow?: number },
) {
  const { mutation } = options;
  const identity = await requireIdentity(request);
  if (identity instanceof Response) {
    identity.headers.set("cache-control", "private, no-store");
    return identity;
  }
  if (mutation && !isSameOriginMutation(request)) {
    return jsonError("Forbidden", 403);
  }
  if (tooMany(identity.sub, options.maxPerWindow ?? MAX_PER_WINDOW)) {
    return jsonError("Too many requests", 429);
  }
  return identity;
}

export function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return Response.json(
    { error, ...extra },
    { status, headers: { "cache-control": "private, no-store" } },
  );
}

export function jsonOk(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function tooMany(viewer: string, maxPerWindow: number): boolean {
  const now = Date.now();
  if (hits.size > MAX_KEYS) {
    for (const [key, times] of hits) {
      const recent = times.filter((time) => now - time < WINDOW_MS);
      if (recent.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, recent);
      }
    }
    if (hits.size > MAX_KEYS) {
      const oldest = hits.keys().next().value;
      if (oldest) {
        hits.delete(oldest);
      }
    }
  }
  const recent = (hits.get(viewer) ?? []).filter((time) => now - time < WINDOW_MS);
  recent.push(now);
  hits.set(viewer, recent);
  return recent.length > maxPerWindow;
}
