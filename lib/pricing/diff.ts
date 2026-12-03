/**
 * Product change tracking: given a plan's previous captured state and its
 * newest one, decide which product change events happened (spec: added,
 * removed, price up/down, with honest gaps - a price moving to or from
 * "unavailable" is never reported as up or down).
 */

export interface PlanState {
  priceMonthly: number | null;
  priceAnnual: number | null;
  currency: string | null;
  interval: string | null;
  hasFreeTrial: boolean | null;
  isFreePlan: boolean;
  features: string[];
}

export type ProductChangeType =
  | "added"
  | "removed"
  | "price_up"
  | "price_down"
  | "features_changed"
  | "trial_changed";

export interface ProductChangeEvent {
  changeType: ProductChangeType;
  summary: string;
  previousValue?: unknown;
  newValue?: unknown;
}

function fmtPrice(amount: number | null, currency: string | null, interval: string | null): string {
  if (amount === null) return "unavailable";
  const cur = currency ? `${currency} ` : "";
  const per = interval === "month" ? "/mo" : interval === "year" ? "/yr" : interval === "one_time" ? " one-time" : "";
  return `${cur}${amount}${per}`;
}

export function addedEvent(name: string, state: PlanState): ProductChangeEvent {
  const price = state.isFreePlan
    ? "Free"
    : state.priceMonthly !== null
      ? fmtPrice(state.priceMonthly, state.currency, state.interval === "one_time" ? "one_time" : "month")
      : state.priceAnnual !== null
        ? fmtPrice(state.priceAnnual, state.currency, "year")
        : "pricing unavailable";
  return {
    changeType: "added",
    summary: `${name} first seen at ${price}`,
    newValue: state,
  };
}

export function removedEvent(name: string, state: PlanState): ProductChangeEvent {
  return {
    changeType: "removed",
    summary: `${name} no longer listed`,
    previousValue: state,
  };
}

/** Diff two states of the same plan. Price events only when both sides have a real number. */
export function diffPlanState(name: string, prev: PlanState, next: PlanState): ProductChangeEvent[] {
  const events: ProductChangeEvent[] = [];

  const pairs: ["priceMonthly" | "priceAnnual", string][] = [
    ["priceMonthly", "monthly"],
    ["priceAnnual", "annual"],
  ];
  for (const [field, label] of pairs) {
    const o = prev[field];
    const n = next[field];
    if (o === n) continue;
    if (o !== null && n !== null) {
      const currency = next.currency ?? prev.currency;
      events.push({
        changeType: n > o ? "price_up" : "price_down",
        summary: `${name} ${label} price ${n > o ? "up" : "down"} from ${fmtPrice(o, currency, null)} to ${fmtPrice(n, currency, null)}`,
        previousValue: o,
        newValue: n,
      });
    }
    // o -> null or null -> o: pricing went to/from "contact us" etc. Honest gap, not a move.
  }

  const prevFeatures = [...prev.features].sort().join("\n");
  const nextFeatures = [...next.features].sort().join("\n");
  if (prevFeatures !== nextFeatures) {
    events.push({
      changeType: "features_changed",
      summary: `${name} feature list changed`,
      previousValue: prev.features,
      newValue: next.features,
    });
  }

  if ((prev.hasFreeTrial ?? null) !== (next.hasFreeTrial ?? null)) {
    events.push({
      changeType: "trial_changed",
      summary: next.hasFreeTrial ? `${name} added a free trial` : `${name} dropped its free trial`,
      previousValue: prev.hasFreeTrial,
      newValue: next.hasFreeTrial,
    });
  }

  return events;
}

/** Normalize a plan name for cross-competitor comparison grouping. */
export function normalizePlanName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}
