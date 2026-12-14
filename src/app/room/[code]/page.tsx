import { Suspense } from "react";
import { redirect } from "next/navigation";
import { RoomCall } from "@/components/room-call";
import { isLanguageCode } from "@/lib/languages";

export default function RoomPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ name?: string; language?: string }>;
}) {
  return (
    <Suspense fallback={<RoomFallback />}>
      <RoomLoaded params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RoomLoaded({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ name?: string; language?: string }>;
}) {
  const { code } = await params;
  const query = await searchParams;
  const name = query.name?.trim();
  const language = query.language ?? "";
  if (!name || !isLanguageCode(language)) {
    redirect(`/?room=${code}`);
  }
  return <RoomCall code={code.toLowerCase()} name={name} language={language} />;
}

function RoomFallback() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <p className="text-muted-foreground">Connecting…</p>
    </main>
  );
}
