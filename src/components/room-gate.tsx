"use client";

import { useSearchParams } from "next/navigation";
import { JoinHome } from "@/components/join-home";
import { RoomCall } from "@/components/room-call";
import { isLanguageCode } from "@/lib/languages";

export function RoomGate({ code }: { code: string }) {
  const searchParams = useSearchParams();
  const name = searchParams.get("name")?.trim() ?? "";
  const language = searchParams.get("language") ?? "";

  if (!name || !isLanguageCode(language)) {
    return <JoinHome fixedRoom={code} />;
  }

  return <RoomCall code={code} name={name} language={language} />;
}
