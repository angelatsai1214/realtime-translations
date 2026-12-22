import type { Language } from "@/lib/languages";

export type UiLang = "en" | "zh";

export type Copy = {
  product: string;
  tagline: string;
  taglineOther: string;
  howTitle: string;
  howBody: string;
  speakPrompt: string;
  yourName: string;
  namePlaceholder: string;
  startRoom: string;
  joinRoom: string;
  roomCode: string;
  roomCodePlaceholder: string;
  needMic: string;
  setupTitle: string;
  setupBody: string;
  waitingOther: string;
  waitingInterpreter: string;
  live: string;
  youSpeak: string;
  theyHear: string;
  captions: string;
  originalVolume: string;
  mute: string;
  unmute: string;
  leave: string;
  copyLink: string;
  copied: string;
  headphones: string;
  latency: string;
  emptyCaptions: string;
  errorGeneric: string;
  errorMic: string;
  connecting: string;
  interpreterReady: string;
  interpreterMissing: string;
  sampleBanner: string;
  sampleBannerPipecat: string;
  errorTooMany: string;
};

export const COPY: Record<UiLang, Copy> = {
  en: {
    product: "Beside",
    tagline: "Speak in your language. They hear theirs while you are still talking.",
    taglineOther: "用你的語言說話。對方會馬上聽到翻譯，不必等你說完。",
    howTitle: "How the overlap works",
    howBody:
      "As you speak, short clauses are transcribed, translated, and spoken in the other language about two seconds later — over the rest of what you are saying, like a simultaneous interpreter.",
    speakPrompt: "I speak",
    yourName: "Your name",
    namePlaceholder: "Dad, or your name",
    startRoom: "Start a call",
    joinRoom: "Join with a code",
    roomCode: "Room code",
    roomCodePlaceholder: "six letters",
    needMic: "This call uses your microphone. Headphones help so the translation is not picked up again.",
    setupTitle: "LiveKit is not connected yet",
    setupBody:
      "The room UI works now. To hear live translation, add your LiveKit Cloud keys and run the interpreter worker. Until then this is a walkthrough of the call, not a live interpreter.",
    waitingOther: "Waiting for the other person",
    waitingInterpreter: "Waiting for the interpreter worker",
    live: "Live",
    youSpeak: "You are speaking",
    theyHear: "They hear",
    captions: "Captions",
    originalVolume: "Original voice",
    mute: "Mute mic",
    unmute: "Unmute mic",
    leave: "Leave",
    copyLink: "Copy invite link",
    copied: "Copied",
    headphones: "Use headphones if you can, so the spoken translation does not loop back into the mic.",
    latency: "Time to spoken translation",
    emptyCaptions: "When someone talks, the original and the translation appear here.",
    errorGeneric: "Could not join the room. Check the LiveKit keys and try again.",
    errorMic: "Microphone permission was blocked. Allow the mic and reload.",
    connecting: "Connecting…",
    interpreterReady: "Interpreter is listening",
    interpreterMissing: "Interpreter worker is not in this room yet",
    sampleBanner:
      "Sample mode — LiveKit keys are not set, so this is the call layout only. Translation audio starts after keys and the worker are running.",
    sampleBannerPipecat:
      "Sample mode — the Pipecat worker is not reachable, so this is the call layout only. Run npm run pipecat, then join again.",
    errorTooMany: "Too many join attempts. Wait a minute, then join again.",
  },
  zh: {
    product: "Beside 邊說邊譯",
    tagline: "用你的語言說話。對方會馬上聽到翻譯，不必等你說完。",
    taglineOther: "Speak in your language. They hear theirs while you are still talking.",
    howTitle: "為什麼能邊說邊譯",
    howBody:
      "你一邊說，系統一邊把短句聽寫成文字、翻譯，再用對方的語言讀出來。大約兩秒後開始出聲，和你還在說的話疊在一起，像同聲傳譯。",
    speakPrompt: "我會說",
    yourName: "你的名字",
    namePlaceholder: "爸爸，或你的名字",
    startRoom: "開始通話",
    joinRoom: "用房間號加入",
    roomCode: "房間號",
    roomCodePlaceholder: "六個字母",
    needMic: "通話需要使用麥克風。請盡量戴耳機，避免揚聲器裡的翻譯再被麥克風聽到。",
    setupTitle: "還沒有接上 LiveKit",
    setupBody:
      "房間介面可以先看。要聽到即時翻譯，請填入 LiveKit Cloud 金鑰並執行翻譯程式。在此之前只是示範版面，不會出聲翻譯。",
    waitingOther: "正在等對方加入",
    waitingInterpreter: "正在等翻譯程式加入",
    live: "通話中",
    youSpeak: "你正在說",
    theyHear: "對方聽到",
    captions: "字幕",
    originalVolume: "原聲大小",
    mute: "關閉麥克風",
    unmute: "打開麥克風",
    leave: "離開",
    copyLink: "複製邀請連結",
    copied: "已複製",
    headphones: "盡量戴耳機，避免翻譯聲音再進麥克風。",
    latency: "開口到譯出",
    emptyCaptions: "有人說話時，原文和譯文會出現在這裡。",
    errorGeneric: "無法加入房間。請檢查 LiveKit 金鑰後再試。",
    errorMic: "沒有麥克風權限。請允許麥克風後重新整理。",
    connecting: "正在連線…",
    interpreterReady: "翻譯正在聽",
    interpreterMissing: "翻譯程式還沒有進入這個房間",
    sampleBanner:
      "範例模式 — 還沒有 LiveKit 金鑰，所以這只是通話介面。填入金鑰並執行翻譯程式後，才會聽到譯出的聲音。",
    sampleBannerPipecat:
      "範例模式 — 連不到 Pipecat 翻譯程式，所以這只是通話介面。請執行 npm run pipecat 後再加入。",
    errorTooMany: "加入太多次了。請等一分鐘再試。",
  },
};

export function uiLangFromSpeech(code: string): UiLang {
  return code === "zh" ? "zh" : "en";
}

export function theyHearLabel(language: Language, ui: UiLang): string {
  if (ui === "zh") {
    return language.code === "en" ? "英語" : language.native;
  }
  return language.name;
}
