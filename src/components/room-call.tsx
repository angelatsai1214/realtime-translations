"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ConnectionState,
  RemoteParticipant,
  RemoteTrack,
  Room,
  RoomEvent,
  Track,
} from "livekit-client";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { COPY, theyHearLabel, uiLangFromSpeech, type UiLang } from "@/lib/copy";
import {
  AGENT_IDENTITY,
  CAPTION_TOPIC,
  LANGUAGE_ATTRIBUTE,
  LATENCY_TOPIC,
  LANGUAGES,
  languageByCode,
  parseTranslatedTrackName,
} from "@/lib/languages";
import { DEFAULT_PIPELINE, type PipelineSettings } from "@/lib/pipeline";
import { cn } from "@/lib/utils";

type Caption = {
  id: string;
  speaker: string;
  speakerName: string;
  sourceLang: string;
  targetLang: string | null;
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

type TokenResponse = {
  token: string;
  url: string;
  identity: string;
  error?: string;
  configured?: boolean;
};

export function RoomCall({
  code,
  name,
  language,
  settings = DEFAULT_PIPELINE,
}: {
  code: string;
  name: string;
  language: string;
  settings?: PipelineSettings;
}) {
  const router = useRouter();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [micOn, setMicOn] = useState(true);
  const [originalVolume, setOriginalVolume] = useState(28);
  const originalVolumeRef = useRef(28);
  const [copied, setCopied] = useState(false);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [ttftMs, setTtftMs] = useState<number | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [interpreterIn, setInterpreterIn] = useState(false);
  const roomRef = useRef<Room | null>(null);
  const audioEls = useRef<Map<string, HTMLAudioElement>>(new Map());

  const ui = uiLangFromSpeech(language);
  const copy = COPY[ui];
  const myLang = languageByCode(language) ?? LANGUAGES[1];

  const applySubscriptions = useCallback(
    (room: Room, language: string, volume: number) => {
      const ducked = volume / 100;
      for (const participant of room.remoteParticipants.values()) {
        const isAgent =
          participant.identity === AGENT_IDENTITY ||
          participant.identity.startsWith("agent") ||
          Boolean(participant.attributes["lk.agent.state"]);
        for (const publication of participant.trackPublications.values()) {
          if (publication.kind !== Track.Kind.Audio) {
            continue;
          }
          const parsed = parseTranslatedTrackName(publication.trackName);
          const isTranslation = parsed?.targetLang === language;
          const isOriginalMic = !isAgent && !parsed;
          publication.setSubscribed(isTranslation || isOriginalMic);
          const track = publication.track;
          if (track && (isTranslation || isOriginalMic)) {
            attachTrack(track, publication.trackSid, isTranslation ? 1 : ducked, audioEls.current);
          }
        }
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const elements = audioEls.current;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    roomRef.current = room;

    const refreshPeople = () => {
      const next: Person[] = [];
      let interpreter = false;
      for (const participant of [room.localParticipant, ...room.remoteParticipants.values()]) {
        if (
          participant.identity === AGENT_IDENTITY ||
          Boolean(participant.attributes["lk.agent.state"])
        ) {
          interpreter = true;
          continue;
        }
        next.push({
          identity: participant.identity,
          name: participant.name || participant.identity,
          language: participant.attributes[LANGUAGE_ATTRIBUTE] || "",
          self: participant.identity === room.localParticipant.identity,
        });
      }
      setPeople(next);
      setInterpreterIn(interpreter);
    };

    const onCaption = (
      payload: Uint8Array,
      _participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (topic !== CAPTION_TOPIC && topic !== LATENCY_TOPIC) {
        return;
      }
      try {
        const data = JSON.parse(new TextDecoder().decode(payload)) as Caption & {
          type?: string;
          latency?: { ttftMs?: number };
          ttftMs?: number;
        };
        if (data.type === "latency" && typeof data.ttftMs === "number") {
          setTtftMs(data.ttftMs);
          return;
        }
        if (data.type !== "caption") {
          return;
        }
        setCaptions((current) => {
          const next: Caption = {
            id: `${data.speaker}-${Date.now()}`,
            speaker: data.speaker,
            speakerName: data.speakerName,
            sourceLang: data.sourceLang,
            targetLang: data.targetLang,
            original: data.original,
            translated: data.translated,
            final: data.final,
            ttftMs: data.latency?.ttftMs,
          };
          const withoutInterim = current.filter(
            (item) => !(item.speaker === next.speaker && !item.final),
          );
          const merged = [...withoutInterim, next];
          return merged.slice(-40);
        });
        if (data.latency?.ttftMs) {
          setTtftMs(data.latency.ttftMs);
        }
      } catch {
        /* ignore malformed packets */
      }
    };

    room.on(RoomEvent.ConnectionStateChanged, setConnection);
    room.on(RoomEvent.ParticipantConnected, refreshPeople);
    room.on(RoomEvent.ParticipantDisconnected, refreshPeople);
    room.on(RoomEvent.ParticipantAttributesChanged, refreshPeople);
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) {
        applySubscriptions(room, language, originalVolumeRef.current);
      }
    });
    room.on(RoomEvent.TrackPublished, () => {
      applySubscriptions(room, language, originalVolumeRef.current);
    });
    room.on(RoomEvent.DataReceived, onCaption);

    (async () => {
      const response = await fetch("/api/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          room: code,
          name,
          language,
          settings,
        }),
      });
      const payload = (await response.json()) as TokenResponse;
      if (cancelled) {
        return;
      }
      if (!response.ok) {
        setConfigured(payload.configured !== false);
        setError(payload.error || copy.errorGeneric);
        return;
      }
      setConfigured(true);
      await room.connect(payload.url, payload.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      refreshPeople();
      applySubscriptions(room, language, originalVolumeRef.current);
    })().catch((err: unknown) => {
      if (cancelled) {
        return;
      }
      const message = err instanceof Error ? err.message : copy.errorGeneric;
      if (message.toLowerCase().includes("microphone")) {
        setError(copy.errorMic);
      } else {
        setError(copy.errorGeneric);
      }
    });

    return () => {
      cancelled = true;
      room.disconnect();
      for (const element of elements.values()) {
        element.remove();
      }
      elements.clear();
      roomRef.current = null;
    };
  }, [applySubscriptions, code, copy.errorGeneric, copy.errorMic, language, name, settings]);

  useEffect(() => {
    originalVolumeRef.current = originalVolume;
    const room = roomRef.current;
    if (room) {
      applySubscriptions(room, language, originalVolume);
    }
  }, [applySubscriptions, language, originalVolume, people, interpreterIn]);

  async function toggleMic() {
    const room = roomRef.current;
    if (!room) {
      return;
    }
    const next = !micOn;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicOn(next);
  }

  async function copyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/room/${code}`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  const others = people.filter((person) => !person.self);
  const otherLang = languageByCode(others[0]?.language ?? "") ?? null;
  const live = connection === ConnectionState.Connected;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      {configured === false || error ? (
        <div className="rounded-xl border border-amber-700/20 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {error ?? copy.sampleBanner}
        </div>
      ) : null}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-primary">{copy.product}</p>
          <h1 className="mt-1 font-mono text-3xl font-semibold tracking-[0.18em] uppercase">
            {code}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{copy.headphones}</p>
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
          {others.length > 0
            ? others.map((person) => person.name).join(", ")
            : copy.waitingOther}
        </StatusPill>
        {ttftMs != null ? (
          <StatusPill ok={ttftMs <= 3000}>
            {copy.latency} {formatMs(ttftMs)}
          </StatusPill>
        ) : null}
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        <PersonCard
          title={copy.youSpeak}
          name={name}
          language={myLang.native}
          speaking={micOn && live}
        />
        <PersonCard
          title={copy.theyHear}
          name={others[0]?.name ?? "—"}
          language={otherLang ? theyHearLabel(otherLang, ui) : "—"}
          speaking={Boolean(others[0])}
        />
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-medium">{copy.captions}</h2>
        </div>
        <div className="flex max-h-[40vh] min-h-40 flex-col gap-3 overflow-y-auto">
          {captions.length === 0 && configured === false ? (
            <SampleCaptions ui={ui} />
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

function SampleCaptions({ ui }: { ui: UiLang }) {
  const rows =
    ui === "zh"
      ? [
          { who: "爸爸", original: "今天醫院怎麼走？", translated: "How do I get to the hospital today?" },
          { who: "Alex", original: "Take the elevator to the third floor.", translated: "坐電梯到三樓。" },
        ]
      : [
          { who: "Dad", original: "今天醫院怎麼走？", translated: "How do I get to the hospital today?" },
          { who: "Alex", original: "Take the elevator to the third floor.", translated: "坐電梯到三樓。" },
        ];
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row) => (
        <article key={row.who + row.original} className="rounded-lg bg-muted/50 px-3 py-2">
          <p className="text-xs text-muted-foreground">{row.who} · 1.8 s</p>
          <p className="mt-1 text-lg leading-7">{row.original}</p>
          <p className="mt-1 text-base leading-7 text-primary">{row.translated}</p>
        </article>
      ))}
    </div>
  );
}

function formatMs(value: number): string {
  if (value < 1000) {
    return `${value} ms`;
  }
  return `${(value / 1000).toFixed(1)} s`;
}

function attachTrack(
  track: RemoteTrack,
  sid: string,
  volume: number,
  store: Map<string, HTMLAudioElement>,
) {
  let element = store.get(sid);
  if (!element) {
    element = document.createElement("audio");
    element.autoplay = true;
    document.body.appendChild(element);
    store.set(sid, element);
    track.attach(element);
  }
  element.volume = volume;
}
