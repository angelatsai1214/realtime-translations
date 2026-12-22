"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { PipecatClient } from "@pipecat-ai/client-js";
import { SmallWebRTCTransport } from "@pipecat-ai/small-webrtc-transport";
import { RoomShell, type CallCaption, type CallPerson } from "@/components/room-shell";
import { COPY, uiLangFromSpeech } from "@/lib/copy";
import { roomInviteUrl, type PipelineSettings } from "@/lib/pipeline";

type Caption = CallCaption & { final: boolean };
type Person = CallPerson;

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

  useEffect(() => {
    let cancelled = false;
    const client = new PipecatClient({
      connectionTimeoutMs: 120_000,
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
        const message = err instanceof Error ? err.message : String(err);
        const lower = message.toLowerCase();
        if (lower.includes("microphone")) {
          setError(copy.errorMic);
        } else if (lower.includes("429") || lower.includes("too many")) {
          setError(copy.errorTooMany);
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
  }, [code, copy.errorMic, copy.errorTooMany, copy.sampleBannerPipecat, language, name, settings]);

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
      live={live}
      interpreterIn={interpreterIn}
      people={people}
      captions={captions}
      ttftMs={ttftMs}
      micOn={micOn}
      originalVolume={originalVolume}
      copied={copied}
      configured={configured}
      error={error}
      sampleBanner={copy.sampleBannerPipecat}
      subtitle={`Pipecat · ${settings.stt} · ${settings.tts}`}
      onCopy={() => void copyLink()}
      onLeave={() => router.push("/")}
      onToggleMic={() => void toggleMic()}
      onVolume={setOriginalVolume}
    />
  );
}

function applyServerMessage(
  data: unknown,
  setCaptions: Dispatch<SetStateAction<Caption[]>>,
  setTtftMs: Dispatch<SetStateAction<number | null>>,
  setPeople: Dispatch<SetStateAction<Person[]>>,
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

