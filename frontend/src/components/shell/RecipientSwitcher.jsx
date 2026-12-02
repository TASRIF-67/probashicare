import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";
import { shortPersonName } from "../../lib/personName.js";
import { CheckIcon } from "../Icons.jsx";
import { PopoverMenu } from "./PopoverMenu.jsx";

/**
 * Describes how the signed-in family member is related to a parent.
 * @param {object} profile - Elderly profile from the API.
 * @returns {string} Relationship text, or an empty string.
 * @sideEffects None.
 */
function getRelationship(profile) {
  const relationship = profile?.familyAccess?.relationship
    || profile?.personalInformation?.familyRelationship
    || "";
  return typeof relationship === "string" ? relationship : "";
}

/**
 * Names the parent the shell is about and lets a family with several parents switch.
 * The name opens that parent's profile; a separate chevron button opens the switch
 * menu, so the two actions never share one target. With one parent only the name is
 * shown; with none (or outside a family session) nothing is rendered.
 * Parents are named by their full name. In the phone top bar (`compact`) the
 * visible text is a short form derived from it ("Abdul Karim Rahman" → "Abdul
 * Karim"); the full name stays in the tooltip and the accessible name. The menu
 * always lists full names.
 * Reads RecipientContext `{ profiles, current, setCurrent, status, reload }`.
 * @param {{placement?: "below-start"|"below-end"|"above-end", compact?: boolean}} props - Menu placement for the surface it sits in, and whether to show the short form.
 * @returns {import("react").ReactElement|null} Parent name link and optional switch menu.
 * @sideEffects Switching updates the remembered parent and may navigate (see RecipientContext).
 */
export function RecipientSwitcher({ placement = "below-start", compact = false }) {
  const { profiles, current, setCurrent } = useRecipient();

  if (!current) return null;

  const name = getRecipientName(current);
  const shownName = compact ? shortPersonName(current, name) : name;

  return (
    <div className="shell-recipient">
      <Link
        className="shell-recipient-name"
        to={`/elderly-profiles/${current._id}`}
        aria-label={`${name} — open profile`}
        title={shownName !== name ? name : undefined}
      >
        <span className="shell-recipient-caption">Caring for</span>
        <span className="shell-recipient-text">{shownName}</span>
      </Link>
      {profiles.length > 1 && (
        <PopoverMenu
          label={`Switch parent. Current: ${name}`}
          triggerClassName="shell-recipient-toggle"
          placement={placement}
          trigger={<ChevronDown size={20} aria-hidden="true" />}
        >
          {(close) => profiles.map((profile) => {
            const isCurrent = profile._id === current._id;
            const relationship = getRelationship(profile);

            return (
              <button
                key={profile._id}
                className="shell-menu-item"
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                onClick={() => {
                  close();
                  if (!isCurrent) setCurrent(profile._id);
                }}
              >
                <span className="shell-menu-item-text">
                  <span className="shell-recipient-text">{getRecipientName(profile)}</span>
                  {relationship && <span className="shell-menu-item-detail">{relationship}</span>}
                </span>
                {isCurrent && <CheckIcon size={18} aria-hidden="true" />}
              </button>
            );
          })}
        </PopoverMenu>
      )}
    </div>
  );
}
