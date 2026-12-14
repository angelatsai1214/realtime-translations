export type Language = {
  code: string;
  stt: string;
  tts: string;
  name: string;
  native: string;
  script: "latin" | "cjk" | "other";
};

export const LANGUAGES: Language[] = [
  {
    code: "zh",
    stt: "zh-TW",
    tts: "zh",
    name: "Traditional Chinese",
    native: "繁體中文",
    script: "cjk",
  },
  {
    code: "en",
    stt: "en",
    tts: "en",
    name: "English",
    native: "English",
    script: "latin",
  },
  {
    code: "es",
    stt: "es",
    tts: "es",
    name: "Spanish",
    native: "Español",
    script: "latin",
  },
  {
    code: "vi",
    stt: "vi",
    tts: "vi",
    name: "Vietnamese",
    native: "Tiếng Việt",
    script: "latin",
  },
  {
    code: "ko",
    stt: "ko",
    tts: "ko",
    name: "Korean",
    native: "한국어",
    script: "cjk",
  },
  {
    code: "ja",
    stt: "ja",
    tts: "ja",
    name: "Japanese",
    native: "日本語",
    script: "cjk",
  },
  {
    code: "fr",
    stt: "fr",
    tts: "fr",
    name: "French",
    native: "Français",
    script: "latin",
  },
];

export const LANGUAGE_CODES = LANGUAGES.map((language) => language.code);

export function languageByCode(code: string): Language | undefined {
  return LANGUAGES.find((language) => language.code === code);
}

export function isLanguageCode(value: string): boolean {
  return LANGUAGE_CODES.includes(value);
}

export const AGENT_IDENTITY = "interpreter";
export const AGENT_NAME = "interpreter";
export const LANGUAGE_ATTRIBUTE = "language";
export const CAPTION_TOPIC = "lk.captions";
export const LATENCY_TOPIC = "lk.latency";

export function translatedTrackName(speakerIdentity: string, targetLang: string) {
  return `tx:${speakerIdentity}:${targetLang}`;
}

export function parseTranslatedTrackName(trackName: string): {
  speakerIdentity: string;
  targetLang: string;
} | null {
  if (!trackName.startsWith("tx:")) {
    return null;
  }
  const rest = trackName.slice(3);
  const split = rest.lastIndexOf(":");
  if (split <= 0) {
    return null;
  }
  return {
    speakerIdentity: rest.slice(0, split),
    targetLang: rest.slice(split + 1),
  };
}
