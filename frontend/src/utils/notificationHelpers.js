import { formatViewerDate } from "../lib/format.js";

/**
 * Returns the safest destination for a notification action.
 * New workflow notifications use actionPath, while older subscription
 * notifications may still use actionUrl. Only paths inside the app are followed;
 * anything else falls back to the notification list.
 * @param {object} notification - Notification API record.
 * @param {string} fallbackPath - Role-appropriate notification-center path.
 * @returns {string} Internal React Router destination.
 * @sideEffects None.
 */
export function getNotificationPath(
  notification,
  fallbackPath,
) {
  for (const candidate of [notification?.actionPath, notification?.actionUrl]) {
    if (typeof candidate !== "string") {
      continue;
    }

    const path = candidate.trim();

    // A single leading slash: an in-app route, never another site.
    if (path.startsWith("/") && !path.startsWith("//")) {
      return path;
    }
  }

  return fallbackPath;
}

/**
 * Checks whether a notification supports the reminder dismissal action.
 * Only the two "about to end" reminders can be postponed; once a plan has
 * expired there is nothing left to be reminded of.
 * @param {object} notification - Notification API record.
 * @returns {boolean} True for trial or subscription expiry reminders.
 * @sideEffects None.
 */
export function isReminderNotification(notification) {
  const type = String(notification?.type || "");

  return (
    type === "subscription_expiring"
    || type === "trial_expiring"
  );
}

/**
 * Tells whether a reminder has been postponed and is still paused.
 * @param {object} notification - Notification API record.
 * @param {Date} [now] - Current time.
 * @returns {boolean} True while `dismissedUntil` is in the future.
 * @sideEffects None.
 */
export function isReminderPaused(notification, now = new Date()) {
  const until = notification?.dismissedUntil ? new Date(notification.dismissedUntil).getTime() : NaN;

  return !Number.isNaN(until) && until > now.getTime();
}

/**
 * Groups a notification type into the part of the product it is about, so the
 * list can show one icon per kind.
 * @param {object} notification - Notification API record.
 * @returns {"booking"|"wellness"|"essentials"|"doctor"|"payment"|"review"|"complaint"|"general"} Kind.
 * @sideEffects None.
 */
export function getNotificationKind(notification) {
  const type = String(notification?.type || "");

  if (type.startsWith("booking-")) return "booking";
  if (type.startsWith("wellness-")) return "wellness";
  if (type.startsWith("grocery-")) return "essentials";
  if (type.startsWith("doctor-")) return "doctor";
  if (type.startsWith("caregiver-review")) return "review";
  if (type.startsWith("caregiver-complaint")) return "complaint";
  if (type.startsWith("payment_") || type.startsWith("subscription_") || type.startsWith("trial_")) return "payment";

  return "general";
}

/**
 * Finds the parent a notification is about, when its destination names one
 * (a wellness report, a parent's care tasks, a profile).
 * @param {object} notification - Notification API record.
 * @returns {string} Elderly profile id, or "" when the destination spans all parents.
 * @sideEffects None.
 */
export function getNotificationProfileId(notification) {
  const path = getNotificationPath(notification, "");
  const match = /^\/(?:elderly-profiles|wellness|care-tasks)\/([a-f0-9]{24})(?:[/?#]|$)/i.exec(path);

  return match ? match[1] : "";
}

/**
 * The viewer's local calendar day of an instant, as a sortable key.
 * @param {Date} date - Valid date.
 * @returns {string} "YYYY-MM-DD" in the viewer's zone.
 * @sideEffects None.
 */
function localDayKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${date.getFullYear()}-${month}-${day}`;
}

const RECENT_DAYS = 7;

/**
 * Splits a newest-first notification list into days in the viewer's own zone:
 * "Today", "Yesterday", the date for the rest of the past week, then "Earlier".
 * @param {object[]} notifications - Notification API records, newest first.
 * @param {Date} [now] - Current time.
 * @returns {Array<{key: string, label: string, items: object[]}>} Day groups in list order.
 * @sideEffects None.
 */
export function groupNotificationsByDay(notifications, now = new Date()) {
  const todayKey = localDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = localDayKey(yesterday);
  const groups = [];

  for (const notification of notifications || []) {
    const createdAt = new Date(notification.createdAt);
    const isValid = !Number.isNaN(createdAt.getTime());
    const dayKey = isValid ? localDayKey(createdAt) : "unknown";
    let group = groups[groups.length - 1];

    const isRecent = isValid && now.getTime() - createdAt.getTime() < RECENT_DAYS * 24 * 60 * 60 * 1000;
    // Older than a week: one "Earlier" group, so a sparse history is not a heading per row.
    const key = isRecent ? dayKey : "earlier";

    if (!group || group.key !== key) {
      let label = "Earlier";

      if (key === todayKey) label = "Today";
      else if (key === yesterdayKey) label = "Yesterday";
      else if (isRecent) label = formatViewerDate(createdAt);

      group = { key, label, items: [] };
      groups.push(group);
    }

    group.items.push(notification);
  }

  return groups;
}
