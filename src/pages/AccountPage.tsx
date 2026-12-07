import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, CreditCard, Heart, Lock, LogOut, MapPin, Package, Plus, SlidersHorizontal, Trash2, User } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { Address, OrderRecord } from '../types/store';
import { FexoLogo } from '../components/FexoLogo';
import { getBrowserPushPermission, isPushSupported, subscribeBrowserToPush, unsubscribeBrowserFromPush } from '../lib/pushClient';

interface NotificationRow {
  id: number;
  title: string;
  message: string;
  category: string;
  product_image: string;
  cta_label: string;
  cta_href: string;
  is_read: number;
  created_at: string;
}

interface NotificationPrefsState {
  email_enabled: boolean;
  push_enabled: boolean;
  in_app_enabled: boolean;
  sms_enabled: boolean;
  whatsapp_enabled: boolean;
  type_new_arrivals: boolean;
  type_weekly_updates: boolean;
  type_bag_reminders: boolean;
  type_wishlist: boolean;
  type_offers: boolean;
  type_recommendations: boolean;
  marketing_consent: boolean;
  unsubscribed_all: boolean;
  frequency: 'weekly' | 'biweekly' | 'important_only';
  timezone: string;
  quiet_hours_start: number;
  quiet_hours_end: number;
  birthday: string;
  sms_phone: string;
}

export const AccountPage: React.FC = () => {
  const { user, categories, brands, currentPath, navigate, logoutCustomer, refreshUser, setAuthModalOpen, showToast } = useStore();
  const [tab, setTab] = useState<'orders' | 'notifications' | 'preferences' | 'profile' | 'addresses' | 'security'>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [notifCatFilter, setNotifCatFilter] = useState<string>('All');
  const [prefs, setPrefs] = useState<NotificationPrefsState | null>(null);
  const [interestCats, setInterestCats] = useState<string[]>([]);
  const [interestBrands, setInterestBrands] = useState<string[]>([]);
  const [pushSubsCount, setPushSubsCount] = useState(0);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [loading, setLoading] = useState(true);

  // Profile form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [preferredSize, setPreferredSize] = useState('M');

  // New Address form
  const [showAddAddr, setShowAddAddr] = useState(false);
  const [addrForm, setAddrForm] = useState({
    fullName: '',
    mobile: '',
    email: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
    label: 'Home',
    isDefault: true,
  });

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Return modal
  const [returnOrderId, setReturnOrderId] = useState<number | null>(null);
  const [returnReason, setReturnReason] = useState('Size fit issue');
  const [returnType, setReturnType] = useState<'return' | 'exchange'>('exchange');

  const loadAccountData = async () => {
    setLoading(true);
    try {
      const [ordRes, addrRes, notifRes, prefRes] = await Promise.all([
        apiFetch<{ orders: OrderRecord[] }>('/api/orders'),
        apiFetch<{ addresses: Address[] }>('/api/auth/addresses'),
        apiFetch<{ notifications: NotificationRow[] }>('/api/notifications?limit=60'),
        apiFetch<{
          preferences: NotificationPrefsState;
          interests: { categorySlugs: string[]; brandSlugs: string[] };
          activePushSubscriptions: number;
        }>('/api/notifications/preferences'),
      ]);
      setOrders(ordRes.orders);
      setAddresses(addrRes.addresses);
      setNotifications(notifRes.notifications || []);
      setPrefs(prefRes.preferences);
      setInterestCats(prefRes.interests?.categorySlugs || []);
      setInterestBrands(prefRes.interests?.brandSlugs || []);
      setPushSubsCount(prefRes.activePushSubscriptions || 0);
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const query = currentPath.split('?')[1] || '';
    const params = new URLSearchParams(query);
    const t = params.get('tab');
    if (t === 'notifications' || t === 'preferences' || t === 'orders' || t === 'profile' || t === 'addresses' || t === 'security') {
      setTab(t);
    }
  }, [currentPath]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || user.full_name || '');
      setPhone(user.phone || '');
      setGender(user.gender || '');
      setPreferredSize(user.preferred_size || 'M');
      setAddrForm((f) => ({
        ...f,
        fullName: user.fullName || user.full_name || '',
        email: user.email,
        mobile: user.phone || '',
      }));
      loadAccountData();
    } else {
      setLoading(false);
    }
  }, [user]);

  if (!user) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center">
        <div className="mb-5 flex justify-center">
          <FexoLogo variant="dark" size="md" />
        </div>
        <h1 className="mt-4 font-serif text-3xl font-semibold text-[#111111]">Your FEXO Account</h1>
        <p className="mt-2 text-xs text-zinc-500">
          Sign in to manage addresses, track shipments, request returns, and view your saved wishlist.
        </p>
        <button
          onClick={() => setAuthModalOpen(true)}
          className="mt-6 rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
        >
          Sign In / Register
        </button>
      </main>
    );
  }

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, phone, gender, preferredSize }),
      });
      await refreshUser();
      showToast('Profile updated');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update profile', 'error');
    }
  };

  const addAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/addresses', {
        method: 'POST',
        body: JSON.stringify(addrForm),
      });
      setShowAddAddr(false);
      await loadAccountData();
      showToast('Address saved');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Invalid address details', 'error');
    }
  };

  const cancelOrder = async (orderId: number) => {
    try {
      await apiFetch(`/api/orders/${orderId}/cancel`, { method: 'POST', body: JSON.stringify({}) });
      showToast('Order cancelled and stock restored');
      await loadAccountData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Cannot cancel order', 'error');
    }
  };

  const submitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnOrderId) return;
    try {
      await apiFetch(`/api/orders/${returnOrderId}/return`, {
        method: 'POST',
        body: JSON.stringify({ reason: returnReason, requestType: returnType }),
      });
      setReturnOrderId(null);
      showToast('Return / exchange request submitted');
      await loadAccountData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Request failed', 'error');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Password updated securely');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not change password', 'error');
    }
  };

  const statusSteps = ['confirmed', 'packed', 'shipped', 'delivered'];

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-[#E8E8E8] pb-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#8A7356]">
            FEXO {user.loyalty_tier || 'Silver'} Member
          </p>
          <h1 className="mt-0.5 font-serif text-3xl font-semibold text-[#111111]">
            {user.fullName || user.full_name}
          </h1>
          <p className="text-xs text-zinc-500">{user.email}</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/wishlist')}
            className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-4 py-2 text-xs font-semibold hover:border-[#111111]"
          >
            <Heart className="h-3.5 w-3.5" /> Wishlist
          </button>
          <button
            onClick={() => {
              logoutCustomer();
              navigate('/');
            }}
            className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-4 py-2 text-xs font-semibold text-zinc-600 hover:border-red-300 hover:text-red-600"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Sidebar */}
        <aside className="lg:col-span-3 space-y-2">
          {[
            { id: 'orders', label: 'My Orders & Tracking', icon: Package },
            { id: 'notifications', label: 'Notification Centre', icon: Bell },
            { id: 'preferences', label: 'Notification Preferences', icon: SlidersHorizontal },
            { id: 'profile', label: 'Profile Details', icon: User },
            { id: 'addresses', label: 'Manage Addresses', icon: MapPin },
            { id: 'security', label: 'Payments & Security', icon: Lock },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as typeof tab)}
                className={`flex w-full items-center gap-2.5 rounded px-4 py-3 text-left text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-[#111111] text-white'
                    : 'border border-[#E8E8E8] bg-white text-zinc-700 hover:border-[#111111]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {notifications.length > 0 && (
            <div className="mt-6 rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#111111]">
                  <Bell className="h-3.5 w-3.5 text-[#111111]" /> Recent Alerts
                </p>
                <button
                  onClick={() => setTab('notifications')}
                  className="text-[11px] font-semibold text-[#111111] underline"
                >
                  View all
                </button>
              </div>
              <div className="mt-2.5 space-y-2.5">
                {notifications.slice(0, 3).map((n) => (
                  <div key={n.id} className="border-t border-[#C9BBA8]/40 pt-2 text-[11px]">
                    <p className="font-semibold text-[#111111]">{n.title}</p>
                    <p className="text-zinc-500 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9">
          {tab === 'orders' && (
            <div className="space-y-4">
              <h2 className="font-serif text-2xl font-semibold text-[#111111]">Order History &amp; Live Tracking</h2>
              {loading ? (
                <p className="text-xs text-zinc-500">Loading orders...</p>
              ) : orders.length === 0 ? (
                <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-8 text-center text-xs">
                  <p className="text-zinc-600">You have not placed any orders yet.</p>
                  <button
                    onClick={() => navigate('/shop')}
                    className="mt-4 rounded bg-[#111111] px-5 py-2 font-semibold text-white"
                  >
                    Start Shopping
                  </button>
                </div>
              ) : (
                orders.map((order) => {
                  const currentStepIdx = statusSteps.indexOf(order.order_status);
                  const canCancel = ['pending', 'confirmed', 'packed'].includes(order.order_status);
                  const canReturn = order.order_status === 'delivered';
                  return (
                    <div key={order.id} className="rounded border border-[#E8E8E8] bg-white p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8E8E8] pb-3 text-xs">
                        <div>
                          <span className="font-mono font-bold text-[#111111]">{order.order_number}</span>
                          <span className="mx-2 text-zinc-300">·</span>
                          <span className="text-zinc-500">{order.created_at.slice(0, 10)}</span>
                          <span className="mx-2 text-zinc-300">·</span>
                          <span className="font-semibold text-zinc-700">{order.payment_method}</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-bold uppercase tracking-wider text-[#111111] underline decoration-[#C9BBA8] decoration-2 underline-offset-4">
                            {order.order_status.replace('_', ' ')}
                          </span>
                          <span className="font-bold tabular-nums text-[#111111]">
                            {formatINR(order.total_amount)}
                          </span>
                        </div>
                      </div>

                      {/* Tracking progress bar */}
                      {order.order_status !== 'cancelled' && currentStepIdx >= 0 && (
                        <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                          {statusSteps.map((st, idx) => (
                            <div key={st}>
                              <div
                                className={`h-1.5 rounded-full ${
                                  idx <= currentStepIdx ? 'bg-emerald-600' : 'bg-zinc-200'
                                }`}
                              />
                              <p
                                className={`mt-1 capitalize ${
                                  idx <= currentStepIdx ? 'font-semibold text-[#111111]' : 'text-zinc-400'
                                }`}
                              >
                                {st}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="divide-y divide-zinc-100 text-xs">
                        {order.items.map((it) => (
                          <div key={it.id} className="flex items-center justify-between py-2">
                            <div>
                              <p className="font-semibold text-[#111111]">
                                {it.brand_name} · {it.product_name}
                              </p>
                              <p className="text-zinc-500">
                                Size {it.size_label} · {it.colour_name} · Qty {it.quantity}
                              </p>
                            </div>
                            <span className="font-semibold tabular-nums">{formatINR(it.line_total)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
                        <span className="text-zinc-500 font-mono">Tracking: {order.tracking_code}</span>
                        <div className="flex gap-2">
                          {canCancel && (
                            <button
                              onClick={() => cancelOrder(order.id)}
                              className="rounded border border-red-200 px-3 py-1.5 font-semibold text-red-600 hover:bg-red-50"
                            >
                              Cancel Order
                            </button>
                          )}
                          {canReturn && (
                            <button
                              onClick={() => setReturnOrderId(order.id)}
                              className="rounded border border-[#111111] px-3 py-1.5 font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                            >
                              Return / Exchange
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-[#111111]">In-App Notification Centre</h2>
                  <p className="text-xs text-zinc-500">Order updates, curated men’s arrivals, bag reminders, and FEXO offers.</p>
                </div>
                {notifications.some((n) => n.is_read === 0) && (
                  <button
                    onClick={async () => {
                      await apiFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
                      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
                      showToast('All notifications marked as read');
                    }}
                    className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-3.5 py-2 text-xs font-semibold hover:border-[#111111]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> Mark All Read
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 border-b border-[#E8E8E8] pb-3">
                {['All', 'New Arrivals', 'Shopping Bag', 'Wishlist', 'Offers', 'Order Updates', 'FEXO Announcements'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setNotifCatFilter(cat)}
                    className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                      notifCatFilter === cat ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8] bg-white text-zinc-600 hover:text-[#111111]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {(() => {
                const list = notifCatFilter === 'All' ? notifications : notifications.filter((n) => n.category === notifCatFilter);
                if (list.length === 0) {
                  return (
                    <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-8 text-center text-xs text-zinc-600">
                      No notifications in {notifCatFilter}.
                    </div>
                  );
                }
                return (
                  <div className="divide-y divide-[#E8E8E8] rounded border border-[#E8E8E8] bg-white">
                    {list.map((n) => (
                      <div key={n.id} className={`flex items-start gap-4 p-4 text-xs ${n.is_read === 0 ? 'bg-[#F5F2EC]/45' : ''}`}>
                        {n.product_image ? (
                          <img
                            src={n.product_image}
                            alt={n.title}
                            referrerPolicy="no-referrer"
                            className="h-16 w-14 shrink-0 rounded object-cover bg-[#F5F2EC]"
                          />
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                            <span>
                              {n.category || 'FEXO'} · {n.created_at.slice(0, 16).replace('T', ' ')}
                              {n.is_read === 0 ? ' · Unread' : ''}
                            </span>
                            <div className="flex items-center gap-3">
                              {n.is_read === 0 && (
                                <button
                                  onClick={async () => {
                                    await apiFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({ id: n.id }) });
                                    setNotifications((prev) => prev.map((it) => (it.id === n.id ? { ...it, is_read: 1 } : it)));
                                  }}
                                  className="font-semibold text-[#111111] hover:underline"
                                >
                                  Mark read
                                </button>
                              )}
                              <button
                                onClick={async () => {
                                  await apiFetch(`/api/notifications/${n.id}`, { method: 'DELETE' });
                                  setNotifications((prev) => prev.filter((it) => it.id !== n.id));
                                }}
                                aria-label="Delete notification"
                                className="text-zinc-400 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <h3 className="mt-1 text-sm font-semibold text-[#111111]">{n.title}</h3>
                          <p className="mt-1 text-zinc-600 leading-relaxed">{n.message}</p>
                          <button
                            onClick={async () => {
                              if (n.is_read === 0) {
                                await apiFetch('/api/notifications/read', { method: 'POST', body: JSON.stringify({ id: n.id }) });
                                setNotifications((prev) => prev.map((it) => (it.id === n.id ? { ...it, is_read: 1 } : it)));
                              }
                              const href = n.cta_href || '/shop';
                              if (href.startsWith('/api/notifications/track/click/')) {
                                const r = await apiFetch<{ redirectUrl: string }>(`${href}?mode=json`).catch(() => ({ redirectUrl: '/shop' }));
                                navigate(r.redirectUrl || '/shop');
                              } else {
                                navigate(href);
                              }
                            }}
                            className="mt-2.5 inline-flex items-center gap-1 font-semibold text-[#111111] underline underline-offset-4 hover:text-zinc-600"
                          >
                            {n.cta_label || 'Explore Now'} <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {tab === 'preferences' && prefs && (
            <div className="space-y-6 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E8E8] pb-4">
                <div>
                  <h2 className="font-serif text-2xl font-semibold text-[#111111]">Notification &amp; Engagement Preferences</h2>
                  <p className="text-zinc-500">Control channels, notification types, wardrobe interests, frequency, and quiet hours.</p>
                </div>
                <button
                  disabled={savingPrefs}
                  onClick={async () => {
                    setSavingPrefs(true);
                    try {
                      await apiFetch('/api/notifications/preferences', {
                        method: 'PUT',
                        body: JSON.stringify({
                          preferences: prefs,
                          interests: { categorySlugs: interestCats, brandSlugs: interestBrands },
                        }),
                      });
                      showToast('Notification preferences saved');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Unable to save preferences', 'error');
                    } finally {
                      setSavingPrefs(false);
                    }
                  }}
                  className="rounded bg-[#111111] px-5 py-2.5 font-semibold uppercase tracking-wider text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {savingPrefs ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>

              {/* Consent Status */}
              <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 flex flex-wrap items-center justify-between gap-4">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={prefs.marketing_consent && !prefs.unsubscribed_all}
                    onChange={(e) =>
                      setPrefs({
                        ...prefs,
                        marketing_consent: e.target.checked,
                        unsubscribed_all: !e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 accent-[#111111]"
                  />
                  <div>
                    <p className="font-semibold text-[#111111]">Marketing Updates &amp; Personalized Style Alerts</p>
                    <p className="text-zinc-600 mt-0.5">
                      Receive curated new arrivals, bag reminders, and seasonal edits. Transactional order updates remain active regardless.
                    </p>
                  </div>
                </label>
                {prefs.marketing_consent && !prefs.unsubscribed_all && (
                  <button
                    type="button"
                    onClick={async () => {
                      const updated = {
                        ...prefs,
                        marketing_consent: false,
                        unsubscribed_all: true,
                        email_enabled: false,
                        push_enabled: false,
                        sms_enabled: false,
                        whatsapp_enabled: false,
                      };
                      setPrefs(updated);
                      await apiFetch('/api/notifications/preferences', {
                        method: 'PUT',
                        body: JSON.stringify({ preferences: updated }),
                      });
                      showToast('Unsubscribed from all marketing notifications');
                    }}
                    className="rounded border border-red-200 bg-white px-3.5 py-2 font-semibold text-red-700 hover:bg-red-50"
                  >
                    Unsubscribe From All Marketing
                  </button>
                )}
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                {/* Channels */}
                <div className="rounded border border-[#E8E8E8] bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#111111]">Notification Channels</h3>
                  {[
                    { key: 'email_enabled', label: 'Email Notifications', sub: user.email },
                    { key: 'in_app_enabled', label: 'In-App Notification Centre', sub: 'Bell icon & Account alerts' },
                    { key: 'sms_enabled', label: 'SMS Alerts (Optional)', sub: 'Stock & private sale dispatches' },
                    { key: 'whatsapp_enabled', label: 'WhatsApp Updates (Optional)', sub: 'Curated drop alerts' },
                  ].map((ch) => (
                    <label key={ch.key} className="flex items-center justify-between border-b border-zinc-100 pb-2.5 cursor-pointer">
                      <div>
                        <p className="font-semibold text-[#111111]">{ch.label}</p>
                        <p className="text-[11px] text-zinc-500">{ch.sub}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(prefs[ch.key as keyof NotificationPrefsState])}
                        onChange={(e) => setPrefs({ ...prefs, [ch.key]: e.target.checked })}
                        className="h-4 w-4 accent-[#111111]"
                      />
                    </label>
                  ))}

                  {/* Web Push Browser Subscription Control */}
                  <div className="pt-1 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#111111]">Web Push Browser Notifications</p>
                      <p className="text-[11px] text-zinc-500">
                        Browser: {getBrowserPushPermission()} · Active devices: {pushSubsCount}
                      </p>
                    </div>
                    {isPushSupported() && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (prefs.push_enabled && pushSubsCount > 0) {
                            await unsubscribeBrowserFromPush();
                            setPrefs({ ...prefs, push_enabled: false });
                            setPushSubsCount(0);
                            showToast('Web Push disabled');
                          } else {
                            const r = await subscribeBrowserToPush();
                            if (r.ok) {
                              setPrefs({ ...prefs, push_enabled: true });
                              setPushSubsCount((c) => Math.max(1, c));
                              showToast('Web Push enabled on this browser');
                            } else {
                              showToast(r.reason || 'Push permission declined', 'error');
                            }
                          }
                        }}
                        className={`rounded px-3 py-1.5 font-semibold ${
                          prefs.push_enabled && pushSubsCount > 0
                            ? 'border border-[#E8E8E8] text-zinc-700 hover:border-red-300'
                            : 'bg-[#111111] text-white'
                        }`}
                      >
                        {prefs.push_enabled && pushSubsCount > 0 ? 'Disable Push' : 'Enable Push'}
                      </button>
                    )}
                  </div>

                  {(prefs.sms_enabled || prefs.whatsapp_enabled) && (
                    <div className="pt-2">
                      <label className="block font-semibold text-zinc-700">SMS / WhatsApp Mobile Number</label>
                      <input
                        type="tel"
                        value={prefs.sms_phone}
                        onChange={(e) => setPrefs({ ...prefs, sms_phone: e.target.value })}
                        placeholder="+91 9820112233"
                        className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                      />
                    </div>
                  )}
                </div>

                {/* Notification Types */}
                <div className="rounded border border-[#E8E8E8] bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#111111]">Notification Topics</h3>
                  {[
                    { key: 'type_new_arrivals', label: 'New Arrivals & Drops' },
                    { key: 'type_weekly_updates', label: 'Weekly Personalized Digest' },
                    { key: 'type_bag_reminders', label: 'Shopping Bag Reminders' },
                    { key: 'type_wishlist', label: 'Wishlist & Back-in-Stock Alerts' },
                    { key: 'type_offers', label: 'Offers, Price Drops & Promotions' },
                    { key: 'type_recommendations', label: 'Personalized Collection Picks' },
                  ].map((tp) => (
                    <label key={tp.key} className="flex items-center justify-between border-b border-zinc-100 pb-2.5 cursor-pointer">
                      <span className="font-medium text-[#111111]">{tp.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(prefs[tp.key as keyof NotificationPrefsState])}
                        onChange={(e) => setPrefs({ ...prefs, [tp.key]: e.target.checked })}
                        className="h-4 w-4 accent-[#111111]"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Frequency, Quiet Hours & Category/Brand Interests */}
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded border border-[#E8E8E8] bg-white p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-[#111111]">Cadence &amp; Quiet Hours</h3>
                  <div>
                    <label className="block font-semibold text-zinc-700">Notification Frequency</label>
                    <select
                      value={prefs.frequency}
                      onChange={(e) =>
                        setPrefs({ ...prefs, frequency: e.target.value as NotificationPrefsState['frequency'] })
                      }
                      className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                    >
                      <option value="weekly">Weekly Curated Updates (Max 1 Digest / Week)</option>
                      <option value="biweekly">Biweekly Highlights</option>
                      <option value="important_only">Important Alerts Only (Bag &amp; Restocks)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700">Quiet Hours Start (24h)</label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={prefs.quiet_hours_start}
                        onChange={(e) => setPrefs({ ...prefs, quiet_hours_start: Number(e.target.value) })}
                        className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2 tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700">Quiet Hours End (24h)</label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={prefs.quiet_hours_end}
                        onChange={(e) => setPrefs({ ...prefs, quiet_hours_end: Number(e.target.value) })}
                        className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2 tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-zinc-700">Timezone</label>
                      <input
                        type="text"
                        value={prefs.timezone}
                        onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}
                        className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-zinc-700">Birthday (Optional)</label>
                      <input
                        type="date"
                        value={prefs.birthday}
                        onChange={(e) => setPrefs({ ...prefs, birthday: e.target.value })}
                        className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded border border-[#E8E8E8] bg-white p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-[#111111]">Men’s Style Interests</h3>
                  <div>
                    <p className="mb-2 font-semibold text-zinc-700">Preferred Categories</p>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((c) => {
                        const active = interestCats.includes(c.slug);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() =>
                              setInterestCats((prev) =>
                                prev.includes(c.slug) ? prev.filter((x) => x !== c.slug) : [...prev, c.slug]
                              )
                            }
                            className={`rounded px-3 py-1.5 font-medium transition-colors ${
                              active ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8] bg-white text-zinc-700 hover:border-[#111111]'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 font-semibold text-zinc-700">Preferred FEXO Labels</p>
                    <div className="flex flex-wrap gap-2">
                      {brands.map((b) => {
                        const active = interestBrands.includes(b.slug);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              setInterestBrands((prev) =>
                                prev.includes(b.slug) ? prev.filter((x) => x !== b.slug) : [...prev, b.slug]
                              )
                            }
                            className={`rounded px-3 py-1.5 font-medium transition-colors ${
                              active ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8] bg-white text-zinc-700 hover:border-[#111111]'
                            }`}
                          >
                            {b.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={saveProfile} className="max-w-lg rounded border border-[#E8E8E8] bg-white p-6 space-y-4 text-xs">
              <h2 className="font-serif text-2xl font-semibold text-[#111111]">Profile Details</h2>
              <div>
                <label className="block font-semibold text-zinc-700">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-zinc-700">Mobile Number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-zinc-700">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  >
                    <option value="Male">Male</option>
                    <option value="">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700">Preferred Size</label>
                  <select
                    value={preferredSize}
                    onChange={(e) => setPreferredSize(e.target.value)}
                    className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  >
                    {['S', 'M', 'L', 'XL', 'XXL'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="rounded bg-[#111111] px-6 py-2.5 font-semibold text-white hover:bg-zinc-800"
              >
                Save Profile
              </button>
            </form>
          )}

          {tab === 'addresses' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-2xl font-semibold text-[#111111]">Saved Addresses</h2>
                <button
                  onClick={() => setShowAddAddr((v) => !v)}
                  className="inline-flex items-center gap-1 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Address
                </button>
              </div>

              {showAddAddr && (
                <form onSubmit={addAddress} className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-5 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <input
                    required
                    placeholder="Full Name"
                    value={addrForm.fullName}
                    onChange={(e) => setAddrForm({ ...addrForm, fullName: e.target.value })}
                    className="rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  />
                  <input
                    required
                    placeholder="10-digit Mobile"
                    value={addrForm.mobile}
                    onChange={(e) => setAddrForm({ ...addrForm, mobile: e.target.value })}
                    className="rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  />
                  <input
                    required
                    placeholder="House / Street Address"
                    value={addrForm.line1}
                    onChange={(e) => setAddrForm({ ...addrForm, line1: e.target.value })}
                    className="sm:col-span-2 rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  />
                  <input
                    required
                    placeholder="City"
                    value={addrForm.city}
                    onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                    className="rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  />
                  <input
                    required
                    placeholder="State"
                    value={addrForm.state}
                    onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                    className="rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  />
                  <input
                    required
                    maxLength={6}
                    placeholder="6-digit PIN Code"
                    value={addrForm.pincode}
                    onChange={(e) => setAddrForm({ ...addrForm, pincode: e.target.value })}
                    className="rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  />
                  <select
                    value={addrForm.label}
                    onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                    className="rounded border border-[#E8E8E8] bg-white px-3 py-2"
                  >
                    <option value="Home">Home</option>
                    <option value="Work">Work</option>
                  </select>
                  <button
                    type="submit"
                    className="sm:col-span-2 rounded bg-[#111111] py-2 font-semibold text-white hover:bg-zinc-800"
                  >
                    Save Address
                  </button>
                </form>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {addresses.map((addr) => (
                  <div key={addr.id} className="rounded border border-[#E8E8E8] bg-white p-4 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#111111]">
                        {addr.full_name} · {addr.label}
                      </span>
                      {addr.is_default === 1 && (
                        <span className="font-semibold text-emerald-700">Default</span>
                      )}
                    </div>
                    <p className="text-zinc-600">{addr.line1}</p>
                    <p className="text-zinc-600">
                      {addr.city}, {addr.state} - {addr.pincode}
                    </p>
                    <p className="text-zinc-500">Mobile: {addr.mobile}</p>
                    <div className="flex gap-4 pt-2">
                      {addr.is_default !== 1 && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/auth/addresses/${addr.id}/default`, { method: 'PATCH' });
                            await loadAccountData();
                          }}
                          className="font-semibold text-[#111111] underline hover:text-zinc-600"
                        >
                          Make Default
                        </button>
                      )}
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/auth/addresses/${addr.id}`, { method: 'DELETE' });
                          await loadAccountData();
                        }}
                        className="inline-flex items-center gap-1 text-zinc-500 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'security' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="rounded border border-[#E8E8E8] bg-white p-6 space-y-3 text-xs">
                <h2 className="flex items-center gap-2 font-serif text-xl font-semibold text-[#111111]">
                  <CreditCard className="h-4 w-4 text-[#111111]" /> Saved Payment Methods
                </h2>
                <p className="text-zinc-600 leading-relaxed">
                  Payments are processed securely through tokenised checkout verification. Raw card numbers and CVVs are never stored on FEXO servers.
                </p>
              </div>

              <form onSubmit={changePassword} className="rounded border border-[#E8E8E8] bg-white p-6 space-y-3 text-xs">
                <h2 className="font-serif text-xl font-semibold text-[#111111]">Change Password</h2>
                <div>
                  <label className="block font-semibold text-zinc-700">Current Password</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-zinc-700">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded bg-[#111111] px-5 py-2 font-semibold text-white hover:bg-zinc-800"
                >
                  Update Password
                </button>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Return / Exchange Modal */}
      {returnOrderId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <form onSubmit={submitReturn} className="w-full max-w-md rounded-lg bg-white p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="font-serif text-2xl font-semibold text-[#111111]">Request Return or Exchange</h3>
            <div>
              <label className="block font-semibold text-zinc-700">Request Type</label>
              <select
                value={returnType}
                onChange={(e) => setReturnType(e.target.value as 'return' | 'exchange')}
                className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
              >
                <option value="exchange">Size / Fit Exchange</option>
                <option value="return">Return for Refund</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-zinc-700">Reason</label>
              <input
                type="text"
                required
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReturnOrderId(null)}
                className="rounded border border-[#E8E8E8] px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button type="submit" className="rounded bg-[#111111] px-4 py-2 font-semibold text-white">
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
};
