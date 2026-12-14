export function readPipecatUrl(): string {
  return (process.env.PIPECAT_URL ?? "http://127.0.0.1:7860").replace(/\/$/, "");
}
