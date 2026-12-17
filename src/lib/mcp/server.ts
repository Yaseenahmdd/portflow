import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { fetchSp500History } from "@/lib/api/historical-prices";
import { getCashBalances } from "@/lib/cash-balances";
import { getEarningsCoverage } from "@/lib/earnings";
import { readStoredEarnings } from "@/lib/earnings-store";
import { addDays, isDateKey, parseReviewPeriod } from "@/lib/mcp/periods";
import { readHoldings, readInrToAedRate, readSnapshots, readTransactions } from "@/lib/mcp/portfolio-data";
import { buildPortfolioOverview } from "@/lib/mcp/portfolio-overview";
import { buildPeriodReview, describeTransaction, getPeriodSnapshots, round } from "@/lib/mcp/portfolio-review";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import { TRANSACTION_TYPES } from "@/lib/transactions";
import { computeHolding } from "@/lib/utils";

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const MAX_TRANSACTIONS = 200;
const REPORTS_PER_COMPANY = 4;

const INSTRUCTIONS = `Portflow holds the user's own investment portfolio. All tools are read-only.
For a monthly or quarterly review, call get_period_review for the period and for the one before it, then get_portfolio for current positions.
Use the figures as returned instead of recalculating them, and pass on any notes that affect the answer.
Explain and describe; do not present results as personal financial advice.`;

/** An error whose message is safe and useful to show the assistant. */
class ToolInputError extends Error {}

const dateInput = z.string().refine(isDateKey, "Use a real date as YYYY-MM-DD.");

/** Reads go through the user's own token, so row-level security applies to every query. */
export function createPortflowMcpServer(client: SupabaseClient, userId: string) {
  const server = new McpServer({ name: "portflow", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  const respond = async (tool: string, load: () => Promise<unknown>) => {
    try {
      return { content: [{ type: "text" as const, text: JSON.stringify(await load()) }] };
    } catch (error) {
      const expected = error instanceof ToolInputError;
      if (!expected) console.error(`[mcp] ${tool} failed:`, error);
      const text = expected ? error.message : "Portflow could not load this data. Try again shortly.";
      return { isError: true, content: [{ type: "text" as const, text }] };
    }
  };

  server.registerTool(
    "get_portfolio",
    {
      title: "Portfolio now",
      description: "Use this when the user asks what they own now: holdings, value, profit or loss, allocation and cash.",
      annotations: READ_ONLY,
    },
    () =>
      respond("get_portfolio", async () => {
        const [holdings, transactions, rate] = await Promise.all([
          readHoldings(client, userId),
          readTransactions(client, userId),
          readInrToAedRate(client),
        ]);
        return buildPortfolioOverview(
          holdings.map((holding) => computeHolding(holding, rate)),
          getCashBalances(transactions, holdings, rate)
        );
      })
  );

  server.registerTool(
    "get_period_review",
    {
      title: "Period review",
      description:
        "Use this for a monthly, quarterly, yearly or custom review: opening and closing value, money added, return, biggest drop, S&P 500 comparison, trades and dividends.",
      inputSchema: {
        period: z
          .string()
          .max(40)
          .describe("A month (2026-11), quarter (2026-Q4), year (2026) or range (2026-11-03..2026-11-20)."),
      },
      annotations: READ_ONLY,
    },
    ({ period: input }) =>
      respond("get_period_review", async () => {
        const period = parseReviewPeriod(input);
        if (!period) {
          throw new ToolInputError("Use a period such as 2026-11, 2026-Q4, 2026 or 2026-11-03..2026-11-20.");
        }
        const today = getDubaiDateKey(new Date());
        if (period.startDate > today) throw new ToolInputError(`${period.label} has not started yet.`);

        const [snapshots, transactions, inrToAedRate] = await Promise.all([
          readSnapshots(client, userId),
          readTransactions(client, userId),
          readInrToAedRate(client),
        ]);
        const { snapshots: covered } = getPeriodSnapshots(snapshots, period);
        if (covered.length < 2) {
          throw new ToolInputError(
            snapshots.length
              ? `There is not enough saved history for ${period.label}. Saved values run from ${snapshots[0].snapshotDate} to ${snapshots[snapshots.length - 1].snapshotDate}.`
              : "Portflow has no saved portfolio history yet."
          );
        }

        const benchmarkPoints = await fetchSp500History(
          addDays(covered[0].snapshotDate, -7),
          covered[covered.length - 1].snapshotDate
        ).catch((error: unknown) => {
          console.error("[mcp] S&P 500 history unavailable:", error);
          return null;
        });
        return buildPeriodReview({ period, snapshots, transactions, benchmarkPoints, inrToAedRate, today });
      })
  );

  server.registerTool(
    "list_transactions",
    {
      title: "Transactions",
      description:
        "Use this to look up recorded buys, sells, dividends, deposits, withdrawals, fees, splits and currency exchanges. Newest first.",
      inputSchema: {
        start_date: dateInput.optional().describe("First date to include, YYYY-MM-DD."),
        end_date: dateInput.optional().describe("Last date to include, YYYY-MM-DD."),
        type: z.enum(TRANSACTION_TYPES).optional(),
        asset: z.string().max(100).optional().describe("Part of an asset name or ticker."),
      },
      annotations: READ_ONLY,
    },
    ({ start_date: start, end_date: end, type, asset }) =>
      respond("list_transactions", async () => {
        if (start && end && start > end) throw new ToolInputError("start_date must not be after end_date.");
        const search = asset?.trim().toLowerCase();
        const matches = (await readTransactions(client, userId))
          .filter(
            (item) =>
              (!start || item.date >= start) &&
              (!end || item.date <= end) &&
              (!type || item.type === type) &&
              (!search || `${item.assetName} ${item.ticker}`.toLowerCase().includes(search))
          )
          .reverse();
        return {
          matching: matches.length,
          returned: Math.min(matches.length, MAX_TRANSACTIONS),
          transactions: matches.slice(0, MAX_TRANSACTIONS).map(describeTransaction),
          ...(matches.length > MAX_TRANSACTIONS
            ? { note: "The list is cut short. Narrow the dates to see the rest." }
            : {}),
        };
      })
  );

  server.registerTool(
    "get_earnings",
    {
      title: "Earnings",
      description:
        "Use this for upcoming earnings dates and the latest reported results of the companies the user holds.",
      annotations: READ_ONLY,
    },
    () =>
      respond("get_earnings", async () => {
        const [holdings, rate] = await Promise.all([readHoldings(client, userId), readInrToAedRate(client)]);
        const computed = holdings.map((holding) => computeHolding(holding, rate));
        const coverage = getEarningsCoverage(
          computed,
          computed.reduce((sum, holding) => sum + holding.currentValueAed, 0)
        );
        // Saved rows only: a live refresh would write to the shared tables.
        const stored = await readStoredEarnings(
          client,
          coverage.positions.map((position) => position.symbol)
        );

        return {
          companies: coverage.positions.map((position) => {
            const entry = stored.get(position.symbol);
            return {
              symbol: position.symbol,
              name: position.holdings[0].assetName,
              portfolioPercent: round(position.weightPercent),
              upcoming: entry?.summary.upcoming ?? null,
              recentReports: (entry?.summary.history ?? []).slice(0, REPORTS_PER_COMPANY).map((report) => ({
                fiscalQuarter: report.fiscalQuarter,
                reportedDate: report.reportedDate,
                eps: report.eps,
                expectedEps: report.consensusEps,
                epsSurprisePercent: report.surprisePercent,
                revenueSurprisePercent: report.revenueSurprisePercent ?? null,
                guidance: report.guidance?.direction ?? null,
                priceReactionPercent: report.priceReaction?.changePercent ?? null,
              })),
              updatedAt: entry?.fetchedAt ?? null,
            };
          }),
          notCovered: coverage.uncovered.map((holding) => holding.assetName),
        };
      })
  );

  return server;
}
