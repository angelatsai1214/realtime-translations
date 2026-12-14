import { readLiveKitConfig } from "@/lib/livekit-env";

export async function GET() {
  const config = readLiveKitConfig();
  return Response.json({
    configured: config !== null,
    livekitHost: config ? hostLabel(config.url) : null,
  });
}

function hostLabel(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "livekit";
  }
}
