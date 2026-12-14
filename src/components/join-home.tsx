"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PipelineSettingsForm } from "@/components/pipeline-settings";
import { COPY, uiLangFromSpeech } from "@/lib/copy";
import { LANGUAGES, type Language } from "@/lib/languages";
import {
  PIPELINE_STORAGE_KEY,
  parsePipeline,
  pipelineQuery,
  storePipeline,
  type PipelineSettings,
} from "@/lib/pipeline";
import { createRoomCode, normalizeRoomCode } from "@/lib/room-code";
import { cn } from "@/lib/utils";

type ConfigResponse = {
  livekit: { configured: boolean; host: string | null };
  pipecat: { configured: boolean };
  configured?: boolean;
};

export function JoinHome({
  defaultRoom,
  fixedRoom,
  initialPipeline,
}: {
  defaultRoom?: string;
  fixedRoom?: string;
  initialPipeline?: PipelineSettings;
}) {
  const router = useRouter();
  const [language, setLanguage] = useState("zh");
  const [name, setName] = useState("");
  const [joinCode, setJoinCode] = useState(fixedRoom ?? defaultRoom ?? "");
  const storedPipeline = useSyncExternalStore(
    subscribePipeline,
    readPipelineSnapshot,
    () => "",
  );
  const [roomPipeline, setRoomPipeline] = useState<PipelineSettings | null>(null);
  const pipeline = roomPipeline ?? initialPipeline ?? parseStoredPipeline(storedPipeline);
  const [pipelineLocked, setPipelineLocked] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const ui = uiLangFromSpeech(language);
  const copy = COPY[ui];

  useEffect(() => {
    let cancelled = false;
    fetch("/api/config")
      .then((response) => response.json())
      .then((data: ConfigResponse) => {
        if (cancelled) {
          return;
        }
        const livekit = data.livekit?.configured ?? Boolean(data.configured);
        const pipecat = Boolean(data.pipecat?.configured);
        setConfigured(livekit || pipecat);
      })
      .catch(() => {
        if (!cancelled) {
          setConfigured(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!fixedRoom) {
      return;
    }
    let cancelled = false;
    fetch(`/api/rooms/${fixedRoom}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { settings?: unknown } | null) => {
        if (cancelled || !data?.settings) {
          return;
        }
        setRoomPipeline(parsePipeline(data.settings));
        setPipelineLocked(true);
      })
      .catch(() => {
        /* new room; caller still chooses */
      });
    return () => {
      cancelled = true;
    };
  }, [fixedRoom]);

  function pickLanguage(next: Language) {
    setLanguage(next.code);
  }

  function updatePipeline(next: PipelineSettings) {
    storePipeline(next);
    window.dispatchEvent(new Event("beside-pipeline"));
  }

  function persistAndGo(room: string) {
    const displayName = name.trim() || (ui === "zh" ? "爸爸" : "Guest");
    storePipeline(pipeline);
    const query = new URLSearchParams({
      name: displayName,
      language,
    });
    const pipelineParams = new URLSearchParams(pipelineQuery(pipeline));
    pipelineParams.forEach((value, key) => query.set(key, value));
    router.push(`/room/${room}?${query.toString()}`);
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-4 py-10 sm:px-6 sm:py-16">
      <header className="space-y-4">
        <p className="text-sm font-medium tracking-wide text-primary">{copy.product}</p>
        <h1 className="max-w-xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {copy.tagline}
        </h1>
        <p className="max-w-xl text-lg text-muted-foreground text-pretty">{copy.taglineOther}</p>
      </header>

      {configured === false ? (
        <div className="rounded-xl border border-amber-700/20 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <p className="font-medium">{copy.setupTitle}</p>
          <p className="mt-1 leading-6">{copy.setupBody}</p>
        </div>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-base font-medium">{copy.speakPrompt}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {LANGUAGES.map((item) => {
            const active = item.code === language;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => pickLanguage(item)}
                className={cn(
                  "rounded-xl border px-3 py-4 text-left transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:bg-muted",
                )}
              >
                <span className="block text-lg font-medium">{item.native}</span>
                <span className={cn("block text-sm", active ? "opacity-80" : "text-muted-foreground")}>
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <label className="block space-y-2">
          <span className="text-sm font-medium">{copy.yourName}</span>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={copy.namePlaceholder}
            className="h-12 text-base"
            autoComplete="name"
          />
        </label>
        <p className="text-sm leading-6 text-muted-foreground">{copy.needMic}</p>
      </section>

      <PipelineSettingsForm
        value={pipeline}
        onChange={updatePipeline}
        locked={pipelineLocked}
        ui={ui}
      />

      {fixedRoom ? null : (
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            size="lg"
            className="h-12 flex-1 text-base"
            onClick={() => persistAndGo(createRoomCode())}
          >
            {copy.startRoom}
          </Button>
        </div>
      )}

      <form
        className="space-y-3 rounded-xl border border-border bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const room = normalizeRoomCode(fixedRoom ?? joinCode);
          if (room) {
            persistAndGo(room);
          }
        }}
      >
        <label className="block space-y-2">
          <span className="text-sm font-medium">{copy.joinRoom}</span>
          {fixedRoom ? (
            <p className="font-mono text-2xl font-semibold tracking-[0.18em] uppercase">
              {fixedRoom}
            </p>
          ) : (
            <Input
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value)}
              placeholder={copy.roomCodePlaceholder}
              className="h-12 text-base uppercase tracking-[0.2em]"
              autoCapitalize="characters"
            />
          )}
        </label>
        <Button
          type="submit"
          variant={fixedRoom ? "default" : "outline"}
          size="lg"
          className="h-12 w-full text-base"
        >
          {fixedRoom ? copy.startRoom : copy.joinRoom}
        </Button>
      </form>

      <section className="space-y-3 border-t border-border pt-8">
        <h2 className="text-base font-medium">{copy.howTitle}</h2>
        <p className="max-w-2xl text-sm leading-7 text-muted-foreground">{copy.howBody}</p>
        <ol className="grid gap-3 sm:grid-cols-3">
          <Step n="1" title="STT" body={ui === "zh" ? "把你的話聽寫成短句" : "Transcribe clauses as you talk"} />
          <Step n="2" title="Translate" body={ui === "zh" ? "立刻翻成對方的語言" : "Translate each clause immediately"} />
          <Step n="3" title="TTS" body={ui === "zh" ? "用對方的語言讀出來，和你還在說的話疊在一起" : "Speak it over the rest of your sentence"} />
        </ol>
      </section>
    </main>
  );
}

function subscribePipeline(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("beside-pipeline", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("beside-pipeline", onStoreChange);
  };
}

function readPipelineSnapshot() {
  return localStorage.getItem(PIPELINE_STORAGE_KEY) ?? "";
}

function parseStoredPipeline(raw: string): PipelineSettings {
  try {
    return parsePipeline(raw ? JSON.parse(raw) : {});
  } catch {
    return parsePipeline({});
  }
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-4 py-3">
      <p className="text-xs font-medium tracking-wide text-muted-foreground">
        {n} · {title}
      </p>
      <p className="mt-1 text-sm leading-6">{body}</p>
    </div>
  );
}
