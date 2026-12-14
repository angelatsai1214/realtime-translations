import { readLiveKitConfig } from "@/lib/livekit-env";
import { readPipecatUrl } from "@/lib/pipecat-env";

export async function GET() {
  const livekit = readLiveKitConfig();
  const pipecatUp = await probePipecat();
  return Response.json({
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
  const url = readPipecatUrl();
  try {
    const response = await fetch(`${url}/health`, {
      signal: AbortSignal.timeout(800),
    });
    return response.ok;
  } catch {
    return false;
  }
}
