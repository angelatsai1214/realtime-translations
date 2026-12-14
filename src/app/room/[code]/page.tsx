import { Suspense } from "react";
import { RoomGate } from "@/components/room-gate";

export default function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense fallback={<RoomFallback />}>
      <RoomFromParams params={params} />
    </Suspense>
  );
}

async function RoomFromParams({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <Suspense fallback={<RoomFallback />}>
      <RoomGate code={code.toLowerCase()} />
    </Suspense>
  );
}

function RoomFallback() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
      <p className="text-muted-foreground">Connecting…</p>
    </main>
  );
}
