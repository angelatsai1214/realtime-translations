import { isSameOriginMutation } from "@/lib/csrf";
import { parsePipeline } from "@/lib/pipeline";
import { readPipecatUrl } from "@/lib/pipecat-env";
import { upsertRoom } from "@/lib/room-store";
import { normalizeRoomCode } from "@/lib/room-code";

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return proxy(request, "POST");
}

export async function PATCH(request: Request) {
  if (!isSameOriginMutation(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return proxy(request, "PATCH");
}

async function proxy(request: Request, method: "POST" | "PATCH") {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (method === "POST" && body && typeof body === "object") {
    const payload = body as {
      requestData?: { room?: string; settings?: unknown };
      request_data?: { room?: string; settings?: unknown };
    };
    const meta = payload.requestData ?? payload.request_data;
    const room = normalizeRoomCode(String(meta?.room ?? ""));
    if (room) {
      upsertRoom(room, parsePipeline(meta?.settings));
    }
  }

  const url = readPipecatUrl();
  try {
    const response = await fetch(`${url}/api/offer`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    return new Response(text, {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? "application/json" },
    });
  } catch {
    return Response.json(
      { error: "Pipecat worker is not running", configured: false },
      { status: 503 },
    );
  }
}
