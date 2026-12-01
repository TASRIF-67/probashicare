import { StarIcon } from "../Icons.jsx";

/**
 * A rating shown as a star with the figure in words — "★ 4 of 5" — so it
 * never depends on the drawing alone.
 * @param {{value: number, className?: string}} props - Rating from 1 to 5.
 * @returns {import("react").ReactElement} Read-only rating.
 * @sideEffects None.
 */
export function RatingStars({ value, className = "" }) {
  const rounded = Math.round(Number(value) || 0);

  return (
    <span className={["feedback-score", className].filter(Boolean).join(" ")}>
      <StarIcon size={16} aria-hidden="true" className="feedback-score__star" />
      <strong className="feedback-score__value">{rounded}</strong> of 5
    </span>
  );
}
