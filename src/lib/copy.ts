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
};

export const COPY: Record<UiLang, Copy> = {
  en: {
    product: "Beside",
    tagline: "Speak in your language. They hear theirs while you are still talking.",
    taglineOther: "用你的语言说话。对方会马上听到翻译，不必等你说完。",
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
  },
  zh: {
    product: "Beside 边说边译",
    tagline: "用你的语言说话。对方会马上听到翻译，不必等你说完。",
    taglineOther: "Speak in your language. They hear theirs while you are still talking.",
    howTitle: "为什么能边说边译",
    howBody:
      "你一边说，系统一边把短句听写成文字、翻译，再用对方的语言读出来。大约两秒后开始出声，和你还在说的话叠在一起，像同声传译。",
    speakPrompt: "我会说",
    yourName: "你的名字",
    namePlaceholder: "爸爸，或你的名字",
    startRoom: "开始通话",
    joinRoom: "用房间号加入",
    roomCode: "房间号",
    roomCodePlaceholder: "六个字母",
    needMic: "通话需要使用麦克风。请尽量戴耳机，避免扬声器里的翻译再被麦克风听到。",
    setupTitle: "还没有接上 LiveKit",
    setupBody:
      "房间界面可以先看。要听到实时翻译，请填入 LiveKit Cloud 密钥并运行翻译程序。在此之前只是演示布局，不会出声翻译。",
    waitingOther: "正在等对方加入",
    waitingInterpreter: "正在等翻译程序加入",
    live: "通话中",
    youSpeak: "你正在说",
    theyHear: "对方听到",
    captions: "字幕",
    originalVolume: "原声大小",
    mute: "关闭麦克风",
    unmute: "打开麦克风",
    leave: "离开",
    copyLink: "复制邀请链接",
    copied: "已复制",
    headphones: "尽量戴耳机，避免翻译声音再进麦克风。",
    latency: "开口到译出",
    emptyCaptions: "有人说话时，原文和译文会出现在这里。",
    errorGeneric: "无法加入房间。请检查 LiveKit 密钥后再试。",
    errorMic: "没有麦克风权限。请允许麦克风后刷新。",
    connecting: "正在连接…",
    interpreterReady: "翻译正在听",
    interpreterMissing: "翻译程序还没有进入这个房间",
    sampleBanner:
      "示例模式 — 还没有 LiveKit 密钥，所以这只是通话界面。填入密钥并运行翻译程序后，才会听到译出的声音。",
  },
};

export function uiLangFromSpeech(code: string): UiLang {
  return code === "zh" ? "zh" : "en";
}

export function theyHearLabel(language: Language, ui: UiLang): string {
  if (ui === "zh") {
    return language.code === "en" ? "英语" : language.native;
  }
  return language.name;
}
