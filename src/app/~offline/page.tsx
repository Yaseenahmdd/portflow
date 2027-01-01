import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Offline",
};

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="font-display text-2xl font-semibold tracking-tight text-text-primary">You&rsquo;re offline</h1>
      <p className="max-w-xs text-sm text-text-secondary">
        Portflow will show your portfolio again as soon as you&rsquo;re back online.
      </p>
      <Link
        href="/dashboard"
        className="mt-2 rounded-full bg-text-primary px-5 py-2.5 text-sm font-medium text-bg-primary"
      >
        Try again
      </Link>
    </main>
  );
}
