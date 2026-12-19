import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  Shield,
  Sparkles,
  Info,
  Clock,
  X,
  ExternalLink,
  MessageSquare,
} from 'lucide-react';
import {
  useNotificationSummary,
  useNotificationInbox,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
} from '../../hooks/useDataUpdates';
import './NotificationDropdown.css';

const LIST_LIMIT = 20;

export const NotificationDropdown = () => {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'unread'
  const dropdownRef = useRef(null);
  const listRef = useRef(null);
  const sentinelRef = useRef(null);

  const { data: summary, isSuccess: summaryReady } = useNotificationSummary();
  const unreadCount = summary?.unreadCount || 0;
  const totalCount = summary?.totalCount || 0;
  const {
    data,
    isPending,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useNotificationInbox({
    enabled: isOpen,
    filter: activeTab,
    limit: LIST_LIMIT,
  });
  const notifications = useMemo(
    () => (data?.pages || []).flatMap((page) => (Array.isArray(page?.items) ? page.items : [])),
    [data],
  );
  const { mutate: markRemoteRead } = useMarkNotificationRead();
  const { mutate: markAllRemoteRead } = useMarkAllNotificationsRead();

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !hasNextPage || isFetchingNextPage) return undefined;
    const root = listRef.current;
    const target = sentinelRef.current;
    if (!root || !target) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          fetchNextPage();
        }
      },
      { root, rootMargin: '80px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [isOpen, hasNextPage, isFetchingNextPage, fetchNextPage, notifications.length, activeTab]);

  const markAsRead = (id) => {
    markRemoteRead?.(id);
  };

  const markAllAsRead = () => {
    markAllRemoteRead?.();
  };

  const formatRelativeTime = (isoString) => {
    if (!isoString) return 'Recent';
    const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'security':
        return <Shield size={16} className="notif-icon-security" />;
      case 'system':
        return <Sparkles size={16} className="notif-icon-system" />;
      case 'feedback':
        return <MessageSquare size={16} className="notif-icon-info" />;
      default:
        return <Info size={16} className="notif-icon-info" />;
    }
  };

  const countLabel = (value) => (summaryReady ? value : '—');

  return (
    <div className="notif-dropdown-wrapper" ref={dropdownRef}>
      <button
        type="button"
        className={`topbar-icon-btn ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        title="Notifications"
        aria-label="View notifications"
      >
        <Bell size={18} />
        {summaryReady && unreadCount > 0 && (
          <span className="notif-badge-pill" aria-label={`${unreadCount} unread`}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notif-popover">
          <div className="notif-header">
            <div className="notif-header-title">
              <h3>Notifications</h3>
              {summaryReady && unreadCount > 0 ? (
                <span className="notif-unread-count-tag">{unreadCount} new</span>
              ) : (
                <span className="notif-all-read-tag">{summaryReady ? 'All read' : '…'}</span>
              )}
            </div>

            <div className="notif-header-actions">
              {summaryReady && unreadCount > 0 && (
                <button
                  type="button"
                  className="notif-mark-read-btn"
                  onClick={markAllAsRead}
                  title="Mark all as read"
                >
                  <CheckCheck size={14} />
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                className="notif-close-btn"
                onClick={() => setIsOpen(false)}
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="notif-tabs">
            <button
              type="button"
              className={`notif-tab ${activeTab === 'all' ? 'active' : ''}`}
              onClick={() => setActiveTab('all')}
            >
              All ({countLabel(totalCount)})
            </button>
            <button
              type="button"
              className={`notif-tab ${activeTab === 'unread' ? 'active' : ''}`}
              onClick={() => setActiveTab('unread')}
            >
              Unread ({countLabel(unreadCount)})
            </button>
          </div>

          <div className="notif-list" ref={listRef}>
            {isPending && notifications.length === 0 ? (
              <div className="notif-empty-state">
                <h4>Loading…</h4>
                <p>Fetching notifications.</p>
              </div>
            ) : notifications.length > 0 ? (
              <>
                {notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`notif-item ${notif.is_read ? 'read' : 'unread'}`}
                    onClick={() => !notif.is_read && markAsRead(notif.id)}
                  >
                    <div className="notif-icon-col">
                      <div className={`notif-type-icon ${notif.type || 'info'}`}>
                        {getNotificationIcon(notif.type)}
                      </div>
                    </div>

                    <div className="notif-body-col">
                      <div className="notif-item-header">
                        <span className="notif-item-title">{notif.title || 'Notification'}</span>
                        <span className="notif-item-time">
                          <Clock size={11} />
                          <span>{formatRelativeTime(notif.created_at)}</span>
                        </span>
                      </div>

                      <p className="notif-item-desc">{notif.message}</p>

                      {notif.link && (
                        <button
                          type="button"
                          className="notif-action-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            markAsRead(notif.id);
                            setIsOpen(false);
                            navigate(notif.link);
                          }}
                        >
                          <span>{notif.linkLabel || 'Open'}</span>
                          <ExternalLink size={12} />
                        </button>
                      )}
                    </div>

                    {!notif.is_read && (
                      <div className="notif-unread-dot" title="Unread notification"></div>
                    )}
                  </div>
                ))}
                {(hasNextPage || isFetchingNextPage) && (
                  <div className="notif-load-more" ref={sentinelRef}>
                    {isFetchingNextPage ? 'Loading more…' : 'Scroll for more'}
                  </div>
                )}
              </>
            ) : (
              <div className="notif-empty-state">
                <div className="notif-empty-icon">
                  <Check size={24} />
                </div>
                <h4>All caught up!</h4>
                <p>
                  {activeTab === 'unread'
                    ? 'You have no unread notifications.'
                    : 'There are no notifications to display.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
