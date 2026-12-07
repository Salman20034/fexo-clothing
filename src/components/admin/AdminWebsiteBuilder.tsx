import React, { useEffect, useState } from 'react';
import { Monitor, Tablet, Smartphone, CheckCircle2, RotateCcw, Eye, Trash2, UploadCloud, AlertCircle } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import type { CmsPayload } from '../../types/store';
import type { AdminModuleKey } from './adminTypes';

interface BuilderStateResponse {
  draft: CmsPayload;
  live: CmsPayload;
  diffs: Array<{ area: string; summary: string }>;
  hasUnpublishedChanges: boolean;
  versions: Array<{
    id: number;
    scope: string;
    version_number: number;
    label: string;
    status: string;
    created_by: string;
    created_at: string;
    published_at: string | null;
  }>;
}

interface Props {
  onNavigateModule: (mod: AdminModuleKey) => void;
  onStatusChanged?: () => void;
}

export const AdminWebsiteBuilder: React.FC<Props> = ({ onNavigateModule, onStatusChanged }) => {
  const { showToast, refreshBootstrap, setCmsPreviewMode, navigate } = useStore();
  const [state, setState] = useState<BuilderStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewTarget, setPreviewTarget] = useState<'draft' | 'live'>('draft');
  const [versionLabel, setVersionLabel] = useState('');
  const [busy, setBusy] = useState(false);

  const loadState = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<BuilderStateResponse>('/api/admin/builder/state', { useAdminToken: true });
      setState(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load website builder state', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, []);

  const handlePublish = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; label: string }>('/api/admin/builder/publish', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ label: versionLabel.trim() || undefined }),
      });
      setVersionLabel('');
      await refreshBootstrap(false);
      await loadState();
      onStatusChanged?.();
      showToast(`Published live: ${res.label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Publish failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscardDraft = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/admin/builder/discard-draft', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({}),
      });
      await loadState();
      onStatusChanged?.();
      showToast('Reverted draft to match live storefront', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Discard failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (versionId: number, label: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/builder/rollback/${versionId}`, {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({}),
      });
      await refreshBootstrap(false);
      await loadState();
      onStatusChanged?.();
      showToast(`Rolled back storefront to ${label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rollback failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openFullDraftPreview = async () => {
    setCmsPreviewMode(true);
    await refreshBootstrap(true);
    navigate('/');
  };

  if (loading || !state) {
    return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;
  }

  const activePayload = previewTarget === 'draft' ? state.draft : state.live;
  const frameWidth = device === 'desktop' ? '100%' : device === 'tablet' ? '768px' : '390px';
  const navItems = (activePayload.navigationMenus?.[0]?.items || []).filter((i) => i.parent_id === null);

  return (
    <div className="space-y-6">
      {/* Builder Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Website Builder & Release Control</h2>
            {state.hasUnpublishedChanges ? (
              <span className="rounded bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Unpublished Draft Changes
              </span>
            ) : (
              <span className="rounded bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                Draft Synced With Live
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#52525B]">
            Inspect draft vs. live modifications, preview across breakpoints, publish atomic releases, or roll back any snapshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openFullDraftPreview}
            className="inline-flex items-center gap-1.5 rounded border border-[#111111] px-3.5 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F5F2EC]"
          >
            <Eye className="h-3.5 w-3.5" /> Interactive Draft Storefront
          </button>
          {state.hasUnpublishedChanges && (
            <button
              disabled={busy}
              onClick={handleDiscardDraft}
              className="inline-flex items-center gap-1.5 rounded border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Discard Draft
            </button>
          )}
          <input
            value={versionLabel}
            onChange={(e) => setVersionLabel(e.target.value)}
            placeholder="Release note (optional)"
            className="h-9 rounded border border-[#E8E8E8] px-3 text-xs focus:border-[#111111] focus:outline-none"
          />
          <button
            disabled={busy}
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272A] disabled:opacity-50"
          >
            <UploadCloud className="h-3.5 w-3.5" /> {busy ? 'Publishing...' : 'Publish Live'}
          </button>
        </div>
      </div>

      {/* Draft vs Live Diff Summary */}
      <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#111111]">Draft vs Live Comparison</h3>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => onNavigateModule('homepage')} className="text-xs font-semibold text-[#111111] underline">Edit Homepage</button>
            <button onClick={() => onNavigateModule('header')} className="text-xs font-semibold text-[#111111] underline">Edit Header</button>
            <button onClick={() => onNavigateModule('footer')} className="text-xs font-semibold text-[#111111] underline">Edit Footer</button>
            <button onClick={() => onNavigateModule('theme')} className="text-xs font-semibold text-[#111111] underline">Edit Theme</button>
          </div>
        </div>
        {state.diffs.length === 0 ? (
          <div className="flex items-center gap-2 rounded bg-[#F5F2EC] px-4 py-3 text-xs text-[#52525B]">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            All storefront sections, theme tokens, header, footer, and SEO configurations match the live site.
          </div>
        ) : (
          <div className="grid gap-2.5 md:grid-cols-2">
            {state.diffs.map((d) => (
              <div key={d.area} className="flex items-start gap-2.5 rounded border border-amber-200 bg-amber-50/70 p-3 text-xs">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-bold text-[#111111]">{d.area}</p>
                  <p className="text-[#52525B]">{d.summary}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Multi-Viewport Storefront Preview */}
      <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-[#111111]">Visual Storefront Canvas</span>
            <div className="ml-2 inline-flex rounded border border-[#E8E8E8] bg-[#FAFAFA] p-0.5">
              <button
                onClick={() => setPreviewTarget('draft')}
                className={`rounded px-3 py-1 text-xs font-semibold ${previewTarget === 'draft' ? 'bg-[#111111] text-white' : 'text-[#52525B]'}`}
              >
                Draft Preview
              </button>
              <button
                onClick={() => setPreviewTarget('live')}
                className={`rounded px-3 py-1 text-xs font-semibold ${previewTarget === 'live' ? 'bg-[#111111] text-white' : 'text-[#52525B]'}`}
              >
                Published Live
              </button>
            </div>
          </div>

          <div className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-1">
            <button
              onClick={() => setDevice('desktop')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${device === 'desktop' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#52525B]'}`}
            >
              <Monitor className="h-3.5 w-3.5" /> Desktop
            </button>
            <button
              onClick={() => setDevice('tablet')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${device === 'tablet' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#52525B]'}`}
            >
              <Tablet className="h-3.5 w-3.5" /> Tablet
            </button>
            <button
              onClick={() => setDevice('mobile')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${device === 'mobile' ? 'bg-white text-[#111111] shadow-xs' : 'text-[#52525B]'}`}
            >
              <Smartphone className="h-3.5 w-3.5" /> Mobile
            </button>
          </div>
        </div>

        <div className="flex justify-center overflow-x-auto rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4">
          <div
            style={{
              width: frameWidth,
              backgroundColor: activePayload.theme?.colours?.background || '#FFFFFF',
              color: activePayload.theme?.colours?.text || '#111111',
              fontFamily: activePayload.theme?.typography?.bodyFont || 'Plus Jakarta Sans',
            }}
            className="overflow-hidden rounded border border-[#E8E8E8] shadow-sm transition-all duration-300"
          >
            {/* Preview Announcement */}
            {activePayload.headerConfig?.announcementEnabled !== false && (
              <div
                style={{
                  backgroundColor: activePayload.headerConfig?.announcementBg || '#111111',
                  color: activePayload.headerConfig?.announcementTextColor || '#F5F2EC',
                }}
                className="px-4 py-1.5 text-center text-[11px] font-medium"
              >
                {activePayload.headerConfig?.announcementMessages?.[0]?.text || 'Complimentary Shipping Above ₹1,999 · Code: FEXO10'}
              </div>
            )}

            {/* Preview Header */}
            <div
              style={{
                backgroundColor: activePayload.headerConfig?.bgColor || '#FFFFFF',
                color: activePayload.headerConfig?.textColor || '#111111',
              }}
              className="flex items-center justify-between border-b border-[#E8E8E8] px-5 py-3"
            >
              <div className="flex items-center gap-2">
                <img
                  src={activePayload.headerConfig?.logoUrl || activePayload.theme?.logoUrl || '/assets/fexo-logo-dark.png'}
                  alt="FEXO"
                  className="h-6 w-auto object-contain"
                />
              </div>
              {device !== 'mobile' && (
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold uppercase tracking-wider">
                  {navItems.slice(0, 8).map((n) => (
                    <span key={n.id}>{n.label}</span>
                  ))}
                </div>
              )}
              <div className="text-[11px] text-[#52525B]">Search · Account · Bag</div>
            </div>

            {/* Preview Sections Blueprint */}
            <div className="divide-y divide-[#E8E8E8] p-4 space-y-3">
              {activePayload.homepageSections.map((sec, idx) => (
                <div key={sec.id} className="rounded border border-[#E8E8E8] bg-[#FAFAFA] p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#52525B]">#{idx + 1}</span>
                      <span className="text-xs font-bold text-[#111111]">{sec.title}</span>
                    </div>
                    <span className="rounded border border-[#E8E8E8] bg-white px-2 py-0.5 font-mono text-[10px] uppercase text-[#52525B]">
                      {sec.section_type}
                    </span>
                  </div>
                  {Boolean(sec.config?.heading || sec.config?.subtitle) && (
                    <p className="mt-1 text-xs text-[#52525B] truncate">
                      {String(sec.config?.heading || sec.config?.subtitle)}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Preview Footer */}
            {activePayload.footer && (
              <div
                style={{
                  backgroundColor: activePayload.footer.bg_color,
                  color: activePayload.footer.text_color,
                }}
                className="px-6 py-5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-serif text-base font-semibold">{activePayload.theme?.brandName || 'FEXO'}</p>
                    <p className="mt-0.5 text-[11px] opacity-80">{activePayload.footer.brand_tagline}</p>
                  </div>
                  <div className="flex flex-wrap gap-4 text-[11px] opacity-80">
                    {activePayload.footer.columns.map((c) => (
                      <span key={c.id}>{c.title} ({c.links.length})</span>
                    ))}
                  </div>
                </div>
                <div className="mt-4 border-t border-white/15 pt-3 text-[11px] opacity-70">
                  © {activePayload.footer.copyright_year} {activePayload.footer.copyright_text}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Version History & Rollback */}
      <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
        <h3 className="mb-3 text-sm font-bold text-[#111111]">Version Snapshots & Instant Rollback</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E8E8] text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                <th className="py-2.5 pr-4">Version</th>
                <th className="py-2.5 pr-4">Label</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Published By</th>
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {state.versions.map((v) => (
                <tr key={v.id}>
                  <td className="py-3 pr-4 font-mono font-bold text-[#111111]">v{v.version_number}</td>
                  <td className="py-3 pr-4 font-medium text-[#111111]">{v.label}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        v.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-[#F5F2EC] text-[#52525B]'
                      }`}
                    >
                      {v.status}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-[#52525B]">{v.created_by}</td>
                  <td className="py-3 pr-4 font-mono text-[#52525B]">{v.published_at || v.created_at}</td>
                  <td className="py-3 text-right">
                    {v.status !== 'published' && (
                      <button
                        disabled={busy}
                        onClick={() => handleRollback(v.id, v.label)}
                        className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2.5 py-1 text-[11px] font-semibold text-[#111111] hover:bg-[#F5F2EC] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" /> Rollback
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
