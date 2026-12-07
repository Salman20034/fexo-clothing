import React, { useEffect, useState } from 'react';
import { Save, Plus, Trash2, ArrowUp, ArrowDown, RotateCcw, Monitor, Smartphone, Mail, Phone } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import type { CmsFooterConfig, CmsHeaderConfig, CmsNavItem, CmsTheme } from '../../types/store';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

interface Props {
  mode: 'header' | 'navigation' | 'footer' | 'theme';
  onDraftUpdated?: () => void;
}

export const AdminAppearanceNav: React.FC<Props> = ({ mode, onDraftUpdated }) => {
  const { showToast, refreshBootstrap } = useStore();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Header state
  const [headerCfg, setHeaderCfg] = useState<CmsHeaderConfig>({});

  // Navigation state
  const [navMenuId, setNavMenuId] = useState<number>(1);
  const [navItems, setNavItems] = useState<CmsNavItem[]>([]);
  const [newNavItem, setNewNavItem] = useState({ label: '', href: '/shop', parentId: '', columnTitle: '', promoTitle: '', promoImage: '' });

  // Footer state
  const [footerCfg, setFooterCfg] = useState<CmsFooterConfig | null>(null);
  const [newColTitle, setNewColTitle] = useState('');
  const [newLinkMap, setNewLinkMap] = useState<Record<number, { label: string; href: string }>>({});
  const [footerPreviewDevice, setFooterPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Theme state
  const [themeCfg, setThemeCfg] = useState<CmsTheme | null>(null);
  const navSel = useMultiSelect(navItems.map((i) => i.id));

  const load = async () => {
    setLoading(true);
    try {
      if (mode === 'header') {
        const res = await apiFetch<{ headerConfig: CmsHeaderConfig }>('/api/admin/header', { useAdminToken: true });
        setHeaderCfg(res.headerConfig || {});
      } else if (mode === 'navigation') {
        const res = await apiFetch<{ menus: Array<{ id: number; items: CmsNavItem[] }> }>('/api/admin/navigation', { useAdminToken: true });
        const first = res.menus?.[0];
        if (first) {
          setNavMenuId(first.id);
          setNavItems(first.items || []);
        }
      } else if (mode === 'footer') {
        const res = await apiFetch<{ settings: CmsFooterConfig; columns: CmsFooterConfig['columns'] }>('/api/admin/footer', { useAdminToken: true });
        setFooterCfg({
          ...res.settings,
          contact_email: res.settings.contact_email ?? '',
          contact_phone: res.settings.contact_phone ?? '',
          columns: res.columns || [],
        });
      } else if (mode === 'theme') {
        const res = await apiFetch<{ theme: CmsTheme }>('/api/admin/theme', { useAdminToken: true });
        setThemeCfg(res.theme);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load configuration', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    navSel.clear();
    load();
  }, [mode]);

  if (loading) {
    return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;
  }

  // ---------------------------------------------------------------------------
  // 1. HEADER MANAGEMENT
  // ---------------------------------------------------------------------------
  if (mode === 'header') {
    const messages = headerCfg.announcementMessages || [];
    const saveHeader = async () => {
      setSaving(true);
      try {
        await apiFetch('/api/admin/header', { method: 'PUT', useAdminToken: true, body: JSON.stringify(headerCfg) });
        onDraftUpdated?.();
        showToast('Draft header & announcement settings saved');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to save header', 'error');
      } finally {
        setSaving(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Header & Announcement Bar Studio</h2>
            <p className="text-xs text-[#52525B]">Control FEXO logo dimensions, bar colours, search dimensions, sticky mode, icons, and rotating offers.</p>
          </div>
          <button
            disabled={saving}
            onClick={saveHeader}
            className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A]"
          >
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Header Draft'}
          </button>
        </div>

        {/* Live Header Mini Preview */}
        <div className="overflow-hidden rounded-md border border-[#E8E8E8] bg-white">
          {headerCfg.announcementEnabled !== false && (
            <div
              style={{ backgroundColor: headerCfg.announcementBg || '#111111', color: headerCfg.announcementTextColor || '#F5F2EC' }}
              className="px-4 py-2 text-center text-[11px] font-medium"
            >
              {messages[0]?.text || 'Complimentary Shipping Above ₹1,999 · Code: FEXO10'}
            </div>
          )}
          <div
            style={{
              backgroundColor: headerCfg.bgColor || '#FFFFFF',
              color: headerCfg.textColor || '#111111',
              minHeight: `${headerCfg.headerHeight || 72}px`,
            }}
            className="flex items-center justify-between px-6 py-2 border-b border-[#E8E8E8]"
          >
            <img
              src={headerCfg.logoUrl || '/assets/fexo-logo-dark.png'}
              alt="FEXO"
              style={{ width: `${headerCfg.logoWidth || 128}px`, height: 'auto' }}
              className="object-contain"
            />
            <div style={{ fontSize: `${headerCfg.navFontSize || 11.5}px` }} className="hidden md:flex gap-4 font-semibold uppercase tracking-wider">
              <span>NEW ARRIVALS</span>
              <span>CLOTHING</span>
              <span>FOOTWEAR</span>
              <span>ACCESSORIES</span>
              <span>WATCHES</span>
              <span>GROOMING</span>
              <span>SALE</span>
            </div>
            <div className="flex items-center gap-3 text-xs" style={{ color: headerCfg.iconColor || '#111111' }}>
              {headerCfg.showSearch !== false && (
                <span className="rounded border border-[#E8E8E8] bg-[#FAFAFA] px-3 py-1 text-[11px] text-[#52525B]">
                  {headerCfg.searchPlaceholder || 'Search...'}
                </span>
              )}
              {headerCfg.showProfileIcon !== false && <span>Profile</span>}
              {headerCfg.showWishlistIcon !== false && <span>Wishlist</span>}
              {headerCfg.showBagIcon !== false && <span>Bag</span>}
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#111111]">Logo, Layout & Styling</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Logo URL</label>
                <input
                  value={headerCfg.logoUrl || ''}
                  onChange={(e) => setHeaderCfg({ ...headerCfg, logoUrl: e.target.value })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Logo Width (px)</label>
                <input
                  type="number"
                  value={headerCfg.logoWidth ?? 128}
                  onChange={(e) => setHeaderCfg({ ...headerCfg, logoWidth: Number(e.target.value) })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Header Height (px)</label>
                <input
                  type="number"
                  value={headerCfg.headerHeight ?? 72}
                  onChange={(e) => setHeaderCfg({ ...headerCfg, headerHeight: Number(e.target.value) })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Logo Position</label>
                <select
                  value={headerCfg.logoPosition || 'left'}
                  onChange={(e) => setHeaderCfg({ ...headerCfg, logoPosition: e.target.value as 'left' | 'center' })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                >
                  <option value="left">Left Aligned</option>
                  <option value="center">Center Highlight</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Background Colour</label>
                <div className="flex gap-2">
                  <input type="color" value={headerCfg.bgColor || '#FFFFFF'} onChange={(e) => setHeaderCfg({ ...headerCfg, bgColor: e.target.value })} className="h-9 w-10 rounded border border-[#E8E8E8]" />
                  <input value={headerCfg.bgColor || '#FFFFFF'} onChange={(e) => setHeaderCfg({ ...headerCfg, bgColor: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2 font-mono text-xs" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Text & Icon Colour</label>
                <div className="flex gap-2">
                  <input type="color" value={headerCfg.textColor || '#111111'} onChange={(e) => setHeaderCfg({ ...headerCfg, textColor: e.target.value, iconColor: e.target.value })} className="h-9 w-10 rounded border border-[#E8E8E8]" />
                  <input value={headerCfg.textColor || '#111111'} onChange={(e) => setHeaderCfg({ ...headerCfg, textColor: e.target.value, iconColor: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2 font-mono text-xs" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Search Placeholder</label>
                <input
                  value={headerCfg.searchPlaceholder || ''}
                  onChange={(e) => setHeaderCfg({ ...headerCfg, searchPlaceholder: e.target.value })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Nav Font Size (px)</label>
                <input
                  type="number"
                  value={headerCfg.navFontSize ?? 12}
                  onChange={(e) => setHeaderCfg({ ...headerCfg, navFontSize: Number(e.target.value) })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
              {[
                { key: 'stickyHeader', label: 'Sticky Header' },
                { key: 'showSearch', label: 'Show Search Bar' },
                { key: 'showProfileIcon', label: 'Show Account Icon' },
                { key: 'showWishlistIcon', label: 'Show Wishlist Icon' },
                { key: 'showBagIcon', label: 'Show Shopping Bag' },
                { key: 'announcementEnabled', label: 'Enable Top Announcement' },
              ].map((t) => (
                <label key={t.key} className="flex items-center gap-2 rounded border border-[#E8E8E8] p-2.5">
                  <input
                    type="checkbox"
                    checked={headerCfg[t.key as keyof CmsHeaderConfig] !== false}
                    onChange={(e) => setHeaderCfg({ ...headerCfg, [t.key]: e.target.checked })}
                  />
                  {t.label}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111111]">Rotating Announcement Messages</h3>
              <button
                onClick={() =>
                  setHeaderCfg({
                    ...headerCfg,
                    announcementMessages: [...messages, { text: 'New FEXO Seasonal Offer', href: '/shop' }],
                  })
                }
                className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2.5 py-1 text-xs font-semibold hover:bg-[#F5F2EC]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Message
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Strip Bg</label>
                <input type="color" value={headerCfg.announcementBg || '#111111'} onChange={(e) => setHeaderCfg({ ...headerCfg, announcementBg: e.target.value })} className="h-8 w-full rounded border border-[#E8E8E8]" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Strip Text</label>
                <input type="color" value={headerCfg.announcementTextColor || '#F5F2EC'} onChange={(e) => setHeaderCfg({ ...headerCfg, announcementTextColor: e.target.value })} className="h-8 w-full rounded border border-[#E8E8E8]" />
              </div>
            </div>
            <div className="space-y-2.5">
              {messages.map((m, idx) => (
                <div key={idx} className="grid gap-2 rounded border border-[#E8E8E8] p-2.5 sm:grid-cols-12">
                  <input
                    value={m.text}
                    onChange={(e) => {
                      const next = [...messages];
                      next[idx] = { ...next[idx], text: e.target.value };
                      setHeaderCfg({ ...headerCfg, announcementMessages: next });
                    }}
                    className="h-8 rounded border border-[#E8E8E8] px-2 text-xs sm:col-span-7"
                    placeholder="Announcement text"
                  />
                  <input
                    value={m.href}
                    onChange={(e) => {
                      const next = [...messages];
                      next[idx] = { ...next[idx], href: e.target.value };
                      setHeaderCfg({ ...headerCfg, announcementMessages: next });
                    }}
                    className="h-8 rounded border border-[#E8E8E8] px-2 text-xs sm:col-span-4"
                    placeholder="/shop"
                  />
                  <button
                    onClick={() =>
                      setHeaderCfg({
                        ...headerCfg,
                        announcementMessages: messages.filter((_, i) => i !== idx),
                      })
                    }
                    className="flex items-center justify-center rounded border border-red-200 text-red-600 hover:bg-red-50 sm:col-span-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. NAVIGATION & MEGA MENU MANAGEMENT
  // ---------------------------------------------------------------------------
  if (mode === 'navigation') {
    const topItems = navItems.filter((i) => !i.parent_id);

    const addItem = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newNavItem.label.trim()) return;
      try {
        await apiFetch('/api/admin/navigation/items', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify({
            menuId: navMenuId,
            parentId: newNavItem.parentId ? Number(newNavItem.parentId) : null,
            columnTitle: newNavItem.columnTitle,
            label: newNavItem.label,
            href: newNavItem.href,
            promoTitle: newNavItem.promoTitle,
            promoImage: newNavItem.promoImage,
            enabled: true,
          }),
        });
        setNewNavItem({ label: '', href: '/shop', parentId: '', columnTitle: '', promoTitle: '', promoImage: '' });
        await load();
        onDraftUpdated?.();
        showToast('Navigation item added');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Add failed', 'error');
      }
    };

    const saveItem = async (item: CmsNavItem) => {
      try {
        await apiFetch(`/api/admin/navigation/items/${item.id}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify({
            label: item.label,
            href: item.href,
            columnTitle: item.column_title,
            promoTitle: item.promo_title,
            promoCaption: item.promo_caption,
            promoImage: item.promo_image,
            promoHref: item.promo_href,
            enabled: Boolean(item.enabled),
          }),
        });
        onDraftUpdated?.();
        showToast(`Updated "${item.label}"`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Update failed', 'error');
      }
    };

    const moveTopItem = async (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= topItems.length) return;
      const copy = [...topItems];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      await apiFetch('/api/admin/navigation/reorder', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ orderedIds: copy.map((c) => c.id) }),
      });
      await load();
      onDraftUpdated?.();
    };

    const deleteItem = async (id: number) => {
      await apiFetch(`/api/admin/navigation/items/${id}`, { method: 'DELETE', useAdminToken: true });
      await load();
      onDraftUpdated?.();
      showToast('Menu item deleted', 'info');
    };

    return (
      <div className="space-y-6">
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Navigation & Mega Menu Builder</h2>
          <p className="mt-1 text-xs text-[#52525B]">Add unlimited top-level menus, mega-menu sub-links grouped by column, promo cards, and control live order.</p>

          <form onSubmit={addItem} className="mt-4 grid gap-2.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-4 sm:grid-cols-6">
            <input
              value={newNavItem.label}
              onChange={(e) => setNewNavItem({ ...newNavItem, label: e.target.value })}
              placeholder="Menu Label (e.g. ATELIER)"
              className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs"
              required
            />
            <input
              value={newNavItem.href}
              onChange={(e) => setNewNavItem({ ...newNavItem, href: e.target.value })}
              placeholder="Target URL (/shop/clothing)"
              className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs"
            />
            <select
              value={newNavItem.parentId}
              onChange={(e) => setNewNavItem({ ...newNavItem, parentId: e.target.value })}
              className="h-9 rounded border border-[#E8E8E8] bg-white px-2 text-xs"
            >
              <option value="">Top-Level Menu</option>
              {topItems.map((t) => (
                <option key={t.id} value={t.id}>
                  Submenu of {t.label}
                </option>
              ))}
            </select>
            <input
              value={newNavItem.columnTitle}
              onChange={(e) => setNewNavItem({ ...newNavItem, columnTitle: e.target.value })}
              placeholder="Column Title (if submenu)"
              className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs"
            />
            <input
              value={newNavItem.promoTitle}
              onChange={(e) => setNewNavItem({ ...newNavItem, promoTitle: e.target.value })}
              placeholder="Mega-Menu Promo Title"
              className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs"
            />
            <button type="submit" className="h-9 rounded bg-[#111111] px-4 text-xs font-semibold text-white">
              + Add Item
            </button>
          </form>
        </div>

        <AdminSelectionBar
          totalCount={navItems.length}
          selectedCount={navSel.selectedIds.length}
          allSelected={navSel.allSelected}
          onToggleAll={navSel.toggleAll}
          onClear={navSel.clear}
        >
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/navigation/items/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: navSel.selectedIds, action: 'enable' }),
              });
              navSel.clear();
              await load();
              onDraftUpdated?.();
              showToast('Enabled selected menu items');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Enable
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/navigation/items/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: navSel.selectedIds, action: 'disable' }),
              });
              navSel.clear();
              await load();
              onDraftUpdated?.();
              showToast('Disabled selected menu items', 'info');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Disable
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete ${navSel.selectedIds.length} selected navigation item(s)?`)) return;
              await apiFetch('/api/admin/navigation/items/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: navSel.selectedIds, action: 'delete' }),
              });
              navSel.clear();
              await load();
              onDraftUpdated?.();
              showToast('Deleted selected navigation items', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="space-y-4">
          {topItems.map((top, idx) => {
            const children = navItems.filter((c) => c.parent_id === top.id);
            return (
              <div key={top.id} className="rounded-md border border-[#E8E8E8] bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" checked={navSel.selectedIds.includes(top.id)} onChange={() => navSel.toggleOne(top.id)} />
                  <button onClick={() => moveTopItem(idx, -1)} disabled={idx === 0} className="rounded border border-[#E8E8E8] p-1.5 disabled:opacity-30">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button onClick={() => moveTopItem(idx, 1)} disabled={idx === topItems.length - 1} className="rounded border border-[#E8E8E8] p-1.5 disabled:opacity-30">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <input
                    value={top.label}
                    onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === top.id ? { ...x, label: e.target.value } : x)))}
                    className="h-8 w-40 rounded border border-[#E8E8E8] px-2.5 text-xs font-bold uppercase"
                  />
                  <input
                    value={top.href}
                    onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === top.id ? { ...x, href: e.target.value } : x)))}
                    className="h-8 w-44 rounded border border-[#E8E8E8] px-2.5 font-mono text-xs"
                  />
                  <input
                    value={top.promo_title}
                    onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === top.id ? { ...x, promo_title: e.target.value } : x)))}
                    placeholder="Mega Promo Title"
                    className="h-8 flex-1 rounded border border-[#E8E8E8] px-2.5 text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={Boolean(top.enabled)}
                      onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === top.id ? { ...x, enabled: e.target.checked ? 1 : 0 } : x)))}
                    />
                    Enabled
                  </label>
                  <button onClick={() => saveItem(top)} className="rounded bg-[#111111] px-3 py-1.5 text-xs font-semibold text-white">
                    Save
                  </button>
                  <button onClick={() => deleteItem(top.id)} className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {children.length > 0 && (
                  <div className="ml-6 grid gap-2 border-l-2 border-[#E8E8E8] pl-4 md:grid-cols-2">
                    {children.map((ch) => (
                      <div key={ch.id} className="flex items-center gap-1.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-2">
                        <input type="checkbox" checked={navSel.selectedIds.includes(ch.id)} onChange={() => navSel.toggleOne(ch.id)} />
                        <input
                          value={ch.column_title}
                          onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === ch.id ? { ...x, column_title: e.target.value } : x)))}
                          placeholder="Column"
                          className="h-7 w-24 rounded border border-[#E8E8E8] bg-white px-2 text-[11px]"
                        />
                        <input
                          value={ch.label}
                          onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === ch.id ? { ...x, label: e.target.value } : x)))}
                          className="h-7 flex-1 rounded border border-[#E8E8E8] bg-white px-2 text-xs"
                        />
                        <input
                          value={ch.href}
                          onChange={(e) => setNavItems((prev) => prev.map((x) => (x.id === ch.id ? { ...x, href: e.target.value } : x)))}
                          className="h-7 w-28 rounded border border-[#E8E8E8] bg-white px-2 font-mono text-[11px]"
                        />
                        <button onClick={() => saveItem(ch)} className="rounded bg-[#111111] px-2 py-1 text-[11px] text-white">
                          Save
                        </button>
                        <button onClick={() => deleteItem(ch.id)} className="rounded p-1 text-red-600 hover:bg-red-50">
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. FOOTER MANAGEMENT (VISUAL BUILDER)
  // ---------------------------------------------------------------------------
  if (mode === 'footer' && footerCfg) {
    const saveFooter = async () => {
      const emailTrimmed = (footerCfg.contact_email || '').trim();
      const phoneTrimmed = (footerCfg.contact_phone || '').trim();
      if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
        showToast('Please enter a valid contact email address.', 'error');
        return;
      }
      if (phoneTrimmed && (!/^[+\d][\d\s().-]{4,24}$/.test(phoneTrimmed) || phoneTrimmed.replace(/\D/g, '').length < 5)) {
        showToast('Please enter a valid contact phone number (at least 5 digits).', 'error');
        return;
      }
      setSaving(true);
      try {
        await apiFetch('/api/admin/footer', {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify({
            ...footerCfg,
            contact_email: emailTrimmed,
            contact_phone: phoneTrimmed,
          }),
        });
        await refreshBootstrap();
        onDraftUpdated?.();
        showToast('Saved footer draft & synced Website Settings contact details');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Footer save failed', 'error');
      } finally {
        setSaving(false);
      }
    };

    const addColumn = async () => {
      if (!newColTitle.trim()) return;
      await apiFetch('/api/admin/footer/columns', { method: 'POST', useAdminToken: true, body: JSON.stringify({ title: newColTitle }) });
      setNewColTitle('');
      await load();
      onDraftUpdated?.();
      showToast('Footer column created');
    };

    const addLink = async (columnId: number) => {
      const entry = newLinkMap[columnId];
      if (!entry?.label?.trim()) return;
      await apiFetch('/api/admin/footer/links', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ columnId, label: entry.label, href: entry.href || '/' }),
      });
      setNewLinkMap({ ...newLinkMap, [columnId]: { label: '', href: '/' } });
      await load();
      onDraftUpdated?.();
    };

    const moveFooterLink = async (colIdx: number, linkIdx: number, dir: -1 | 1) => {
      const col = footerCfg.columns[colIdx];
      const target = linkIdx + dir;
      if (target < 0 || target >= col.links.length) return;
      const copy = [...col.links];
      const [moved] = copy.splice(linkIdx, 1);
      copy.splice(target, 0, moved);
      await apiFetch('/api/admin/footer/links/reorder', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ orderedIds: copy.map((l) => l.id) }),
      });
      await load();
      onDraftUpdated?.();
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Visual Footer Builder</h2>
            <p className="text-xs text-[#52525B]">Manage FEXO footer branding, columns, links, social handles, newsletter copy, payments, and currency controls.</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFooterPreviewDevice(footerPreviewDevice === 'desktop' ? 'mobile' : 'desktop')}
              className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-3 py-2 text-xs font-semibold"
            >
              {footerPreviewDevice === 'desktop' ? <Smartphone className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />}
              {footerPreviewDevice === 'desktop' ? 'Mobile Preview' : 'Desktop Preview'}
            </button>
            <button
              disabled={saving}
              onClick={saveFooter}
              className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white"
            >
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Footer Draft'}
            </button>
          </div>
        </div>

        {/* Live Footer Preview */}
        <div className="flex justify-center rounded-md border border-[#E8E8E8] bg-[#F5F2EC] p-4">
          <div
            style={{
              width: footerPreviewDevice === 'desktop' ? '100%' : '390px',
              backgroundColor: footerCfg.bg_color,
              color: footerCfg.text_color,
              fontFamily: footerCfg.font_family,
            }}
            className="rounded p-6 transition-all"
          >
            <div className={`grid gap-6 ${footerPreviewDevice === 'mobile' ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
              <div className="lg:col-span-4 space-y-2">
                <img src={footerCfg.logo_url} alt="FEXO" style={{ width: `${footerCfg.logo_width || 136}px` }} className="h-auto object-contain" />
                <p className="text-xs opacity-90">{footerCfg.brand_tagline}</p>
                <p className="text-[11px] opacity-70">{footerCfg.brand_description}</p>
                {(footerCfg.contact_email || footerCfg.contact_phone) && (
                  <div className="space-y-1.5 pt-2 text-[11px]">
                    {footerCfg.contact_email && (
                      <div className="flex items-center gap-2 opacity-90">
                        <Mail className="h-3 w-3 shrink-0" style={{ color: footerCfg.accent_color }} />
                        <span>{footerCfg.contact_email}</span>
                      </div>
                    )}
                    {footerCfg.contact_phone && (
                      <div className="flex items-center gap-2 opacity-90 tabular-nums">
                        <Phone className="h-3 w-3 shrink-0" style={{ color: footerCfg.accent_color }} />
                        <span>{footerCfg.contact_phone}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className={`lg:col-span-8 grid gap-4 ${footerPreviewDevice === 'mobile' ? 'grid-cols-2' : 'grid-cols-4'}`}>
                {footerCfg.columns.map((c) => (
                  <div key={c.id}>
                    <p style={{ color: footerCfg.accent_color }} className="mb-2 text-[11px] font-bold uppercase tracking-wider">
                      {c.title}
                    </p>
                    <ul className="space-y-1 text-xs opacity-80">
                      {c.links.map((l) => (
                        <li key={l.id}>{l.label}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-[11px] opacity-75">
              <span>© {footerCfg.copyright_year} {footerCfg.copyright_text}</span>
              {Boolean(footerCfg.show_payment_icons) && <span>{footerCfg.paymentMethods.join(' · ')}</span>}
            </div>
          </div>
        </div>

        {/* Branding, Newsletter, Colours & Copyright */}
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#111111]">Brand Identity, Colours & Legal</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Footer Logo URL</label>
                <input value={footerCfg.logo_url} onChange={(e) => setFooterCfg({ ...footerCfg, logo_url: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Logo Width (px)</label>
                <input type="number" value={footerCfg.logo_width} onChange={(e) => setFooterCfg({ ...footerCfg, logo_width: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Brand Tagline</label>
                <input value={footerCfg.brand_tagline} onChange={(e) => setFooterCfg({ ...footerCfg, brand_tagline: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Brand Description</label>
                <textarea rows={2} value={footerCfg.brand_description} onChange={(e) => setFooterCfg({ ...footerCfg, brand_description: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-2.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Contact Email</label>
                <input
                  type="email"
                  placeholder="concierge@fexo.com"
                  value={footerCfg.contact_email || ''}
                  onChange={(e) => setFooterCfg({ ...footerCfg, contact_email: e.target.value })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Contact Phone</label>
                <input
                  type="tel"
                  placeholder="+91 22 4890 1122"
                  value={footerCfg.contact_phone || ''}
                  onChange={(e) => setFooterCfg({ ...footerCfg, contact_phone: e.target.value })}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs"
                />
              </div>
              <p className="sm:col-span-2 text-[11px] text-[#71717A]">
                Contact email and phone stay synchronized with Website Settings and appear on the Footer &amp; Contact Us page once published.
              </p>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Background</label>
                <input type="color" value={footerCfg.bg_color} onChange={(e) => setFooterCfg({ ...footerCfg, bg_color: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8]" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Accent Colour</label>
                <input type="color" value={footerCfg.accent_color} onChange={(e) => setFooterCfg({ ...footerCfg, accent_color: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8]" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Copyright Text</label>
                <input value={footerCfg.copyright_text} onChange={(e) => setFooterCfg({ ...footerCfg, copyright_text: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Copyright Year</label>
                <input value={footerCfg.copyright_year} onChange={(e) => setFooterCfg({ ...footerCfg, copyright_year: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs" />
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#111111]">Newsletter, Payments & Social Links</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs sm:col-span-2">
                <input
                  type="checkbox"
                  checked={Boolean(footerCfg.newsletter_enabled)}
                  onChange={(e) => setFooterCfg({ ...footerCfg, newsletter_enabled: e.target.checked ? 1 : 0 })}
                />
                Enable Footer Newsletter Form
              </label>
              <input value={footerCfg.newsletter_heading} onChange={(e) => setFooterCfg({ ...footerCfg, newsletter_heading: e.target.value })} placeholder="Newsletter heading" className="h-9 rounded border border-[#E8E8E8] px-2.5 text-xs" />
              <input value={footerCfg.newsletter_button_text} onChange={(e) => setFooterCfg({ ...footerCfg, newsletter_button_text: e.target.value })} placeholder="Button text" className="h-9 rounded border border-[#E8E8E8] px-2.5 text-xs" />
              <input value={footerCfg.default_country} onChange={(e) => setFooterCfg({ ...footerCfg, default_country: e.target.value })} placeholder="Default Country" className="h-9 rounded border border-[#E8E8E8] px-2.5 text-xs" />
              <input value={footerCfg.default_currency} onChange={(e) => setFooterCfg({ ...footerCfg, default_currency: e.target.value })} placeholder="Default Currency" className="h-9 rounded border border-[#E8E8E8] px-2.5 text-xs" />
            </div>

            <div className="space-y-2 pt-2">
              <p className="text-[11px] font-semibold uppercase text-[#52525B]">Social Media Handles</p>
              {footerCfg.socialLinks.map((s, idx) => (
                <div key={s.platform} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <label className="col-span-3 flex items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      checked={s.enabled}
                      onChange={(e) => {
                        const next = [...footerCfg.socialLinks];
                        next[idx] = { ...next[idx], enabled: e.target.checked };
                        setFooterCfg({ ...footerCfg, socialLinks: next });
                      }}
                    />
                    {s.platform}
                  </label>
                  <input
                    value={s.handle}
                    onChange={(e) => {
                      const next = [...footerCfg.socialLinks];
                      next[idx] = { ...next[idx], handle: e.target.value };
                      setFooterCfg({ ...footerCfg, socialLinks: next });
                    }}
                    className="col-span-4 h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                  />
                  <input
                    value={s.url}
                    onChange={(e) => {
                      const next = [...footerCfg.socialLinks];
                      next[idx] = { ...next[idx], url: e.target.value };
                      setFooterCfg({ ...footerCfg, socialLinks: next });
                    }}
                    className="col-span-5 h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Columns & Reorderable Links */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#111111]">Footer Navigation Columns & Links</h3>
            <div className="flex gap-2">
              <input value={newColTitle} onChange={(e) => setNewColTitle(e.target.value)} placeholder="New column title" className="h-8 rounded border border-[#E8E8E8] px-2.5 text-xs" />
              <button onClick={addColumn} className="h-8 rounded bg-[#111111] px-3 text-xs font-semibold text-white">
                + Add Column
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {footerCfg.columns.map((col, colIdx) => (
              <div key={col.id} className="rounded border border-[#E8E8E8] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={col.title}
                    onChange={(e) =>
                      setFooterCfg({
                        ...footerCfg,
                        columns: footerCfg.columns.map((c) => (c.id === col.id ? { ...c, title: e.target.value } : c)),
                      })
                    }
                    className="h-8 flex-1 rounded border border-[#E8E8E8] px-2 text-xs font-bold uppercase"
                  />
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/footer/columns/${col.id}`, {
                        method: 'PUT',
                        useAdminToken: true,
                        body: JSON.stringify({ title: col.title, enabled: Boolean(col.enabled) }),
                      });
                      showToast('Column renamed');
                    }}
                    className="rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold"
                  >
                    Save
                  </button>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/footer/columns/${col.id}`, { method: 'DELETE', useAdminToken: true });
                      await load();
                    }}
                    className="rounded p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {col.links.map((lk, lIdx) => (
                    <div key={lk.id} className="flex items-center gap-1.5 text-xs">
                      <button onClick={() => moveFooterLink(colIdx, lIdx, -1)} disabled={lIdx === 0} className="rounded p-1 hover:bg-[#F5F2EC] disabled:opacity-30">
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button onClick={() => moveFooterLink(colIdx, lIdx, 1)} disabled={lIdx === col.links.length - 1} className="rounded p-1 hover:bg-[#F5F2EC] disabled:opacity-30">
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <span className="flex-1 truncate font-medium text-[#111111]">{lk.label}</span>
                      <span className="font-mono text-[11px] text-[#52525B]">{lk.href}</span>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/footer/links/${lk.id}`, { method: 'DELETE', useAdminToken: true });
                          await load();
                        }}
                        className="rounded p-1 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex gap-1.5 border-t border-[#F0F0F0] pt-2">
                  <input
                    value={newLinkMap[col.id]?.label || ''}
                    onChange={(e) => setNewLinkMap({ ...newLinkMap, [col.id]: { label: e.target.value, href: newLinkMap[col.id]?.href || '/' } })}
                    placeholder="Link label"
                    className="h-8 flex-1 rounded border border-[#E8E8E8] px-2 text-xs"
                  />
                  <input
                    value={newLinkMap[col.id]?.href || ''}
                    onChange={(e) => setNewLinkMap({ ...newLinkMap, [col.id]: { label: newLinkMap[col.id]?.label || '', href: e.target.value } })}
                    placeholder="/page/..."
                    className="h-8 w-28 rounded border border-[#E8E8E8] px-2 text-xs"
                  />
                  <button onClick={() => addLink(col.id)} className="h-8 rounded bg-[#111111] px-2.5 text-xs font-semibold text-white">
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. THEME & BRANDING STUDIO
  // ---------------------------------------------------------------------------
  if (mode === 'theme' && themeCfg) {
    const saveTheme = async () => {
      setSaving(true);
      try {
        await apiFetch('/api/admin/theme', { method: 'PUT', useAdminToken: true, body: JSON.stringify(themeCfg) });
        onDraftUpdated?.();
        showToast('Draft theme & brand design tokens saved');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Theme save failed', 'error');
      } finally {
        setSaving(false);
      }
    };

    const resetTheme = async () => {
      await apiFetch('/api/admin/theme/reset', { method: 'POST', useAdminToken: true, body: JSON.stringify({}) });
      await load();
      onDraftUpdated?.();
      showToast('Draft theme reset to official FEXO defaults', 'info');
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Theme, Typography & Brand Identity</h2>
            <p className="text-xs text-[#52525B]">Configure FEXO logos, colour system, font families, container spacing, and radius tokens.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={resetTheme} className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-3.5 py-2 text-xs font-semibold hover:bg-[#F5F2EC]">
              <RotateCcw className="h-3.5 w-3.5" /> Reset to Default
            </button>
            <button disabled={saving} onClick={saveTheme} className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white">
              <Save className="h-3.5 w-3.5" /> Save Theme Draft
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#111111]">Brand Assets & Identity</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Brand Name</label>
                <input value={themeCfg.brandName} onChange={(e) => setThemeCfg({ ...themeCfg, brandName: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Favicon URL</label>
                <input value={themeCfg.faviconUrl} onChange={(e) => setThemeCfg({ ...themeCfg, faviconUrl: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Light-Bg Logo URL</label>
                <input value={themeCfg.logoUrl} onChange={(e) => setThemeCfg({ ...themeCfg, logoUrl: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Dark-Bg Logo URL</label>
                <input value={themeCfg.logoDarkUrl} onChange={(e) => setThemeCfg({ ...themeCfg, logoDarkUrl: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Tagline</label>
                <input value={themeCfg.tagline} onChange={(e) => setThemeCfg({ ...themeCfg, tagline: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs" />
              </div>
            </div>

            <h3 className="pt-2 text-sm font-bold text-[#111111]">Colour Tokens</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {Object.entries(themeCfg.colours || {}).map(([k, val]) => (
                <div key={k}>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-[#52525B]">{k}</label>
                  <div className="flex gap-1.5">
                    <input
                      type="color"
                      value={String(val).startsWith('#') ? String(val) : '#111111'}
                      onChange={(e) => setThemeCfg({ ...themeCfg, colours: { ...themeCfg.colours, [k]: e.target.value } })}
                      className="h-8 w-8 rounded border border-[#E8E8E8]"
                    />
                    <input
                      value={String(val)}
                      onChange={(e) => setThemeCfg({ ...themeCfg, colours: { ...themeCfg.colours, [k]: e.target.value } })}
                      className="h-8 w-full rounded border border-[#E8E8E8] px-2 font-mono text-[11px]"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="text-sm font-bold text-[#111111]">Typography & Layout Scale</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(themeCfg.typography || {}).map(([k, val]) => (
                <div key={k}>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-[#52525B]">{k}</label>
                  <input
                    value={String(val)}
                    onChange={(e) => setThemeCfg({ ...themeCfg, typography: { ...themeCfg.typography, [k]: e.target.value } })}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs"
                  />
                </div>
              ))}
              {Object.entries(themeCfg.layout || {}).map(([k, val]) => (
                <div key={k}>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-[#52525B]">{k}</label>
                  <input
                    value={String(val)}
                    onChange={(e) => setThemeCfg({ ...themeCfg, layout: { ...themeCfg.layout, [k]: e.target.value } })}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-2.5 text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Live Swatch Preview */}
            <div
              style={{
                backgroundColor: themeCfg.colours.background || '#FFFFFF',
                color: themeCfg.colours.text || '#111111',
                borderColor: themeCfg.colours.border || '#E8E8E8',
                fontFamily: themeCfg.typography.bodyFont || 'Plus Jakarta Sans',
              }}
              className="rounded border p-5 space-y-2"
            >
              <p style={{ fontFamily: themeCfg.typography.headingFont || 'Cormorant Garamond' }} className="text-2xl font-semibold">
                {themeCfg.brandName} Editorial Specimen
              </p>
              <p style={{ color: themeCfg.colours.mutedText || '#52525B' }} className="text-xs">
                {themeCfg.tagline}
              </p>
              <button
                style={{
                  backgroundColor: themeCfg.colours.buttonBg || '#111111',
                  color: themeCfg.colours.buttonText || '#FFFFFF',
                  borderRadius: themeCfg.layout.buttonRadius || '4px',
                }}
                className="px-4 py-2 text-xs font-semibold"
              >
                Shop Collection
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
