import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button.jsx";
import {
  BellIcon,
  CalendarIcon,
  FlagIcon,
  HeartPulseIcon,
  MoneyIcon,
  ShoppingBasketIcon,
  StarIcon,
  StethoscopeIcon,
} from "../components/Icons.jsx";
import { Pagination } from "../components/Pagination.jsx";
import { ChoiceChips } from "../components/ui/ChoiceChips.jsx";
import { LoadState, SkeletonRows } from "../components/ui/LoadState.jsx";
import { PageHeader } from "../components/ui/PageHeader.jsx";
import { StatusTag } from "../components/ui/StatusTag.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useNotifications } from "../context/NotificationContext.jsx";
import { getRecipientName, useRecipient } from "../context/RecipientContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useAsync } from "../hooks/useAsync.js";
import { formatRelativeTime, getErrorMessage, plural } from "../lib/format.js";
import { notificationService } from "../services/notificationService.js";
import {
  getNotificationKind,
  getNotificationPath,
  getNotificationProfileId,
  groupNotificationsByDay,
  isReminderNotification,
  isReminderPaused,
} from "../utils/notificationHelpers.js";

const PAGE_SIZE = 20;

const KIND_ICONS = {
  booking: CalendarIcon,
  wellness: HeartPulseIcon,
  essentials: ShoppingBasketIcon,
  doctor: StethoscopeIcon,
  payment: MoneyIcon,
  review: StarIcon,
  complaint: FlagIcon,
  general: BellIcon,
};

/**
 * Displays the caller's notifications as one list grouped by day. Each row is a
 * link to the thing it is about; reading and postponing stay available per row.
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Role-aware notification list.
 * @sideEffects Loads, reads, opens, and dismisses notifications.
 */
export function NotificationsPage() {
  const { user } = useAuth();
  const { unreadCount: shellUnreadCount, refreshUnreadCount } = useNotifications();
  const { profiles } = useRecipient();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState("");
  const [busyAll, setBusyAll] = useState(false);
  const isCaregiver = user?.role === "caregiver";
  const fallbackPath = isCaregiver
    ? "/caregiver/notifications"
    : "/notifications";

  /**
   * Loads the active notification page and filter.
   */
  const list = useAsync(
    () => {
      const params = {
        page,
        limit: PAGE_SIZE,
      };

      if (filter === "unread") {
        params.unread = true;
      }

      return notificationService.list(params);
    },
    [page, filter],
    { isEmpty: (data) => !data?.notifications?.length },
  );
  const reloadList = list.reload;
  const hasLoaded = list.status === "ready" || list.status === "empty";
  const unreadCount = hasLoaded ? list.data?.unreadCount ?? 0 : null;
  const pagination = list.data?.pagination;

  // After "mark all" on the unread filter the current page may no longer exist.
  useEffect(() => {
    if (hasLoaded && pagination && pagination.pages > 0 && page > pagination.pages) {
      setPage(pagination.pages);
    }
  }, [hasLoaded, pagination, page]);

  // The shell's bell polls the unread count; when it moves (a new notification
  // arrived, or something was read elsewhere) the list follows it.
  const listUnreadRef = useRef(null);
  listUnreadRef.current = unreadCount;
  useEffect(() => {
    if (listUnreadRef.current !== null && shellUnreadCount !== listUnreadRef.current) {
      reloadList({ silent: true });
    }
  }, [shellUnreadCount, reloadList]);

  /**
   * Changes between all and unread notification views.
   * @param {"all"|"unread"} nextFilter - Selected list filter.
   * @returns {void}
   * @sideEffects Updates filter and pagination state.
   */
  function changeFilter(nextFilter) {
    if (!nextFilter) return;
    setFilter(nextFilter);
    setPage(1);
  }

  /**
   * Marks one notification read and refreshes counts.
   * @param {string} notificationId - Notification identifier.
   * @returns {Promise<void>}
   * @sideEffects Calls the read API and reloads notification data.
   */
  async function markRead(notificationId) {
    try {
      setBusyId(notificationId);
      await notificationService.markRead(notificationId);
      reloadList({ silent: true });
      await refreshUnreadCount();
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyId("");
    }
  }

  /**
   * Marks every caller-owned notification read.
   * @returns {Promise<void>}
   * @sideEffects Calls the bulk API, reloads the current page, and refreshes the bell count.
   */
  async function markAllRead() {
    try {
      setBusyAll(true);
      await notificationService.markAllAsRead();

      if (filter === "unread" && page !== 1) {
        setPage(1);
      } else {
        reloadList({ silent: true });
      }

      await refreshUnreadCount();
      showToast("All notifications marked as read.", "success");
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyAll(false);
    }
  }

  /**
   * Follows a notification to the thing it is about. The link navigates at
   * once; the notification is marked read in the background so a slow request
   * never holds the person on this page.
   * @param {object} notification - Selected notification record.
   * @param {string} path - Destination the row links to.
   * @returns {void}
   * @sideEffects May call the read API; the browser follows the link itself.
   */
  function openNotification(notification, path) {
    if (notification.isRead) {
      return;
    }

    const staysHere = path === fallbackPath;

    notificationService
      .markRead(notification._id)
      .then(() => {
        if (staysHere) reloadList({ silent: true });
        return refreshUnreadCount();
      })
      .catch(() => {
        // Reading is a convenience here: the destination has opened either way.
      });
  }

  /**
   * Dismisses an expiry reminder for twenty-four hours.
   * @param {string} notificationId - Notification identifier.
   * @returns {Promise<void>}
   * @sideEffects Calls the dismissal API and reloads data.
   */
  async function dismiss(notificationId) {
    try {
      setBusyId(notificationId);
      await notificationService.dismiss(
        notificationId,
        24,
      );
      reloadList({ silent: true });
      showToast("Reminder paused. We will remind you again tomorrow.", "success");
    } catch (error) {
      showToast(getErrorMessage(error), "error");
    } finally {
      setBusyId("");
    }
  }

  const profileNames = new Map((profiles || []).map((profile) => [profile._id, getRecipientName(profile)]));
  const groups = hasLoaded ? groupNotificationsByDay(list.data?.notifications || []) : [];

  return (
    <>
      <PageHeader
        title="Notifications"
        meta={
          unreadCount === null
            ? undefined
            : unreadCount > 0
              ? `${plural(unreadCount, "unread notification")}. Open one to go to what it is about.`
              : "Everything here has been read."
        }
        actions={
          unreadCount > 0 && (
            <Button
              variant="secondary"
              isLoading={busyAll}
              disabled={Boolean(busyId)}
              onClick={markAllRead}
            >
              Mark all as read
            </Button>
          )
        }
      />

      <ChoiceChips
        className="notif-filter"
        legend="Show"
        hideLegend
        name="notification-filter"
        value={filter}
        onChange={changeFilter}
        options={[
          { value: "all", label: "All" },
          { value: "unread", label: unreadCount ? `Unread ${unreadCount}` : "Unread" },
        ]}
      />

      <LoadState
        status={list.status}
        error={list.error}
        onRetry={list.reload}
        errorTitle="Your notifications did not load"
        loadingLabel="Loading notifications"
        skeleton={<SkeletonRows count={5} />}
        empty={
          filter === "unread"
            ? {
                title: "Nothing unread",
                body: "You have read every notification.",
                action: (
                  <Button variant="secondary" onClick={() => changeFilter("all")}>
                    Show all notifications
                  </Button>
                ),
              }
            : {
                title: "No notifications yet",
                body: isCaregiver
                  ? "Booking requests, escort assignments and essentials decisions from families appear here."
                  : "Visit reports, booking replies and essentials requests from your caregivers appear here.",
              }
        }
      >
        {() => (
          <div className="notif-list">
            {groups.map((group) => (
              <section className="panel notif-day" key={group.key} aria-label={group.label}>
                <h2 className="block__title">{group.label}</h2>
                <ul className="notif-day__items">
                  {group.items.map((notification) => {
                    const isBusy = busyId === notification._id;
                    const path = getNotificationPath(notification, fallbackPath);
                    const Icon = KIND_ICONS[getNotificationKind(notification)] || BellIcon;
                    const parentName = profileNames.get(getNotificationProfileId(notification));
                    const canPostpone = isReminderNotification(notification);
                    const isPaused = canPostpone && isReminderPaused(notification);

                    return (
                      <li
                        className="notif-item"
                        key={notification._id}
                        data-unread={notification.isRead ? undefined : "true"}
                      >
                        <span className="icon-tile notif-item__icon" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <Link
                          className="notif-item__link"
                          to={path}
                          onClick={() => openNotification(notification, path)}
                        >
                          <span className="notif-item__title">
                            {!notification.isRead && (
                              <>
                                <span className="unread notif-item__dot" aria-hidden="true" />
                                <span className="sr-only">Unread: </span>
                              </>
                            )}
                            {notification.title}
                          </span>
                          <span className="notif-item__message">{notification.message}</span>
                          <span className="notif-item__meta">
                            {notification.priority === "emergency" && (
                              <StatusTag tone="urgent" label="Urgent" icon="alert" />
                            )}
                            <time dateTime={notification.createdAt}>
                              {formatRelativeTime(notification.createdAt) || "Time not recorded"}
                            </time>
                            {parentName && <span>{parentName}</span>}
                            {isPaused && (
                              <span>Reminder paused, back {formatRelativeTime(notification.dismissedUntil)}</span>
                            )}
                          </span>
                        </Link>
                        {(!notification.isRead || (canPostpone && !isPaused)) && (
                          <div className="notif-item__actions">
                            {canPostpone && !isPaused && (
                              <Button
                                variant="ghost"
                                className="notif-item__quiet button--flush-start"
                                disabled={isBusy || busyAll}
                                onClick={() => dismiss(notification._id)}
                              >
                                Remind me tomorrow
                              </Button>
                            )}
                            {!notification.isRead && (
                              <Button
                                variant="ghost"
                                className="notif-item__quiet button--flush-start"
                                disabled={isBusy || busyAll}
                                aria-busy={isBusy || undefined}
                                aria-label={`Mark as read: ${notification.title}`}
                                onClick={() => markRead(notification._id)}
                              >
                                Mark read
                              </Button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {pagination && (
              <Pagination
                page={pagination.page}
                pages={pagination.pages}
                total={pagination.total}
                label="notifications"
                disabled={list.refreshing}
                onPageChange={setPage}
              />
            )}
          </div>
        )}
      </LoadState>
    </>
  );
}
