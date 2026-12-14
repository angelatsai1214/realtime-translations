import { Suspense } from "react";
import { JoinHome } from "@/components/join-home";

export default function Home({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  return (
    <Suspense fallback={<JoinHome />}>
      <HomeFromInvite searchParams={searchParams} />
    </Suspense>
  );
}

async function HomeFromInvite({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const { room } = await searchParams;
  return <JoinHome defaultRoom={room} />;
}
