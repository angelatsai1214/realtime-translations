"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { JoinHome } from "@/components/join-home";
import { PipecatCall } from "@/components/pipecat-call";
import { RoomCall } from "@/components/room-call";
import { isLanguageCode } from "@/lib/languages";
import { parsePipeline } from "@/lib/pipeline";

export function RoomGate({ code }: { code: string }) {
  const searchParams = useSearchParams();
  const name = searchParams.get("name")?.trim() ?? "";
  const language = searchParams.get("language") ?? "";
  const transport = searchParams.get("transport");
  const stt = searchParams.get("stt");
  const tts = searchParams.get("tts");
  const translate = searchParams.get("translate");
  const settings = useMemo(
    () => parsePipeline({ transport, stt, tts, translate }),
    [stt, translate, transport, tts],
  );

  if (!name || !isLanguageCode(language)) {
    return <JoinHome fixedRoom={code} initialPipeline={settings} />;
  }

  if (settings.transport === "pipecat") {
    return <PipecatCall code={code} name={name} language={language} settings={settings} />;
  }

  return <RoomCall code={code} name={name} language={language} settings={settings} />;
}
