"use client";

import type { PipelineSettings, SttId, TtsId, TranslateId } from "@/lib/pipeline";
import { PIPELINE_OPTIONS } from "@/lib/pipeline";
import type { UiLang } from "@/lib/copy";
import { cn } from "@/lib/utils";

export function PipelineSettingsForm({
  value,
  onChange,
  locked,
  ui,
}: {
  value: PipelineSettings;
  onChange: (next: PipelineSettings) => void;
  locked?: boolean;
  ui: UiLang;
}) {
  const zh = ui === "zh";
  return (
    <section className="space-y-5 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="text-base font-medium">{zh ? "翻譯管線" : "Pipeline"}</h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {locked
            ? zh
              ? "這個房間已經選好管線，加入後會用同一組設定。"
              : "This room already picked a pipeline. Joiners use the same settings."
            : zh
              ? "選 LiveKit 或 Pipecat，以及語音辨識、朗讀、翻譯模型。發起通話的人決定這個房間的設定。"
              : "Choose LiveKit or Pipecat, then STT, TTS, and translation. The person who starts the call locks this for the room."}
        </p>
      </div>

      <Field label={zh ? "傳輸" : "Transport"}>
        <div className="grid gap-2 sm:grid-cols-2">
          {PIPELINE_OPTIONS.transports.map((item) => (
            <Choice
              key={item.id}
              active={value.transport === item.id}
              disabled={locked}
              title={zh ? item.labelZh : item.label}
              hint={zh ? item.hintZh : item.hint}
              onClick={() => onChange({ ...value, transport: item.id })}
            />
          ))}
        </div>
      </Field>

      <Field label={zh ? "語音轉文字" : "Speech to text"}>
        <div className="grid gap-2">
          {PIPELINE_OPTIONS.stt.map((item) => (
            <Choice
              key={item.id}
              active={value.stt === item.id}
              disabled={locked}
              title={item.label}
              hint={zh ? item.hintZh : item.hint}
              onClick={() => onChange({ ...value, stt: item.id as SttId })}
            />
          ))}
        </div>
      </Field>

      <Field label={zh ? "文字轉語音" : "Voice"}>
        <div className="grid gap-2">
          {PIPELINE_OPTIONS.tts.map((item) => (
            <Choice
              key={item.id}
              active={value.tts === item.id}
              disabled={locked}
              title={item.label}
              hint={zh ? item.hintZh : item.hint}
              onClick={() => onChange({ ...value, tts: item.id as TtsId })}
            />
          ))}
        </div>
      </Field>

      <Field label={zh ? "翻譯" : "Translation"}>
        <div className="grid gap-2">
          {PIPELINE_OPTIONS.translate.map((item) => (
            <Choice
              key={item.id}
              active={value.translate === item.id}
              disabled={locked}
              title={item.label}
              hint={zh ? item.hintZh : item.hint}
              onClick={() => onChange({ ...value, translate: item.id as TranslateId })}
            />
          ))}
        </div>
      </Field>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{label}</p>
      {children}
    </div>
  );
}

function Choice({
  active,
  disabled,
  title,
  hint,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-xl border px-3 py-3 text-left transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background hover:bg-muted",
        disabled && "cursor-not-allowed opacity-80",
      )}
    >
      <span className="block text-sm font-medium">{title}</span>
      <span className={cn("mt-1 block text-xs leading-5", active ? "opacity-80" : "text-muted-foreground")}>
        {hint}
      </span>
    </button>
  );
}
