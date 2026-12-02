import { Link } from "react-router-dom";
import { ChevronRightIcon } from "../Icons.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";

/**
 * A short list of things to act on, shared by the family's "Needs you" and the
 * caregiver's "To do" and "Coming up". Each row is one tap: a tinted icon, a
 * bold line saying what it is, one muted line of detail, and the action word
 * with a chevron on the right.
 *
 *   <TodoList label="Needs you">
 *     <TodoRow icon={ShoppingBasketIcon} title="Essentials for Abdul Karim Rahman" sub="3 items, needed by Thu 3 Dec" to="/groceries" action="Review" />
 *   </TodoList>
 *
 * @param {{label: string, children: import("react").ReactNode}} props - Accessible name of the list and its rows.
 * @returns {import("react").ReactElement} The list.
 * @sideEffects None.
 */
export function TodoList({ label, children }) {
  return (
    <ul className="todo-list" aria-label={label}>
      {children}
    </ul>
  );
}

/**
 * One row of a `TodoList`: a link (`to`) or a button (`onClick`) covering the
 * whole row. `extra` holds a second control that cannot sit inside the link,
 * such as "Remind me tomorrow"; it is drawn under the row.
 *
 * @param {object} props - Row properties.
 * @param {import("react").ComponentType<object>} props.icon - Icon from `Icons.jsx`.
 * @param {"default"|"attention"|"urgent"} [props.tone] - Tint of the icon square.
 * @param {import("react").ReactNode} props.title - What it is, in a few words.
 * @param {import("react").ReactNode} [props.sub] - One line of detail.
 * @param {string} [props.tag] - A short status label beside the title ("Urgent", "Now").
 * @param {"urgent"|"attention"|"info"|"success"|"neutral"} [props.tagTone] - Tone of that label.
 * @param {string} [props.to] - Route the row opens.
 * @param {() => void} [props.onClick] - Action when the row is a button instead.
 * @param {string} [props.action] - The action word shown on the right ("Review", "Tasks").
 * @param {import("react").ReactNode} [props.extra] - A further control under the row.
 * @returns {import("react").ReactElement} List item.
 * @sideEffects Navigates or calls `onClick` when activated.
 */
export function TodoRow({ icon: Icon, tone = "default", title, sub, tag, tagTone = "urgent", to, onClick, action, extra }) {
  const content = (
    <>
      <span className={tone === "default" ? "icon-tile todo-row__icon" : `icon-tile todo-row__icon todo-row__icon--${tone}`} aria-hidden="true">
        <Icon size={18} strokeWidth={1.8} />
      </span>
      <span className="todo-row__text">
        <span className="todo-row__title">
          {title}
          {tag && <StatusTag tone={tagTone} label={tag} className="todo-row__tag" />}
        </span>
        {sub && <span className="todo-row__sub">{sub}</span>}
      </span>
      <span className="todo-row__go">
        {action && <span className="todo-row__action">{action}</span>}
        <ChevronRightIcon size={18} aria-hidden="true" />
      </span>
    </>
  );

  return (
    <li className="todo-item">
      {to ? (
        <Link className="todo-row" to={to}>
          {content}
        </Link>
      ) : (
        <button type="button" className="todo-row" onClick={onClick}>
          {content}
        </button>
      )}
      {extra && <div className="todo-item__extra">{extra}</div>}
    </li>
  );
}
