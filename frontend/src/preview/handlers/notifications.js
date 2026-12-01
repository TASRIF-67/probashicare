import { HttpError, buildPagination, byNewest, isObjectId } from "../http.js";
import { nowIso } from "../store.js";

function findOwnNotification(db, user, notificationId) {
  if (!isObjectId(notificationId)) throw new HttpError(404, "Requested record not found.");
  const notification = db.notifications.find((entry) => entry._id === notificationId && entry.recipient === user._id);
  if (!notification) throw new HttpError(404, "Notification not found.");
  return notification;
}

function listNotifications({ db, user, query }) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const mine = db.notifications.filter((entry) => entry.recipient === user._id).sort(byNewest());
  const filtered = query.unread === "true" ? mine.filter((entry) => !entry.isRead) : mine;
  return {
    notifications: filtered.slice((page - 1) * limit, page * limit),
    unreadCount: mine.filter((entry) => !entry.isRead).length,
    pagination: buildPagination(page, limit, filtered.length),
  };
}

function markRead({ db, user, params }) {
  const notification = findOwnNotification(db, user, params.notificationId);
  notification.isRead = true;
  notification.readAt = nowIso();
  notification.updatedAt = nowIso();
  return { notification };
}

function markAllRead({ db, user }) {
  const readAt = nowIso();
  let modifiedCount = 0;
  for (const notification of db.notifications) {
    if (notification.recipient === user._id && !notification.isRead) {
      notification.isRead = true;
      notification.readAt = readAt;
      notification.updatedAt = readAt;
      modifiedCount += 1;
    }
  }
  return { modifiedCount, unreadCount: 0, readAt };
}

function dismiss({ db, user, params, body }) {
  const hours = body?.hours === undefined ? 24 : Number(body.hours);
  if (!Number.isFinite(hours) || hours < 1 || hours > 168) {
    throw new HttpError(422, "Reminder dismissal must be between 1 and 168 hours.");
  }
  const notification = findOwnNotification(db, user, params.notificationId);
  notification.dismissedUntil = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  notification.updatedAt = nowIso();
  return { notification };
}

export const notificationRoutes = [
  ["GET", "/notifications", listNotifications],
  ["PATCH", "/notifications/read-all", markAllRead],
  ["PATCH", "/notifications/:notificationId/read", markRead],
  ["PATCH", "/notifications/:notificationId/dismiss", dismiss],
];
