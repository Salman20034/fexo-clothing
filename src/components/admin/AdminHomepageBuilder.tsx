import React, { useEffect, useState } from 'react';
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  Plus,
  Save,
  Image as ImageIcon,
  Calendar,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import type { Banner, CmsHomepageSection } from '../../types/store';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

const SECTION_TYPE_META: Array<{ type: string; label: string; defaultTitle: string; defaultConfig: Record<string, unknown> }> = [
  { type: 'announcement', label: 'Announcement Strip', defaultTitle: 'Top Announcement Strip', defaultConfig: { text: 'NEW SEASON: FEXO MEN 2026 — CODE FEXO10', href: '/shop/new-arrivals', bgColor: '#111111', textColor: '#F5F2EC' } },
  { type: 'hero_banner', label: 'Hero Banner', defaultTitle: 'Primary Editorial Hero', defaultConfig: { useHeroSlides: true, bannerHeight: '640px', overlayOpacity: 60, textAlign: 'left', eyebrow: 'FEXO — NEW SEASON 2026', heading: 'DRESS BEYOND ORDINARY.', subheading: "FEXO – Redefining Modern Men's Style.", primaryCtaText: 'SHOP MEN', primaryCtaHref: '/shop/clothing', secondaryCtaText: 'EXPLORE COLLECTION', secondaryCtaHref: '/shop/collections', desktopImage: '/src/assets/images/hero_menswear_formal_1796562232143.jpg' } },
  { type: 'shop_by_category', label: 'Shop by Category Grid', defaultTitle: 'Shop by Category', defaultConfig: { heading: 'Shop by Category', subheading: 'Six pillars of the modern gentleman wardrobe', columns: 6 } },
  { type: 'category_showcase', label: 'Category Product Showcase', defaultTitle: 'Category Showcase', defaultConfig: { eyebrow: 'Curated Edit', heading: "Men's Clothing Edit", subheading: 'Tailored shirts, knit polos, and relaxed denim', categorySlug: 'clothing', productCount: 4, viewAllLabel: 'Shop Clothing', viewAllHref: '/shop/clothing' } },
  { type: 'featured_products', label: 'Featured Products', defaultTitle: 'Trending Now', defaultConfig: { heading: 'Trending in Menswear', subheading: 'Most-coveted styles across FEXO', productCount: 8, mode: 'tabbed' } },
  { type: 'promotional_banners', label: 'Promotional Banners', defaultTitle: 'Editorial Spotlight Banners', defaultConfig: { heading: 'Editorial Highlights', layout: '2-column' } },
  { type: 'brand_collections', label: 'Brand & House Collections', defaultTitle: 'House Collections & Labels', defaultConfig: { heading: 'Curated Collections & Labels', subheading: 'Signature capsules designed in-house' } },
  { type: 'trending_products', label: 'Trending Products', defaultTitle: 'Trending Now', defaultConfig: { heading: 'Trending Now', subheading: 'Most-coveted styles across FEXO', productCount: 8 } },
  { type: 'new_arrivals', label: 'New Arrivals', defaultTitle: 'New Arrivals', defaultConfig: { heading: 'Fresh Arrivals', subheading: 'Just landed in our latest drop', productCount: 4 } },
  { type: 'best_sellers', label: 'Best Sellers', defaultTitle: 'Best Sellers', defaultConfig: { heading: 'Signature Best Sellers', subheading: 'Wardrobe icons loved by FEXO members', productCount: 8 } },
  { type: 'promotional_offers', label: 'Promotional Offers & Coupons', defaultTitle: 'Member Offers & Privileges', defaultConfig: { heading: 'Exclusive Privileges & Offers', accentColor: '#C9BBA8' } },
  { type: 'newsletter', label: 'Newsletter Capture', defaultTitle: 'FEXO Dispatch Newsletter', defaultConfig: { eyebrow: "FEXO — Redefining Modern Men's Style.", heading: 'JOIN THE FEXO DISPATCH', description: 'Early access to capsule drops, private previews, and editorial notes.', buttonText: 'Subscribe' } },
  { type: 'custom_html', label: 'Custom HTML Content Block', defaultTitle: 'Custom Editorial Block', defaultConfig: { html: '<div class="max-w-[1440px] mx-auto px-6 py-10 bg-[#F5F2EC] rounded-md text-center"><h3 class="font-serif text-2xl font-semibold text-[#111111]">Crafted With Purpose</h3><p class="mt-2 text-sm text-[#52525B]">Small-batch natural textiles tailored for modern longevity.</p></div>' } },
];

export const AdminHomepageBuilder: React.FC<{ onDraftUpdated?: () => void }> = ({ onDraftUpdated }) => {
  const { showToast } = useStore();
  const [sections, setSections] = useState<CmsHomepageSection[]>([]);
  const [banners, setBanners] = useState<Array<Banner & { mobile_image_url?: string; text_align?: string; overlay_opacity?: number; banner_height?: string; starts_at?: string; ends_at?: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [newSectionType, setNewSectionType] = useState<string>('custom_html');
  const [newSectionTitle, setNewSectionTitle] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Banner creation modal state
  const [newBanner, setNewBanner] = useState({
    title: '',
    subtitle: '',
    ctaLabel: 'Shop Now',
    ctaHref: '/shop',
    imageUrl: '',
    slotType: 'hero',
  });

  const secSel = useMultiSelect(sections.map((s) => s.id));
  const bannerSel = useMultiSelect(banners.map((b) => b.id));

  const load = async () => {
    setLoading(true);
    try {
      const [secRes, promoRes] = await Promise.all([
        apiFetch<{ sections: CmsHomepageSection[] }>('/api/admin/homepage/sections?status=draft', { useAdminToken: true }),
        apiFetch<{ banners: Banner[] }>('/api/admin/promotions', { useAdminToken: true }),
      ]);
      setSections(secRes.sections);
      setBanners(promoRes.banners);
      if (secRes.sections.length > 0 && !selectedId) {
        setSelectedId(secRes.sections[0].id);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load homepage sections', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectedSection = sections.find((s) => s.id === selectedId) || null;

  const updateLocalSection = (id: number, patch: Partial<CmsHomepageSection>) => {
    setSections((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const persistReorder = async (nextList: CmsHomepageSection[]) => {
    setSections(nextList);
    try {
      await apiFetch('/api/admin/homepage/sections/reorder', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ orderedIds: nextList.map((s) => s.id) }),
      });
      onDraftUpdated?.();
      showToast('Homepage section order saved to draft');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Reorder failed', 'error');
    }
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    persistReorder(copy);
  };

  const handleDrop = (dropIdx: number) => {
    if (dragIdx === null || dragIdx === dropIdx) {
      setDragIdx(null);
      return;
    }
    const copy = [...sections];
    const [moved] = copy.splice(dragIdx, 1);
    copy.splice(dropIdx, 0, moved);
    setDragIdx(null);
    persistReorder(copy);
  };

  const handleAddSection = async () => {
    const meta = SECTION_TYPE_META.find((m) => m.type === newSectionType) || SECTION_TYPE_META[0];
    try {
      const res = await apiFetch<{ id: number }>('/api/admin/homepage/sections', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          sectionType: meta.type,
          title: newSectionTitle.trim() || meta.defaultTitle,
          config: meta.defaultConfig,
          visible: true,
        }),
      });
      setNewSectionTitle('');
      await load();
      setSelectedId(res.id);
      onDraftUpdated?.();
      showToast('Section added to homepage draft');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add section', 'error');
    }
  };

  const handleSaveSection = async (sec: CmsHomepageSection) => {
    setSaving(true);
    try {
      await apiFetch(`/api/admin/homepage/sections/${sec.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          title: sec.title,
          config: sec.config,
          visible: Boolean(sec.visible),
          scheduledAt: sec.scheduled_at || '',
        }),
      });
      onDraftUpdated?.();
      showToast(`Saved draft section "${sec.title}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVisible = async (sec: CmsHomepageSection) => {
    const nextVis = sec.visible ? 0 : 1;
    updateLocalSection(sec.id, { visible: nextVis });
    try {
      await apiFetch(`/api/admin/homepage/sections/${sec.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ title: sec.title, config: sec.config, visible: Boolean(nextVis), scheduledAt: sec.scheduled_at }),
      });
      onDraftUpdated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Toggle failed', 'error');
    }
  };

  const handleDuplicate = async (id: number) => {
    try {
      const res = await apiFetch<{ id: number }>(`/api/admin/homepage/sections/${id}/duplicate`, {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({}),
      });
      await load();
      setSelectedId(res.id);
      onDraftUpdated?.();
      showToast('Section duplicated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Duplicate failed', 'error');
    }
  };

  const handleDeleteSection = async (id: number) => {
    try {
      await apiFetch(`/api/admin/homepage/sections/${id}`, { method: 'DELETE', useAdminToken: true });
      if (selectedId === id) setSelectedId(null);
      await load();
      onDraftUpdated?.();
      showToast('Section removed from draft', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleCreateBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBanner.title.trim()) return;
    try {
      await apiFetch('/api/admin/banners', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify(newBanner),
      });
      setNewBanner({ title: '', subtitle: '', ctaLabel: 'Shop Now', ctaHref: '/shop', imageUrl: '', slotType: 'hero' });
      await load();
      showToast('Banner added');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create banner', 'error');
    }
  };

  const handleSaveBanner = async (b: (typeof banners)[number]) => {
    try {
      await apiFetch(`/api/admin/banners/${b.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          title: b.title,
          subtitle: b.subtitle,
          ctaLabel: b.cta_label,
          ctaHref: b.cta_href,
          imageUrl: b.image_url,
          mobileImageUrl: b.mobile_image_url || '',
          textAlign: b.text_align || 'left',
          overlayOpacity: b.overlay_opacity ?? 55,
          bannerHeight: b.banner_height || '620px',
          slotType: b.slot_type,
          sortOrder: b.sort_order,
          active: Boolean(b.active),
          startsAt: b.starts_at || '',
          endsAt: b.ends_at || '',
        }),
      });
      showToast(`Banner "${b.title}" updated`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Banner update failed', 'error');
    }
  };

  const handleDeleteBanner = async (id: number) => {
    try {
      await apiFetch(`/api/admin/banners/${id}`, { method: 'DELETE', useAdminToken: true });
      await load();
      showToast('Banner deleted', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete banner', 'error');
    }
  };

  if (loading) {
    return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;
  }

  return (
    <div className="space-y-8">
      {/* Add Section Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Homepage Section Builder</h2>
          <p className="text-xs text-[#52525B]">
            Drag and drop sections to reorder the storefront homepage, configure content blocks, schedule drops, or insert custom HTML.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={newSectionType}
            onChange={(e) => setNewSectionType(e.target.value)}
            className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs font-medium text-[#111111]"
          >
            {SECTION_TYPE_META.map((m) => (
              <option key={m.type} value={m.type}>
                {m.label}
              </option>
            ))}
          </select>
          <input
            value={newSectionTitle}
            onChange={(e) => setNewSectionTitle(e.target.value)}
            placeholder="Optional section label"
            className="h-9 rounded border border-[#E8E8E8] px-3 text-xs"
          />
          <button
            onClick={handleAddSection}
            className="inline-flex h-9 items-center gap-1.5 rounded bg-[#111111] px-4 text-xs font-semibold text-white hover:bg-[#27272A]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Section
          </button>
        </div>
      </div>

      {/* Two-Column Drag List + Contextual Editor */}
      <AdminSelectionBar
        totalCount={sections.length}
        selectedCount={secSel.selectedIds.length}
        allSelected={secSel.allSelected}
        onToggleAll={secSel.toggleAll}
        onClear={secSel.clear}
      >
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/homepage/sections/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: secSel.selectedIds, action: 'show' }),
            });
            secSel.clear();
            await load();
            onDraftUpdated?.();
            showToast('Shown selected sections');
          }}
          className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          Show
        </button>
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/homepage/sections/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: secSel.selectedIds, action: 'hide' }),
            });
            secSel.clear();
            await load();
            onDraftUpdated?.();
            showToast('Hid selected sections', 'info');
          }}
          className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
        >
          Hide
        </button>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm(`Delete ${secSel.selectedIds.length} selected section(s)?`)) return;
            await apiFetch('/api/admin/homepage/sections/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: secSel.selectedIds, action: 'delete' }),
            });
            secSel.clear();
            await load();
            onDraftUpdated?.();
            showToast('Deleted selected sections', 'info');
          }}
          className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
        >
          Delete Selected
        </button>
      </AdminSelectionBar>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-5">
          {sections.map((sec, idx) => {
            const active = selectedId === sec.id;
            return (
              <div
                key={sec.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(idx)}
                onClick={() => setSelectedId(sec.id)}
                className={`cursor-pointer rounded-md border p-3.5 transition-colors ${
                  active ? 'border-[#111111] bg-[#F5F2EC]/60' : 'border-[#E8E8E8] bg-white hover:border-[#A1A1AA]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={secSel.selectedIds.includes(sec.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => secSel.toggleOne(sec.id)}
                      className="shrink-0"
                    />
                    <GripVertical className="h-4 w-4 shrink-0 text-[#A1A1AA] cursor-grab" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#111111]">{sec.title}</p>
                      <p className="font-mono text-[10px] uppercase text-[#52525B]">{sec.section_type}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => moveSection(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1 text-[#52525B] hover:bg-[#E8E8E8] disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => moveSection(idx, 1)}
                      disabled={idx === sections.length - 1}
                      className="rounded p-1 text-[#52525B] hover:bg-[#E8E8E8] disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleToggleVisible(sec)}
                      className="rounded p-1 text-[#52525B] hover:bg-[#E8E8E8]"
                      title={sec.visible ? 'Hide section' : 'Show section'}
                    >
                      {sec.visible ? <Eye className="h-3.5 w-3.5 text-emerald-700" /> : <EyeOff className="h-3.5 w-3.5 text-amber-600" />}
                    </button>
                    <button
                      onClick={() => handleDuplicate(sec.id)}
                      className="rounded p-1 text-[#52525B] hover:bg-[#E8E8E8]"
                      title="Duplicate section"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteSection(sec.id)}
                      className="rounded p-1 text-red-600 hover:bg-red-50"
                      title="Delete section"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-7">
          {!selectedSection ? (
            <div className="rounded-md border border-[#E8E8E8] bg-white p-10 text-center text-xs text-[#52525B]">
              Select a homepage section on the left to configure its content and visibility.
            </div>
          ) : (
            <div className="space-y-5 rounded-md border border-[#E8E8E8] bg-white p-5">
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#8A7356]">{selectedSection.section_type}</span>
                  <h3 className="text-base font-bold text-[#111111]">{selectedSection.title}</h3>
                </div>
                <button
                  disabled={saving}
                  onClick={() => handleSaveSection(selectedSection)}
                  className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Section Draft'}
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Section Title</label>
                  <input
                    value={selectedSection.title}
                    onChange={(e) => updateLocalSection(selectedSection.id, { title: e.target.value })}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">
                    <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" /> Scheduled Publish (ISO / Date)</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={(selectedSection.scheduled_at || '').slice(0, 16)}
                    onChange={(e) => updateLocalSection(selectedSection.id, { scheduled_at: e.target.value })}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                  />
                </div>
              </div>

              {/* Dynamic key/value editor for section config */}
              <div className="space-y-3">
                {selectedSection.section_type === 'custom_html' ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Sanitized Custom HTML Block</label>
                    <textarea
                      rows={8}
                      value={String(selectedSection.config?.html || '')}
                      onChange={(e) =>
                        updateLocalSection(selectedSection.id, {
                          config: { ...selectedSection.config, html: e.target.value },
                        })
                      }
                      className="w-full rounded border border-[#E8E8E8] p-3 font-mono text-xs"
                    />
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Object.entries(selectedSection.config || {}).map(([k, val]) => {
                      if (typeof val === 'object' && val !== null) return null;
                      const isColor = k.toLowerCase().includes('color') || k.toLowerCase().includes('bg');
                      const isBool = typeof val === 'boolean';
                      return (
                        <div key={k}>
                          <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">{k}</label>
                          {isBool ? (
                            <label className="inline-flex items-center gap-2 text-xs text-[#111111]">
                              <input
                                type="checkbox"
                                checked={Boolean(val)}
                                onChange={(e) =>
                                  updateLocalSection(selectedSection.id, {
                                    config: { ...selectedSection.config, [k]: e.target.checked },
                                  })
                                }
                              />
                              Enabled
                            </label>
                          ) : (
                            <div className="flex gap-2">
                              {isColor && (
                                <input
                                  type="color"
                                  value={String(val || '#111111').startsWith('#') ? String(val) : '#111111'}
                                  onChange={(e) =>
                                    updateLocalSection(selectedSection.id, {
                                      config: { ...selectedSection.config, [k]: e.target.value },
                                    })
                                  }
                                  className="h-9 w-10 rounded border border-[#E8E8E8] p-0.5"
                                />
                              )}
                              <input
                                type={typeof val === 'number' ? 'number' : 'text'}
                                value={String(val ?? '')}
                                onChange={(e) =>
                                  updateLocalSection(selectedSection.id, {
                                    config: {
                                      ...selectedSection.config,
                                      [k]: typeof val === 'number' ? Number(e.target.value) : e.target.value,
                                    },
                                  })
                                }
                                className="h-9 w-full rounded border border-[#E8E8E8] px-3 text-xs"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase text-[#52525B]">Raw Section Configuration (JSON)</label>
                  <textarea
                    rows={4}
                    value={JSON.stringify(selectedSection.config || {}, null, 2)}
                    onChange={(e) => {
                      try {
                        const parsed = JSON.parse(e.target.value);
                        updateLocalSection(selectedSection.id, { config: parsed });
                      } catch {
                        // ignore invalid intermediate typing
                      }
                    }}
                    className="w-full rounded border border-[#E8E8E8] bg-[#FAFAFA] p-2.5 font-mono text-[11px]"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hero & Promotional Banner Manager */}
      <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#111111]">
              <ImageIcon className="h-4 w-4" /> Hero Slides & Promotional Banners
            </h3>
            <p className="text-xs text-[#52525B]">Manage hero carousel imagery, mobile variants, CTA buttons, overlay opacity, and campaign schedules.</p>
          </div>
        </div>

        <form onSubmit={handleCreateBanner} className="grid gap-3 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-4 sm:grid-cols-6">
          <input
            value={newBanner.title}
            onChange={(e) => setNewBanner({ ...newBanner, title: e.target.value })}
            placeholder="Banner Headline"
            className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs sm:col-span-2"
            required
          />
          <input
            value={newBanner.subtitle}
            onChange={(e) => setNewBanner({ ...newBanner, subtitle: e.target.value })}
            placeholder="Subtitle"
            className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs sm:col-span-2"
          />
          <input
            value={newBanner.imageUrl}
            onChange={(e) => setNewBanner({ ...newBanner, imageUrl: e.target.value })}
            placeholder="Desktop Image URL"
            className="h-9 rounded border border-[#E8E8E8] bg-white px-3 text-xs"
          />
          <div className="flex gap-2">
            <select
              value={newBanner.slotType}
              onChange={(e) => setNewBanner({ ...newBanner, slotType: e.target.value })}
              className="h-9 rounded border border-[#E8E8E8] bg-white px-2 text-xs"
            >
              <option value="hero">Hero</option>
              <option value="collection">Promo</option>
              <option value="announcement">Strip</option>
            </select>
            <button type="submit" className="h-9 rounded bg-[#111111] px-3 text-xs font-semibold text-white">
              Add
            </button>
          </div>
        </form>

        <AdminSelectionBar
          totalCount={banners.length}
          selectedCount={bannerSel.selectedIds.length}
          allSelected={bannerSel.allSelected}
          onToggleAll={bannerSel.toggleAll}
          onClear={bannerSel.clear}
        >
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/banners/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: bannerSel.selectedIds, action: 'activate' }),
              });
              bannerSel.clear();
              await load();
              showToast('Activated selected banners');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Activate
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/banners/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: bannerSel.selectedIds, action: 'deactivate' }),
              });
              bannerSel.clear();
              await load();
              showToast('Deactivated selected banners', 'info');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Deactivate
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete ${bannerSel.selectedIds.length} selected banner(s)?`)) return;
              await apiFetch('/api/admin/banners/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: bannerSel.selectedIds, action: 'delete' }),
              });
              bannerSel.clear();
              await load();
              showToast('Deleted selected banners', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="space-y-3">
          {banners.map((b) => (
            <div key={b.id} className="grid gap-3 rounded border border-[#E8E8E8] p-3.5 md:grid-cols-12 md:items-center">
              <div className="md:col-span-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={bannerSel.selectedIds.includes(b.id)} onChange={() => bannerSel.toggleOne(b.id)} />
                  <input
                    value={b.title}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, title: e.target.value } : x)))}
                    className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 text-xs font-semibold"
                  />
                </div>
                <input
                  value={b.subtitle}
                  onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, subtitle: e.target.value } : x)))}
                  className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 text-xs text-[#52525B]"
                />
              </div>
              <div className="md:col-span-4 space-y-1.5">
                <input
                  value={b.image_url}
                  onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, image_url: e.target.value } : x)))}
                  placeholder="Desktop image URL"
                  className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-mono text-[11px]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    value={b.cta_label}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, cta_label: e.target.value } : x)))}
                    placeholder="CTA Label"
                    className="h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                  />
                  <input
                    value={b.cta_href}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, cta_href: e.target.value } : x)))}
                    placeholder="CTA Link"
                    className="h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                  />
                </div>
              </div>
              <div className="md:col-span-3 grid grid-cols-3 gap-1.5 text-xs">
                <select
                  value={b.slot_type}
                  onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, slot_type: e.target.value as Banner['slot_type'] } : x)))}
                  className="h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                >
                  <option value="hero">hero</option>
                  <option value="collection">promo</option>
                  <option value="announcement">strip</option>
                </select>
                <input
                  type="number"
                  value={b.overlay_opacity ?? 55}
                  onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, overlay_opacity: Number(e.target.value) } : x)))}
                  title="Overlay opacity %"
                  className="h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                />
                <label className="flex items-center justify-center gap-1 rounded border border-[#E8E8E8] px-2">
                  <input
                    type="checkbox"
                    checked={Boolean(b.active)}
                    onChange={(e) => setBanners((prev) => prev.map((x) => (x.id === b.id ? { ...x, active: e.target.checked ? 1 : 0 } : x)))}
                  />
                  Active
                </label>
              </div>
              <div className="flex justify-end gap-1.5 md:col-span-2">
                <button
                  onClick={() => handleSaveBanner(b)}
                  className="rounded bg-[#111111] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#27272A]"
                >
                  Save
                </button>
                <button
                  onClick={() => handleDeleteBanner(b.id)}
                  className="rounded border border-red-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
