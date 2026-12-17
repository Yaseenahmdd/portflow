import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ConsentCard from "./ConsentCard";

export const metadata: Metadata = { title: "Connect to Portflow" };

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string | string[] }>;
}) {
  const { authorization_id: rawAuthorizationId } = await searchParams;
  const authorizationId = typeof rawAuthorizationId === "string" ? rawAuthorizationId : null;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // Come back here after sign-in, or the assistant's request is lost.
    const query = authorizationId ? `?${new URLSearchParams({ authorization_id: authorizationId })}` : "";
    redirect(`/login?${new URLSearchParams({ next: `/oauth/consent${query}` })}`);
  }

  return (
    <main className="min-h-screen bg-transparent px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center">
        <ConsentCard authorizationId={authorizationId} />
      </div>
    </main>
  );
}
