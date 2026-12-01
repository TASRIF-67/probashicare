import { VisitTime } from "./VisitTime.jsx";

const BENGALI = /[ঀ-৿]/;

/**
 * Sets a person's own words apart from system text: the caregiver's written
 * observation, a family's review. The only place the voice typeface is used —
 * serif means a person is speaking; sans means the system. Signed with the
 * author's name and the Bangladesh time it was written.
 *
 *   <CareNote text={report.observations} author={report.caregiver.name} at={report.submittedAt} />
 *
 * Never use it for headings, labels, numbers, names or anything the system wrote.
 *
 * @param {{text?: string, author?: import("react").ReactNode, at?: string|number|Date, showLocal?: boolean, className?: string, children?: import("react").ReactNode}} props - The words (`text`, or `children`), who wrote them, and when (an instant). `showLocal` adds the viewer's time to the signature.
 * @returns {import("react").ReactElement|null} Quoted note with signature, or null when there are no words.
 * @sideEffects None.
 */
export function CareNote({ text, author, at, showLocal = false, className = "", children }) {
  const body = children ?? text;

  if (body === null || body === undefined || (typeof body === "string" && body.trim() === "")) {
    return null;
  }

  const isBengali = typeof body === "string" && BENGALI.test(body) && !/[A-Za-z]{3,}/.test(body);

  return (
    <figure className={["care-note", className].filter(Boolean).join(" ")}>
      <blockquote className="care-note__body" lang={isBengali ? "bn" : undefined}>
        {typeof body === "string" ? body.trim() : body}
      </blockquote>
      {(author || at) && (
        <figcaption className="care-note__signature">
          {author}
          {author && at && " · "}
          {at && <VisitTime value={at} showLocal={showLocal} />}
        </figcaption>
      )}
    </figure>
  );
}
