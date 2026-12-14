export const TRANSPORTS = ["livekit", "pipecat"] as const;
export const STT_MODELS = ["deepgram-nova-3", "deepgram-nova-2", "whisper-local"] as const;
export const TTS_MODELS = ["cartesia-sonic-3", "cartesia-sonic-2", "kokoro-local"] as const;
export const TRANSLATE_MODELS = ["gemini-flash-lite", "google", "libretranslate"] as const;

export type TransportId = (typeof TRANSPORTS)[number];
export type SttId = (typeof STT_MODELS)[number];
export type TtsId = (typeof TTS_MODELS)[number];
export type TranslateId = (typeof TRANSLATE_MODELS)[number];

export type PipelineSettings = {
  transport: TransportId;
  stt: SttId;
  tts: TtsId;
  translate: TranslateId;
};

export const DEFAULT_PIPELINE: PipelineSettings = {
  transport: "livekit",
  stt: "deepgram-nova-3",
  tts: "cartesia-sonic-3",
  translate: "gemini-flash-lite",
};

export const PIPELINE_STORAGE_KEY = "beside.pipeline";

const TRANSPORT_SET = new Set<string>(TRANSPORTS);
const STT_SET = new Set<string>(STT_MODELS);
const TTS_SET = new Set<string>(TTS_MODELS);
const TRANSLATE_SET = new Set<string>(TRANSLATE_MODELS);

export function parsePipeline(input: unknown): PipelineSettings {
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  return {
    transport: TRANSPORT_SET.has(String(raw.transport))
      ? (raw.transport as TransportId)
      : DEFAULT_PIPELINE.transport,
    stt: STT_SET.has(String(raw.stt)) ? (raw.stt as SttId) : DEFAULT_PIPELINE.stt,
    tts: TTS_SET.has(String(raw.tts)) ? (raw.tts as TtsId) : DEFAULT_PIPELINE.tts,
    translate: TRANSLATE_SET.has(String(raw.translate))
      ? (raw.translate as TranslateId)
      : DEFAULT_PIPELINE.translate,
  };
}

export function pipelineFromSearchParams(params: {
  get(name: string): string | null;
}): PipelineSettings {
  return parsePipeline({
    transport: params.get("transport"),
    stt: params.get("stt"),
    tts: params.get("tts"),
    translate: params.get("translate"),
  });
}

export function pipelineQuery(settings: PipelineSettings): string {
  return new URLSearchParams({
    transport: settings.transport,
    stt: settings.stt,
    tts: settings.tts,
    translate: settings.translate,
  }).toString();
}

export function roomInviteUrl(origin: string, code: string, settings: PipelineSettings): string {
  return `${origin}/room/${code}?${pipelineQuery(settings)}`;
}

export function loadStoredPipeline(): PipelineSettings {
  if (typeof window === "undefined") {
    return DEFAULT_PIPELINE;
  }
  try {
    return parsePipeline(JSON.parse(localStorage.getItem(PIPELINE_STORAGE_KEY) ?? "{}"));
  } catch {
    return DEFAULT_PIPELINE;
  }
}

export function storePipeline(settings: PipelineSettings) {
  localStorage.setItem(PIPELINE_STORAGE_KEY, JSON.stringify(settings));
}

export const PIPELINE_OPTIONS: {
  transports: { id: TransportId; label: string; labelZh: string; hint: string; hintZh: string }[];
  stt: { id: SttId; label: string; hint: string; hintZh: string }[];
  tts: { id: TtsId; label: string; hint: string; hintZh: string }[];
  translate: { id: TranslateId; label: string; hint: string; hintZh: string }[];
} = {
  transports: [
    {
      id: "livekit",
      label: "LiveKit",
      labelZh: "LiveKit",
      hint: "Cloud rooms. Needs LiveKit keys and the LiveKit worker.",
      hintZh: "雲端房間。需要 LiveKit 金鑰和 LiveKit 翻譯程式。",
    },
    {
      id: "pipecat",
      label: "Pipecat",
      labelZh: "Pipecat",
      hint: "Peer WebRTC, no LiveKit Cloud. Needs the Pipecat worker.",
      hintZh: "點對點 WebRTC，不必用 LiveKit Cloud。需要 Pipecat 翻譯程式。",
    },
  ],
  stt: [
    {
      id: "deepgram-nova-3",
      label: "Deepgram Nova-3",
      hint: "Streaming. Best for the 2–3s overlap target.",
      hintZh: "串流辨識。最接近兩到三秒邊說邊譯。",
    },
    {
      id: "deepgram-nova-2",
      label: "Deepgram Nova-2",
      hint: "Streaming, slightly older model.",
      hintZh: "串流辨識，較舊的型號。",
    },
    {
      id: "whisper-local",
      label: "Whisper (local)",
      hint: "Open source. Waits for a pause, so overlap is worse.",
      hintZh: "開源。要等你停頓，比較無法疊聲。",
    },
  ],
  tts: [
    {
      id: "cartesia-sonic-3",
      label: "Cartesia Sonic 3",
      hint: "Fast first audio, including Traditional Chinese.",
      hintZh: "出聲快，含繁體中文。",
    },
    {
      id: "cartesia-sonic-2",
      label: "Cartesia Sonic 2",
      hint: "Previous Cartesia voice model.",
      hintZh: "前一代 Cartesia 聲音。",
    },
    {
      id: "kokoro-local",
      label: "Kokoro (local)",
      hint: "Open weights via Kokoro-FastAPI.",
      hintZh: "開源權重，走本機 Kokoro-FastAPI。",
    },
  ],
  translate: [
    {
      id: "gemini-flash-lite",
      label: "Gemini Flash Lite",
      hint: "Default. Works with LiveKit Inference keys.",
      hintZh: "預設。可用 LiveKit Inference 金鑰。",
    },
    {
      id: "google",
      label: "Google Translate",
      hint: "Needs GOOGLE_TRANSLATE_API_KEY. Often the lowest latency.",
      hintZh: "需要 GOOGLE_TRANSLATE_API_KEY。通常最快。",
    },
    {
      id: "libretranslate",
      label: "LibreTranslate",
      hint: "Open source. Point LIBRETRANSLATE_URL at your server.",
      hintZh: "開源。把 LIBRETRANSLATE_URL 指到你的伺服器。",
    },
  ],
};
