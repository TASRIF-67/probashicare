import { formatMoney } from "../../lib/format.js";

/**
 * A taka amount, written one way everywhere: "৳1,850" in tabular figures.
 * Decimals appear only when they are not zero. Screen readers hear
 * "1,850 taka". A missing amount renders as an em dash.
 *
 *   <Money amount={request.approvedBudget} />
 *   <Button>Approve {formatMoney(1850)}</Button>   // plain text: use lib/format.js
 *
 * @param {{amount: number|string|null|undefined, className?: string}} props - Amount in taka.
 * @returns {import("react").ReactElement} Formatted amount.
 * @sideEffects None.
 */
export function Money({ amount, className = "" }) {
  const text = formatMoney(amount);
  const spoken = formatMoney(amount, { symbol: false });
  const hasAmount = text !== "—";

  return (
    <span className={["money", className].filter(Boolean).join(" ")}>
      <span aria-hidden={hasAmount || undefined}>{text}</span>
      {hasAmount && <span className="sr-only">{spoken} taka</span>}
    </span>
  );
}
