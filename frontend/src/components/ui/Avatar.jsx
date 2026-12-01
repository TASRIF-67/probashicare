import { getInitials } from "../../lib/format.js";

/**
 * A person's initials in a circle. Decorative: always show the name beside it
 * (the avatar is hidden from assistive technology). Latin names give two
 * letters; Bengali names give the first letter, kept whole.
 *
 *   <Avatar name="রহিমা বেগম" size="lg" />
 *
 * @param {{name?: string, size?: "sm"|"md"|"lg", className?: string}} props - The person's name, and the size: sm 32 px, md 40 px (default), lg 56 px.
 * @returns {import("react").ReactElement} Avatar.
 * @sideEffects None.
 */
export function Avatar({ name, size = "md", className = "" }) {
  const sizeClass = size === "sm" ? "avatar--sm" : size === "lg" ? "avatar--lg" : "";

  return (
    <span className={["avatar", sizeClass, className].filter(Boolean).join(" ")} aria-hidden="true">
      {getInitials(name) || "?"}
    </span>
  );
}
