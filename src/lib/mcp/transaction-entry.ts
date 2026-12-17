import { PLATFORM_OPTIONS, type Currency, type Holding } from "@/lib/constants";
import { isHolding } from "@/lib/holding-validation";
import { normalizeHolding } from "@/lib/holdings-normalize";
import { reconcileHoldingsFromLedger } from "@/lib/ledger-holdings";
import {
  transactionsFromHoldingPurchases,
  validateTransaction,
  type PortfolioTransaction,
  type TransactionType,
} from "@/lib/transactions";

/** An error whose message is safe and useful to show the assistant. */
export class ToolInputError extends Error {}

export interface NewHoldingInput {
  name: string;
  ticker?: string;
  assetClass: Holding["assetClass"];
  geography: Holding["geography"];
  sector?: string;
  risk?: Holding["risk"];
  schemeCode?: string;
}

export interface EntryInput {
  type: TransactionType;
  date: string;
  currency?: Currency;
  asset?: string;
  newHolding?: NewHoldingInput;
  platform?: string;
  newAccount?: boolean;
  quantity?: number;
  price?: number;
  fees?: number;
  amount?: number;
  splitRatio?: number;
  targetCurrency?: Currency;
  targetAmount?: number;
  allowDuplicate?: boolean;
}

interface Ledger {
  holdings: Holding[];
  transactions: PortfolioTransaction[];
  inrToAedRate: number;
}

export interface PlannedEntry {
  entry: PortfolioTransaction;
  /** Saved first, and empty: its shares come from the entry. */
  newHolding?: Holding;
  /** Purchases already on the holding that its ledger was missing. */
  openingPurchases: PortfolioTransaction[];
}

const EPSILON = 1e-6;
const same = (first: string, second: string) => first.trim().toLowerCase() === second.trim().toLowerCase();
const isShareActivity = (type: string) => type === "buy" || type === "sell" || type === "split";

function findAccount(input: EntryInput, ledger: Ledger) {
  const used = [...ledger.holdings, ...ledger.transactions].map((item) => item.platform.trim()).filter(Boolean);
  const accounts = [...new Set([...used, ...PLATFORM_OPTIONS.filter((name) => name !== "Custom")])];
  const name = input.platform?.trim();
  if (!name) throw new ToolInputError(`Say which account this is in. Known accounts: ${accounts.join(", ")}.`);
  const known = accounts.find((account) => same(account, name));
  if (!known && !input.newAccount) {
    throw new ToolInputError(
      `"${name}" is not a known account (${accounts.join(", ")}). Ask the user, and set new_account only if it is a new one.`
    );
  }
  return known ?? name;
}

function findHolding(holdings: Holding[], asset: string | undefined, platform: string | undefined) {
  if (!asset?.trim()) throw new ToolInputError("Say which holding this is for, by name or ticker.");
  const onPlatform = holdings.filter((holding) => !platform || same(holding.platform, platform));
  const exact = onPlatform.filter((holding) => same(holding.ticker, asset) || same(holding.assetName, asset));
  const matches = exact.length
    ? exact
    : onPlatform.filter((holding) =>
        `${holding.assetName} ${holding.ticker}`.toLowerCase().includes(asset.trim().toLowerCase())
      );
  if (!matches.length) {
    throw new ToolInputError(
      `No holding matches "${asset}"${platform ? ` on ${platform}` : ""}. If the user bought something new, send new_holding.`
    );
  }
  if (matches.length > 1) {
    const options = matches.map((holding) => `${holding.assetName} (${holding.ticker || "no ticker"}, ${holding.platform})`);
    throw new ToolInputError(`More than one holding matches: ${options.join("; ")}. Ask the user which one.`);
  }
  return matches[0];
}

function createHolding(input: EntryInput, details: NewHoldingInput, ledger: Ledger, id: string): Holding {
  if (input.type !== "buy") throw new ToolInputError("A new holding must start with a buy.");
  if (!input.currency) throw new ToolInputError("Say which currency the price is in.");
  const platform = findAccount(input, ledger);
  const usesTicker = details.assetClass !== "Mutual Funds";
  const holding = normalizeHolding({
    id,
    platform,
    assetName: details.name.trim(),
    ticker: usesTicker ? (details.ticker ?? "").trim().toUpperCase() : "",
    assetClass: details.assetClass,
    sector: details.sector?.trim() ?? "",
    geography: details.geography,
    risk: details.risk ?? "Medium",
    quantity: 0,
    avgBuyPrice: 0,
    // Shown until the first price refresh.
    currentPrice: input.price ?? 0,
    currency: input.currency,
    notes: "",
    priceSource: "manual",
    schemeCode: usesTicker ? undefined : details.schemeCode?.trim() || undefined,
  });
  if (!isHolding(holding)) throw new ToolInputError("The new holding needs a name, type and region.");

  const existing = ledger.holdings.find(
    (item) =>
      same(item.platform, platform) &&
      (same(item.assetName, holding.assetName) || (holding.ticker !== "" && same(item.ticker, holding.ticker)))
  );
  if (existing) {
    throw new ToolInputError(
      `${existing.assetName} is already in ${platform}. Use asset: "${existing.ticker || existing.assetName}" instead of new_holding.`
    );
  }
  return holding;
}

/**
 * Portflow works out shares from recorded trades alone, so a first recorded
 * trade would replace the holding's whole quantity. Record what is already there.
 */
function getOpeningPurchases(holding: Holding, transactions: PortfolioTransaction[]) {
  const hasHistory = transactions.some((item) => item.holdingId === holding.id && isShareActivity(item.type));
  if (hasHistory || holding.quantity <= 0) return [];

  const purchases = transactionsFromHoldingPurchases([holding]);
  const quantity = purchases.reduce((sum, item) => sum + (item.quantity ?? 0), 0);
  const cost = purchases.reduce((sum, item) => sum + (item.quantity ?? 0) * (item.price ?? 0), 0);
  // Anything above the purchase prices is fees, which keeps the average price unchanged.
  const fees = holding.avgBuyPrice * holding.quantity - cost;
  if (Math.abs(quantity - holding.quantity) > EPSILON || fees < -0.01) {
    throw new ToolInputError(
      `${holding.assetName} has shares whose purchases aren't fully recorded, so adding to it would change them. The user must record its earlier purchases in Portflow first.`
    );
  }
  if (fees > EPSILON) purchases[purchases.length - 1].fees = Number(fees.toFixed(6));
  return purchases;
}

/** Portflow stops updating every holding while any ledger issue exists, so a change must not create one. */
function assertLedgerStillWorks(ledger: Ledger, holdings: Holding[], next: PortfolioTransaction[]) {
  const issues = (transactions: PortfolioTransaction[]) =>
    reconcileHoldingsFromLedger(holdings, transactions, ledger.inrToAedRate).issues;
  const known = new Set(issues(ledger.transactions).map((issue) => issue.message));
  const added = issues(next).find((issue) => !known.has(issue.message));
  if (added) throw new ToolInputError(added.message);
}

/** Checks an entry against the portfolio and returns everything that has to be saved for it. */
export function planEntry(input: EntryInput, ledger: Ledger, today: string, createId: () => string): PlannedEntry {
  if (input.date > today) throw new ToolInputError("The date is in the future.");
  const { type } = input;
  // createdAt puts it after anything else recorded for the same day.
  const base = { id: createId(), type, date: input.date, notes: "", createdAt: new Date().toISOString() };
  let entry: PortfolioTransaction;
  let newHolding: Holding | undefined;
  let openingPurchases: PortfolioTransaction[] = [];

  if (isShareActivity(type) || type === "dividend") {
    if (input.newHolding) newHolding = createHolding(input, input.newHolding, ledger, createId());
    const holding = newHolding ?? findHolding(ledger.holdings, input.asset, input.platform);
    const currency = type === "split" ? holding.currency : input.currency ?? holding.currency;
    if (isShareActivity(type)) {
      if (currency !== holding.currency) {
        throw new ToolInputError(`${holding.assetName} is held in ${holding.currency}, so give the price in ${holding.currency}.`);
      }
      openingPurchases = getOpeningPurchases(holding, ledger.transactions);
    }
    entry = {
      ...base,
      holdingId: holding.id,
      platform: holding.platform,
      assetName: holding.assetName,
      ticker: holding.ticker,
      currency,
      ...(type === "split"
        ? { splitRatio: input.splitRatio }
        : type === "dividend"
          ? { amount: input.amount }
          : { quantity: input.quantity, price: input.price, fees: input.fees }),
    };
  } else {
    if (!input.currency) throw new ToolInputError("Say which currency the amount is in.");
    entry = {
      ...base,
      platform: findAccount(input, ledger),
      assetName: "",
      ticker: "",
      currency: input.currency,
      amount: input.amount,
      ...(type === "fx" ? { targetCurrency: input.targetCurrency, targetAmount: input.targetAmount } : {}),
    };
  }

  if (entry.currency === "INR") entry.fxRateToAed = ledger.inrToAedRate;
  const problem = validateTransaction(entry);
  if (problem) throw new ToolInputError(problem);

  const compared = [
    "type", "date", "holdingId", "platform", "currency", "quantity", "price", "amount", "splitRatio", "targetCurrency", "targetAmount",
  ] as const;
  const duplicate = ledger.transactions.some((item) => compared.every((key) => item[key] === entry[key]));
  if (duplicate && !input.allowDuplicate) {
    throw new ToolInputError("An identical transaction is already recorded. Only add it again if the user says it is a second one.");
  }

  assertLedgerStillWorks(ledger, newHolding ? [...ledger.holdings, newHolding] : ledger.holdings, [
    ...ledger.transactions,
    ...openingPurchases,
    entry,
  ]);
  return { entry, newHolding, openingPurchases };
}

/** Returns the assistant-added transaction to remove, if removing it is safe. */
export function findRemovableEntry(id: string, ledger: Ledger) {
  const entry = ledger.transactions.find((item) => item.id === id);
  if (!entry) throw new ToolInputError("No transaction has that id.");
  if (!entry.addedBy) throw new ToolInputError("The user entered this one, so only they can delete it, in Portflow.");
  if (entry.id.startsWith("holding-import-")) {
    throw new ToolInputError("This records shares the user already had, so only they can delete it, in Portflow.");
  }

  const remaining = ledger.transactions.filter((item) => item.id !== id);
  const holding = ledger.holdings.find((item) => item.id === entry.holdingId);
  const stillTracked = remaining.some((item) => item.holdingId === entry.holdingId && isShareActivity(item.type));
  if (holding && holding.quantity > 0 && isShareActivity(entry.type) && !stillTracked) {
    throw new ToolInputError("This is the holding's only recorded trade. The user should delete it in Portflow so its shares update.");
  }
  assertLedgerStillWorks(ledger, ledger.holdings, remaining);
  return entry;
}
