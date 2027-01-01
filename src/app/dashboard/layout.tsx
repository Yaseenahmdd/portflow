import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "next/navigation";
import DashboardShell from "@/components/DashboardShell";
import { DisplayCurrencyProvider } from "@/components/dashboard/DisplayCurrencyProvider";
import { DashboardStateProvider } from "@/components/dashboard/DashboardStateProvider";
import { z } from "zod";
import type { FundingHistory } from "@/lib/monthly-investments";
import { accountPerformanceStart, PERFORMANCE_KEY } from "@/lib/performance-history";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";

// Keep private funding estimates server-side until the account has been verified.
// Not awaited by the layout: the promise streams to the one card that needs it.
async function fundingHistoryFor(userId: string): Promise<FundingHistory | undefined> {
  if (userId === "demo-user") return;
  try {
    let raw = process.env.PORTFLOW_FUNDING_HISTORY;
    if (!raw && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      // The path comes exclusively from auth.getUser(), never from a request parameter.
      const { data } = await createAdminClient().storage
        .from("portflow-funding-history")
        .download(userId + "/history.json");
      if (!data || data.size > 16384) return;
      raw = await data.text();
    }
    if (!raw) return;
    const result = z.object({
      userId: z.literal(userId),
      platform: z.string().min(1),
      months: z.record(z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/), z.number().positive()),
      exclude: z.array(z.string()),
    }).safeParse(JSON.parse(raw));
    if (result.success) {
      const { platform, months, exclude } = result.data;
      return { platform, months, exclude };
    }
  } catch {
    console.warn("Unable to load private funding history");
  }
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <DisplayCurrencyProvider>
      <DashboardStateProvider
        key={user.id}
        initialUserId={user.id}
        fundingHistory={fundingHistoryFor(user.id)}
        initialPerformanceStart={accountPerformanceStart(
          user.id, user.user_metadata?.[PERFORMANCE_KEY], getDubaiDateKey(new Date()),
          process.env.PORTFLOW_PERFORMANCE_DEFAULT
        )}
      >
        <DashboardShell user={user}>{children}</DashboardShell>
      </DashboardStateProvider>
    </DisplayCurrencyProvider>
  );
}
