"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PipecatClient } from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { COPY, theyHearLabel, uiLangFromSpeech } from "@/lib/copy";
import { LANGUAGES, languageByCode } from "@/lib/languages";
import type { PipelineSettings } from "@/lib/pipeline";
import { cn } from "@/lib/utils";

type Caption = {
  id: string;
  speakerName: string;
  original: string;
  translated: string;
  final: boolean;
  ttftMs?: number;
};

type Person = {
  identity: string;
  name: string;
  language: string;
  self: boolean;
};

export function PipecatCall({
  code,
  name,
  language,
  settings,
}: {
  code: string;
  name: string;
  language: string;
  settings: PipelineSettings;
}) {
  const router = useRouter();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [originalVolume, setOriginalVolume] = useState(28);
  const [copied, setCopied] = useState(false);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [ttftMs, setTtftMs] = useState<number | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [interpreterIn, setInterpreterIn] = useState(false);
  const clientRef = useRef<PipecatClient | null>(null);

  const ui = uiLangFromSpeech(language);
  const copy = COPY[ui];
  const myLang = languageByCode(language) ?? LANGUAGES[1];

  useEffect(() => {
    let cancelled = false;
    const client = new PipecatClient({
      transport: new SmallWebRTCTransport({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      }),
      enableMic: true,
      enableCam: false,
      callbacks: {
        onConnected: () => {
          if (!cancelled) {
            setLive(true);
            setConfigured(true);
            setInterpreterIn(true);
          }
        },
        onDisconnected: () => {
          if (!cancelled) {
            setLive(false);
            setInterpreterIn(false);
          }
        },
        onBotReady: () => {
          if (!cancelled) {
            setInterpreterIn(true);
            setConfigured(true);
          }
        },
        onServerMessage: (data: unknown) => {
          if (cancelled) {
            return;
          }
          applyServerMessage(data, setCaptions, setTtftMs, setPeople, name);
        },
        onError: (message) => {
          if (cancelled) {
            return;
          }
          const text = JSON.stringify(message).toLowerCase();
          if (text.includes("microphone")) {
            setError(copy.errorMic);
          }
        },
      },
    });

    clientRef.current = client;
    client
      .connect({
        webrtcRequestParams: {
          endpoint: "/api/pipecat/offer",
          requestData: {
            room: code,
            name,
            language,
            settings,
          },
        },
      })
      .then(() => {
        if (!cancelled) {
          setConfigured(true);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        const message = err instanceof Error ? err.message : "";
        if (message.toLowerCase().includes("microphone")) {
          setError(copy.errorMic);
        } else {
          setConfigured(false);
          setError(copy.sampleBannerPipecat);
        }
      });

    return () => {
      cancelled = true;
      void client.disconnect();
      clientRef.current = null;
    };
  }, [code, copy.errorMic, copy.sampleBannerPipecat, language, name, settings]);

  async function toggleMic() {
    const client = clientRef.current;
    if (!client) {
      return;
    }
    const next = !micOn;
    client.enableMic(next);
    setMicOn(next);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  const others = people.filter((person) => !person.self);
  const otherLang = languageByCode(others[0]?.language ?? "") ?? null;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      {configured === false || error ? (
        <div className="rounded-xl border border-amber-700/20 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {error ?? copy.sampleBannerPipecat}
        </div>
      ) : null}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-primary">{copy.product}</p>
          <h1 className="mt-1 font-mono text-3xl font-semibold tracking-[0.18em] uppercase">
            {code}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Pipecat · {settings.stt} · {settings.tts}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{copy.headphones}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void copyLink()}>
            {copied ? copy.copied : copy.copyLink}
          </Button>
          <Button variant="ghost" onClick={() => router.push("/")}>
            {copy.leave}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        <StatusPill ok={live}>{live ? copy.live : copy.connecting}</StatusPill>
        <StatusPill ok={interpreterIn}>
          {interpreterIn ? copy.interpreterReady : copy.interpreterMissing}
        </StatusPill>
        <StatusPill ok={others.length > 0}>
          {others.length > 0 ? others.map((person) => person.name).join(", ") : copy.waitingOther}
        </StatusPill>
        {ttftMs != null ? (
          <StatusPill ok={ttftMs <= 3000}>
            {copy.latency} {formatMs(ttftMs)}
          </StatusPill>
        ) : null}
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        <PersonCard title={copy.youSpeak} name={name} language={myLang.native} speaking={micOn && live} />
        <PersonCard
          title={copy.theyHear}
          name={others[0]?.name ?? "—"}
          language={otherLang ? theyHearLabel(otherLang, ui) : "—"}
          speaking={Boolean(others[0])}
        />
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 className="mb-3 text-base font-medium">{copy.captions}</h2>
        <div className="flex max-h-[40vh] min-h-40 flex-col gap-3 overflow-y-auto">
          {captions.length === 0 && configured === false ? (
            <p className="text-sm leading-6 text-muted-foreground">{copy.sampleBannerPipecat}</p>
          ) : captions.length === 0 ? (
            <p className="text-sm leading-6 text-muted-foreground">{copy.emptyCaptions}</p>
          ) : (
            captions
              .slice()
              .reverse()
              .map((caption) => (
                <article key={caption.id} className="rounded-lg bg-muted/50 px-3 py-2">
                  <p className="text-xs text-muted-foreground">
                    {caption.speakerName}
                    {caption.ttftMs ? ` · ${formatMs(caption.ttftMs)}` : ""}
                  </p>
                  <p className="mt-1 text-lg leading-7">{caption.original}</p>
                  {caption.translated ? (
                    <p className="mt-1 text-base leading-7 text-primary">{caption.translated}</p>
                  ) : null}
                </article>
              ))
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
        <Button
          size="lg"
          variant={micOn ? "default" : "secondary"}
          className="h-12 min-w-40"
          onClick={() => void toggleMic()}
        >
          {micOn ? copy.mute : copy.unmute}
        </Button>
        <div className="flex flex-1 flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{copy.originalVolume}</span>
            <span className="text-sm tabular-nums text-muted-foreground">{originalVolume}%</span>
          </div>
          <Slider
            min={0}
            max={100}
            value={[originalVolume]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value;
              setOriginalVolume(typeof next === "number" ? next : 28);
            }}
          />
        </div>
      </section>
    </main>
  );
}

function applyServerMessage(
  data: unknown,
  setCaptions: React.Dispatch<React.SetStateAction<Caption[]>>,
  setTtftMs: React.Dispatch<React.SetStateAction<number | null>>,
  setPeople: React.Dispatch<React.SetStateAction<Person[]>>,
  selfName: string,
) {
  if (!data || typeof data !== "object") {
    return;
  }
  const message = data as {
    type?: string;
    speakerName?: string;
    original?: string;
    translated?: string;
    final?: boolean;
    ttftMs?: number;
    people?: Person[];
  };
  if (message.type === "peers" && Array.isArray(message.people)) {
    setPeople(
      message.people.map((person) => ({
        ...person,
        self: person.name === selfName || person.self,
      })),
    );
    return;
  }
  if (message.type === "latency" && typeof message.ttftMs === "number") {
    setTtftMs(message.ttftMs);
    return;
  }
  if (message.type !== "caption") {
    return;
  }
  setCaptions((current) => {
    const next: Caption = {
      id: `${message.speakerName}-${Date.now()}`,
      speakerName: message.speakerName ?? "—",
      original: message.original ?? "",
      translated: message.translated ?? "",
      final: Boolean(message.final),
      ttftMs: message.ttftMs,
    };
    const withoutInterim = current.filter(
      (item) => !(item.speakerName === next.speakerName && !item.final),
    );
    return [...withoutInterim, next].slice(-40);
  });
  if (message.ttftMs) {
    setTtftMs(message.ttftMs);
  }
}

function PersonCard({
  title,
  name,
  language,
  speaking,
}: {
  title: string;
  name: string;
  language: string;
  speaking: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
      <p className="mt-2 text-2xl font-medium">{name}</p>
      <p className="mt-1 text-sm text-muted-foreground">{language}</p>
      <p className={cn("mt-3 text-sm", speaking ? "text-primary" : "text-muted-foreground")}>
        {speaking ? "●" : "○"}
      </p>
    </div>
  );
}

function StatusPill({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-sm",
        ok ? "bg-emerald-50 text-emerald-900" : "bg-muted text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

function formatMs(value: number): string {
  if (value < 1000) {
    return `${value} ms`;
  }
  return `${(value / 1000).toFixed(1)} s`;
}
