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
import { RoomShell } from "@/components/room-shell";
import { COPY, uiLangFromSpeech, type UiLang } from "@/lib/copy";
import {
  AGENT_IDENTITY,
  CAPTION_TOPIC,
  LANGUAGE_ATTRIBUTE,
  LATENCY_TOPIC,
  parseTranslatedTrackName,
} from "@/lib/languages";
import { DEFAULT_PIPELINE, roomInviteUrl, type PipelineSettings } from "@/lib/pipeline";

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
    await navigator.clipboard.writeText(roomInviteUrl(window.location.origin, code, settings));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <RoomShell
      code={code}
      name={name}
      language={language}
      ui={ui}
      live={connection === ConnectionState.Connected}
      interpreterIn={interpreterIn}
      people={people}
      captions={captions}
      ttftMs={ttftMs}
      micOn={micOn}
      originalVolume={originalVolume}
      copied={copied}
      configured={configured}
      error={error}
      sampleBanner={copy.sampleBanner}
      subtitle={`${settings.stt} · ${settings.tts}`}
      emptyCaptions={<SampleCaptions ui={ui} />}
      onCopy={() => void copyLink()}
      onLeave={() => router.push("/")}
      onToggleMic={() => void toggleMic()}
      onVolume={setOriginalVolume}
    />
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
