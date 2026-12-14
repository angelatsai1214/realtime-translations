"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { COPY, theyHearLabel, type UiLang } from "@/lib/copy";
import { languageByCode } from "@/lib/languages";
import { cn } from "@/lib/utils";

export type CallCaption = {
  id: string;
  speakerName: string;
  original: string;
  translated: string;
  ttftMs?: number;
};

export type CallPerson = {
  identity: string;
  name: string;
  language: string;
  self: boolean;
};

export function RoomShell({
  code,
  name,
  language,
  ui,
  live,
  interpreterIn,
  people,
  captions,
  ttftMs,
  micOn,
  originalVolume,
  copied,
  configured,
  error,
  sampleBanner,
  emptyCaptions,
  subtitle,
  onCopy,
  onLeave,
  onToggleMic,
  onVolume,
}: {
  code: string;
  name: string;
  language: string;
  ui: UiLang;
  live: boolean;
  interpreterIn: boolean;
  people: CallPerson[];
  captions: CallCaption[];
  ttftMs: number | null;
  micOn: boolean;
  originalVolume: number;
  copied: boolean;
  configured: boolean | null;
  error: string | null;
  sampleBanner: string;
  emptyCaptions?: ReactNode;
  subtitle?: string;
  onCopy: () => void;
  onLeave: () => void;
  onToggleMic: () => void;
  onVolume: (value: number) => void;
}) {
  const copy = COPY[ui];
  const myLang = languageByCode(language);
  const others = people.filter((person) => !person.self);
  const otherLang = languageByCode(others[0]?.language ?? "") ?? null;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      {configured === false || error ? (
        <div className="rounded-xl border border-amber-700/20 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {error ?? sampleBanner}
        </div>
      ) : null}

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-primary">{copy.product}</p>
          <h1 className="mt-1 font-mono text-3xl font-semibold tracking-[0.18em] uppercase">
            {code}
          </h1>
          {subtitle ? <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p> : null}
          <p className="mt-1 text-sm text-muted-foreground">{copy.headphones}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onCopy}>
            {copied ? copy.copied : copy.copyLink}
          </Button>
          <Button variant="ghost" onClick={onLeave}>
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
        <PersonCard
          title={copy.youSpeak}
          name={name}
          language={myLang?.native ?? language}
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
        <h2 className="mb-3 text-base font-medium">{copy.captions}</h2>
        <div className="flex max-h-[40vh] min-h-40 flex-col gap-3 overflow-y-auto">
          {captions.length === 0 && configured === false
            ? emptyCaptions ?? (
                <p className="text-sm leading-6 text-muted-foreground">{sampleBanner}</p>
              )
            : captions.length === 0
              ? (
                  <p className="text-sm leading-6 text-muted-foreground">{copy.emptyCaptions}</p>
                )
              : captions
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
                  ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
        <Button
          size="lg"
          variant={micOn ? "default" : "secondary"}
          className="h-12 min-w-40"
          onClick={onToggleMic}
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
              onVolume(typeof next === "number" ? next : 28);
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

function formatMs(value: number): string {
  if (value < 1000) {
    return `${value} ms`;
  }
  return `${(value / 1000).toFixed(1)} s`;
}
