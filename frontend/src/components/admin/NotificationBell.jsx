import { useEffect, useState, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import adminService from "../../services/adminService";
import { Icons } from "./AdminIcons";
import { CategoryBadge, ToastContainer } from "./AdminUI";
import { useToast } from "./useToast";
import { formatDate } from "./formatters";

const POLL_INTERVAL_MS = 10000;

function formatTimeAgo(value) {
  if (!value) return "";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "";
  const diffSec = Math.floor((Date.now() - time) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(value);
}

const NotificationBell = () => {
  const navigate = useNavigate();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const dropdownRef = useRef(null);
  const seenIdsRef = useRef(new Set());
  const initializedRef = useRef(false);
  const toastRef = useRef(toast);

  useEffect(() => {
    toastRef.current = toast;
  }, [toast]);

  const fetchNotifications = useCallback(async ({ announceNew = false } = {}) => {
    try {
      const res = await adminService.getNotifications({ limit: 20 });
      const items = Array.isArray(res.notifications) ? res.notifications : [];
      const count = typeof res.unreadCount === "number" ? res.unreadCount : 0;

      if (initializedRef.current && announceNew) {
        const freshUnread = items.filter(
          (item) => !item.isRead && !seenIdsRef.current.has(item._id)
        );
        freshUnread.slice(0, 3).forEach((item) => {
          toastRef.current.info(
            `New grievance: ${item.referenceNumber} (${item.category || "OTHER"})`
          );
        });
      }

      items.forEach((item) => seenIdsRef.current.add(item._id));
      initializedRef.current = true;

      setNotifications(items);
      setUnreadCount(count);
    } catch {
      // Silently ignore background polling errors to avoid noisy alerts.
    }
  }, []);

  useEffect(() => {
    let active = true;

    const runPoll = async (announceNew) => {
      if (!active) return;
      await fetchNotifications({ announceNew });
    };

    const initialTimer = setTimeout(() => {
      runPoll(false);
    }, 0);

    const intervalId = setInterval(() => {
      runPoll(true);
    }, POLL_INTERVAL_MS);

    const handleFocus = () => runPoll(true);
    window.addEventListener("focus", handleFocus);

    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(intervalId);
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchNotifications]);

  // Close dropdown on outside click or Escape.
  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      fetchNotifications({ announceNew: false });
    }
  };

  const handleOpenNotification = async (item) => {
    setOpen(false);
    if (!item.isRead) {
      try {
        const res = await adminService.markNotificationRead(item._id);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
        );
        setUnreadCount(
          typeof res.unreadCount === "number"
            ? res.unreadCount
            : Math.max(0, unreadCount - 1)
        );
      } catch {
        // Navigate even if read-state update fails.
      }
    }
    if (item.grievanceId) {
      navigate(`/admin/grievances/${item.grievanceId}`);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || loading) return;
    setLoading(true);
    try {
      await adminService.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      toastRef.current.error("Could not mark notifications as read.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={handleToggle}
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
          aria-expanded={open}
          className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          <Icons.bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white tabular-nums">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden z-40"
          >
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-100 text-rose-700">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50"
                >
                  <Icons.check className="w-3.5 h-3.5" />
                  Mark all read
                </button>
              )}
            </div>

            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <div className="py-10 px-6 text-center">
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
                    <Icons.bell className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-slate-700">No notifications yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    New citizen grievance alerts will appear here automatically.
                  </p>
                </div>
              ) : (
                notifications.map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleOpenNotification(item)}
                    className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-slate-50 flex items-start gap-3 ${
                      item.isRead ? "bg-white" : "bg-blue-50/50"
                    }`}
                  >
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        item.isRead
                          ? "bg-transparent"
                          : item.sensitive
                            ? "bg-rose-600"
                            : "bg-blue-600"
                      }`}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            item.isRead
                              ? "font-medium text-slate-700"
                              : "font-semibold text-slate-900"
                          }`}
                        >
                          {item.title}
                        </p>
                        <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                          {formatTimeAgo(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">{item.message}</p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <CategoryBadge category={item.category} />
                        {item.sensitive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                            SENSITIVE
                          </span>
                        )}
                        {item.needsHumanReview && !item.sensitive && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                            REVIEW
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <ToastContainer toasts={toast.toasts} onDismiss={toast.dismiss} />
    </>
  );
};

export default NotificationBell;
