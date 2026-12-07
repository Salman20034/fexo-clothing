import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, Trash2, Volume2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { getBrowserPushPermission, isPushSupported, subscribeBrowserToPush } from '../lib/pushClient';

export interface CustomerNotificationItem {
  id: number;
  title: string;
  message: string;
  type: string;
  category: string;
  product_image: string;
  cta_label: string;
  cta_href: string;
  is_read: number;
  created_at: string;
}

const CATEGORIES = ['All', 'New Arrivals', 'Shopping Bag', 'Wishlist', 'Offers', 'Order Updates'] as const;

export const NotificationBell: React.FC<{ iconColor?: string; iconSize?: number }> = ({
  iconColor = '#111111',
  iconSize = 20,
}) => {
  const { user, navigate, showToast } = useStore();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<CustomerNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedCat, setSelectedCat] = useState<string>('All');
  const [pushDismissed, setPushDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fexo_push_prompt_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [pushBusy, setPushBusy] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ notifications: CustomerNotificationItem[]; unreadCount: number }>(
        `/api/notifications?limit=25`
      );
      setItems(res.notifications || []);
      setUnreadCount(Number(res.unreadCount || 0));
    } catch {
      // silent
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      setUnreadCount(0);
      return;
    }
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 30000);
    return () => window.clearInterval(timer);
  }, [user, loadNotifications]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  if (!user) return null;

  const filtered = selectedCat === 'All' ? items : items.filter((it) => it.category === selectedCat);
  const canPromptPush = isPushSupported() && getBrowserPushPermission() === 'default' && !pushDismissed;

  const markRead = async (id?: number) => {
    try {
      const res = await apiFetch<{ unreadCount: number }>('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify(id ? { id } : {}),
      });
      setUnreadCount(res.unreadCount);
      setItems((prev) => prev.map((it) => (!id || it.id === id ? { ...it, is_read: 1 } : it)));
    } catch {
      // handled
    }
  };

  const deleteNotification = async (id: number) => {
    try {
      const res = await apiFetch<{ unreadCount: number }>(`/api/notifications/${id}`, { method: 'DELETE' });
      setUnreadCount(res.unreadCount);
      setItems((prev) => prev.filter((it) => it.id !== id));
    } catch {
      // handled
    }
  };

  const handleOpenItem = async (item: CustomerNotificationItem) => {
    if (item.is_read === 0) {
      await markRead(item.id);
    }
    setOpen(false);
    const href = item.cta_href || '/shop';
    if (href.startsWith('/api/notifications/track/click/')) {
      try {
        const res = await apiFetch<{ redirectUrl: string }>(`${href}?mode=json`);
        navigate(res.redirectUrl || '/shop');
      } catch {
        navigate('/shop');
      }
      return;
    }
    navigate(href);
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    try {
      const res = await subscribeBrowserToPush();
      if (res.ok) {
        showToast('Web Push notifications enabled');
        setPushDismissed(true);
      } else {
        showToast(res.reason || 'Push permission not granted', 'info');
        localStorage.setItem('fexo_push_prompt_dismissed', '1');
        setPushDismissed(true);
      }
    } catch {
      showToast('Could not enable Web Push', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        aria-label="Notifications"
        className="relative flex flex-col items-center justify-center rounded-md px-2 py-1 hover:bg-[#F5F2EC]/80 transition-colors"
      >
        <Bell style={{ width: iconSize, height: iconSize, color: iconColor }} />
        {unreadCount > 0 && (
          <span className="absolute right-1 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#111111] px-1 text-[10px] font-bold text-[#F5F2EC] tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
        <span className="hidden sm:block text-[10px] font-semibold tracking-wide mt-0.5">Alerts</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-lg border border-[#E8E8E8] bg-white text-[#111111] shadow-2xl z-50 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E8E8E8] px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-[#111111]">Notifications</h3>
              <p className="text-[11px] text-zinc-500 tabular-nums">{unreadCount} unread updates</p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={() => markRead()}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#111111] hover:bg-[#F5F2EC]"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
              <button
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="rounded p-1 text-zinc-400 hover:text-[#111111]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Interactive category filter buttons */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E8E8E8] bg-[#FAFAFA] px-3 py-2">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCat(cat)}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  selectedCat === cat ? 'bg-[#111111] text-white' : 'text-zinc-600 hover:bg-white hover:text-[#111111]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Non-intrusive Push Opt-In Prompt */}
          {canPromptPush && (
            <div className="border-b border-[#E8E8E8] bg-[#F5F2EC] px-4 py-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#111111] flex items-center gap-1.5">
                    <Volume2 className="h-3.5 w-3.5" /> Enable Instant Style Alerts
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-600">
                    Get notified about new men’s arrivals and restocked sizes. You can change this anytime.
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  disabled={pushBusy}
                  onClick={handleEnablePush}
                  className="rounded bg-[#111111] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800"
                >
                  {pushBusy ? 'Enabling...' : 'Enable Push'}
                </button>
                <button
                  onClick={() => {
                    try {
                      localStorage.setItem('fexo_push_prompt_dismissed', '1');
                    } catch {
                      // ignore
                    }
                    setPushDismissed(true);
                  }}
                  className="rounded border border-[#E8E8E8] bg-white px-3 py-1.5 text-[11px] font-medium text-zinc-600 hover:text-[#111111]"
                >
                  Not Now
                </button>
              </div>
            </div>
          )}

          {/* Notification Items */}
          <div className="max-h-80 overflow-y-auto divide-y divide-[#E8E8E8]">
            {filtered.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-zinc-500">
                No notifications in {selectedCat === 'All' ? 'your feed' : selectedCat}.
              </div>
            ) : (
              filtered.map((item) => (
                <div
                  key={item.id}
                  className={`flex gap-3 px-4 py-3 text-xs transition-colors ${
                    item.is_read === 0 ? 'bg-[#F5F2EC]/55' : 'bg-white hover:bg-[#FAFAFA]'
                  }`}
                >
                  {item.product_image ? (
                    <img
                      src={item.product_image}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="h-12 w-10 shrink-0 rounded object-cover bg-[#F5F2EC]"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                      <span>
                        {item.category || 'FEXO'} · {item.created_at.slice(0, 10)}
                        {item.is_read === 0 ? ' · Unread' : ''}
                      </span>
                      <button
                        onClick={() => deleteNotification(item.id)}
                        aria-label="Delete notification"
                        className="text-zinc-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <p className="mt-0.5 font-semibold text-[#111111] leading-snug">{item.title}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-600 line-clamp-2">{item.message}</p>
                    <div className="mt-2 flex items-center gap-3">
                      <button
                        onClick={() => handleOpenItem(item)}
                        className="inline-flex items-center gap-1 font-semibold text-[#111111] underline underline-offset-4 hover:text-zinc-600"
                      >
                        {item.cta_label || 'View Details'} <ChevronRight className="h-3 w-3" />
                      </button>
                      {item.is_read === 0 && (
                        <button
                          onClick={() => markRead(item.id)}
                          className="text-[11px] text-zinc-500 hover:text-[#111111]"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[#E8E8E8] bg-[#FAFAFA] px-4 py-2.5 text-[11px]">
            <button
              onClick={() => {
                setOpen(false);
                navigate('/account?tab=notifications');
              }}
              className="font-semibold text-[#111111] hover:underline"
            >
              View All History
            </button>
            <button
              onClick={() => {
                setOpen(false);
                navigate('/account?tab=preferences');
              }}
              className="font-medium text-zinc-600 hover:text-[#111111]"
            >
              Notification Preferences
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
