import { jsonOk, requireCaller } from "@/lib/guard";
import { readLiveKitConfig } from "@/lib/livekit-env";
import { readPipecatUrl } from "@/lib/pipecat-env";

let lastProbe = { at: 0, up: false };

export async function GET(request: Request) {
  const caller = await requireCaller(request, { mutation: false });
  if (caller instanceof Response) {
    return caller;
  }
  const livekit = readLiveKitConfig();
  const pipecatUp = await probePipecat();
  return jsonOk({
    configured: livekit !== null || pipecatUp,
    livekit: {
      configured: livekit !== null,
      host: livekit ? hostLabel(livekit.url) : null,
    },
    pipecat: {
      configured: pipecatUp,
    },
  });
}

function hostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "livekit";
  }
}

async function probePipecat(): Promise<boolean> {
  const now = Date.now();
  if (now - lastProbe.at < 5000) {
    return lastProbe.up;
  }
  const url = readPipecatUrl();
  try {
    const response = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(800),
    });
    lastProbe = { at: now, up: response.ok };
    return lastProbe.up;
  } catch {
    lastProbe = { at: now, up: false };
    return false;
  }
}
