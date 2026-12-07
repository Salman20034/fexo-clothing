import React, { useEffect, useState } from 'react';
import { Upload, Copy, Trash2, Search, Eye, Plus, Save, ExternalLink, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

interface MediaItem {
  id: number;
  filename: string;
  title: string;
  url: string;
  mobile_url: string;
  media_type: 'image' | 'video';
  mime_type: string;
  file_size: number;
  folder: string;
  alt_text: string;
  usedIn: string[];
}

interface CmsPageItem {
  id: number;
  title: string;
  slug: string;
  hero_subtitle: string;
  hero_image: string;
  content_html: string;
  cta_label: string;
  cta_href: string;
  seo_title: string;
  seo_description: string;
  og_image: string;
  status: 'published' | 'draft';
  scheduled_at: string;
  is_system: number;
}

export const AdminContentMedia: React.FC<{ mode: 'media' | 'pages'; openNewPageTrigger?: number }> = ({ mode, openNewPageTrigger }) => {
  const { showToast, refreshBootstrap, navigate } = useStore();
  const [loading, setLoading] = useState(true);

  // Media state
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [folderFilter, setFolderFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'video'>('all');
  const [mediaSearch, setMediaSearch] = useState('');
  const [uploadFolder, setUploadFolder] = useState('Campaigns');
  const [urlInput, setUrlInput] = useState({ title: '', url: '', mediaType: 'image', folder: 'Campaigns', altText: '' });
  const [bulkMoveFolder, setBulkMoveFolder] = useState('Products');

  // Pages state
  const [pages, setPages] = useState<CmsPageItem[]>([]);
  const [selectedPage, setSelectedPage] = useState<CmsPageItem | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const filteredMedia = media.filter((m) => {
    const fOk = folderFilter === 'All' || m.folder === folderFilter;
    const tOk = typeFilter === 'all' || m.media_type === typeFilter;
    const sOk = !mediaSearch.trim() || m.title.toLowerCase().includes(mediaSearch.toLowerCase()) || m.url.toLowerCase().includes(mediaSearch.toLowerCase());
    return fOk && tOk && sOk;
  });

  const sel = useMultiSelect(mode === 'media' ? filteredMedia.map((m) => m.id) : pages.map((p) => p.id));

  const load = async () => {
    setLoading(true);
    try {
      if (mode === 'media') {
        const res = await apiFetch<{ media: MediaItem[] }>('/api/admin/media', { useAdminToken: true });
        setMedia(res.media);
      } else {
        const res = await apiFetch<{ pages: CmsPageItem[] }>('/api/admin/pages', { useAdminToken: true });
        setPages(res.pages);
        if (res.pages.length > 0 && !selectedPage) {
          setSelectedPage(res.pages[0]);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Load failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    sel.clear();
    load();
  }, [mode]);

  useEffect(() => {
    if (mode === 'pages' && openNewPageTrigger && openNewPageTrigger > 0) {
      setSelectedPage({
        id: 0,
        title: 'New Custom Page',
        slug: `fexo-page-${Date.now().toString(36)}`,
        hero_subtitle: "FEXO – Redefining Modern Men's Style.",
        hero_image: '',
        content_html: '<h2>Editorial Headline</h2><p>Write your page content here.</p>',
        cta_label: 'Explore Catalog',
        cta_href: '/shop',
        seo_title: 'FEXO Custom Page',
        seo_description: '',
        og_image: '',
        status: 'published',
        scheduled_at: '',
        is_system: 0,
      });
    }
  }, [openNewPageTrigger, mode]);

  if (loading) return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;

  // ---------------------------------------------------------------------------
  // 1. MEDIA LIBRARY
  // ---------------------------------------------------------------------------
  if (mode === 'media') {
    const folders = ['All', ...Array.from(new Set(media.map((m) => m.folder || 'General')))];
    const filtered = filteredMedia;

    const handleFileUpload = (file: File) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          await apiFetch('/api/admin/media/upload', {
            method: 'POST',
            useAdminToken: true,
            body: JSON.stringify({
              filename: file.name,
              title: file.name.replace(/\.[^.]+$/, ''),
              dataBase64: String(reader.result || ''),
              mediaType: file.type.startsWith('video/') ? 'video' : 'image',
              folder: uploadFolder,
            }),
          });
          await load();
          showToast(`Uploaded "${file.name}" to Media Library`);
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
        }
      };
      reader.readAsDataURL(file);
    };

    const handleDeleteMedia = async (item: MediaItem, force = false) => {
      try {
        await apiFetch(`/api/admin/media/${item.id}${force ? '?force=true' : ''}`, {
          method: 'DELETE',
          useAdminToken: true,
        });
        await load();
        showToast('Media deleted', 'info');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Delete blocked';
        showToast(msg, 'error');
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Media Asset Library</h2>
            <p className="text-xs text-[#52525B]">Upload local images or videos, organize by folder, edit alt text, and inspect storefront asset usage.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input value={uploadFolder} onChange={(e) => setUploadFolder(e.target.value)} placeholder="Upload Folder" className="h-9 w-32 rounded border border-[#E8E8E8] px-2.5 text-xs" />
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded bg-[#111111] px-4 text-xs font-semibold text-white hover:bg-[#27272A]">
              <Upload className="h-3.5 w-3.5" /> Upload File
              <input
                type="file"
                accept="image/*,video/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                }}
              />
            </label>
          </div>
        </div>

        {/* Register External URL + Filters */}
        <div className="grid gap-4 rounded-md border border-[#E8E8E8] bg-white p-4 lg:grid-cols-12">
          <div className="flex flex-wrap gap-2 lg:col-span-6">
            <input value={urlInput.title} onChange={(e) => setUrlInput({ ...urlInput, title: e.target.value })} placeholder="Asset Title" className="h-8 flex-1 rounded border border-[#E8E8E8] px-2.5 text-xs" />
            <input value={urlInput.url} onChange={(e) => setUrlInput({ ...urlInput, url: e.target.value })} placeholder="External or /assets/ URL" className="h-8 flex-1 rounded border border-[#E8E8E8] px-2.5 text-xs" />
            <button
              onClick={async () => {
                if (!urlInput.url.trim()) return;
                await apiFetch('/api/admin/media/upload', { method: 'POST', useAdminToken: true, body: JSON.stringify(urlInput) });
                setUrlInput({ title: '', url: '', mediaType: 'image', folder: 'Campaigns', altText: '' });
                await load();
                showToast('Media URL registered');
              }}
              className="h-8 rounded border border-[#111111] px-3 text-xs font-semibold"
            >
              Register URL
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 lg:col-span-6">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#A1A1AA]" />
              <input value={mediaSearch} onChange={(e) => setMediaSearch(e.target.value)} placeholder="Search media..." className="h-8 rounded border border-[#E8E8E8] pl-8 pr-2.5 text-xs" />
            </div>
            <select value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)} className="h-8 rounded border border-[#E8E8E8] px-2 text-xs">
              {folders.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | 'image' | 'video')} className="h-8 rounded border border-[#E8E8E8] px-2 text-xs">
              <option value="all">All Types</option>
              <option value="image">Images</option>
              <option value="video">Videos</option>
            </select>
          </div>
        </div>

        {/* Media Grid */}
        <AdminSelectionBar
          totalCount={filtered.length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <input
            value={bulkMoveFolder}
            onChange={(e) => setBulkMoveFolder(e.target.value)}
            placeholder="Target folder"
            className="h-7 w-28 rounded border border-[#E8E8E8] bg-white px-2 text-[11px]"
          />
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/media/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'move_folder', folder: bulkMoveFolder }),
              });
              sel.clear();
              await load();
              showToast(`Moved selected media to "${bulkMoveFolder || 'General'}"`);
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Move Folder
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete ${sel.selectedIds.length} selected media asset(s)? (In-use assets will be skipped unless force-deleted.)`)) return;
              const res = await apiFetch<{ processed: number; skipped: number }>('/api/admin/media/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'delete', force: false }),
              });
              sel.clear();
              await load();
              showToast(res.skipped ? `Deleted ${res.processed}, skipped ${res.skipped} in use` : `Deleted ${res.processed} media asset(s)`, 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <div key={item.id} className="overflow-hidden rounded-md border border-[#E8E8E8] bg-white text-xs">
              <div className="relative h-44 bg-[#F5F2EC]">
                <input
                  type="checkbox"
                  checked={sel.selectedIds.includes(item.id)}
                  onChange={() => sel.toggleOne(item.id)}
                  className="absolute left-2 top-2 z-10 h-4 w-4 accent-[#111111]"
                />
                {item.media_type === 'video' ? (
                  <video src={item.url} className="h-full w-full object-cover" controls />
                ) : (
                  <img src={item.url} alt={item.alt_text || item.title} className="h-full w-full object-contain p-2" />
                )}
                <span className="absolute right-2 top-2 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] uppercase text-white">
                  {item.folder}
                </span>
              </div>
              <div className="p-3.5 space-y-2">
                <input
                  value={item.title}
                  onChange={(e) => setMedia((prev) => prev.map((x) => (x.id === item.id ? { ...x, title: e.target.value } : x)))}
                  className="h-8 w-full rounded border border-[#E8E8E8] px-2 font-semibold"
                />
                <input
                  value={item.alt_text}
                  onChange={(e) => setMedia((prev) => prev.map((x) => (x.id === item.id ? { ...x, alt_text: e.target.value } : x)))}
                  placeholder="Alt text"
                  className="h-8 w-full rounded border border-[#E8E8E8] px-2 text-[#52525B]"
                />
                <div className="truncate font-mono text-[10px] text-[#52525B]">{item.url}</div>
                {item.usedIn.length > 0 && (
                  <div className="rounded bg-amber-50 px-2 py-1 text-[10px] text-amber-800">
                    Used in: {item.usedIn.join(', ')}
                  </div>
                )}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(item.url);
                        showToast('Copied URL');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2 py-1 text-[11px]"
                    >
                      <Copy className="h-3 w-3" /> Copy
                    </button>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/media/${item.id}`, {
                          method: 'PUT',
                          useAdminToken: true,
                          body: JSON.stringify(item),
                        });
                        showToast('Asset metadata saved');
                      }}
                      className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Save
                    </button>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => handleDeleteMedia(item, false)} className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50" title="Safe delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {item.usedIn.length > 0 && (
                      <button onClick={() => handleDeleteMedia(item, true)} className="rounded border border-red-300 px-2 py-1 text-[10px] font-bold text-red-700 hover:bg-red-50">
                        Force
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. CONTENT & PAGES CMS
  // ---------------------------------------------------------------------------
  const savePage = async () => {
    if (!selectedPage) return;
    try {
      if (selectedPage.id === 0) {
        const res = await apiFetch<{ id: number; slug: string }>('/api/admin/pages', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(selectedPage),
        });
        await load();
        await refreshBootstrap();
        showToast(`Created page /page/${res.slug}`);
      } else {
        await apiFetch(`/api/admin/pages/${selectedPage.id}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(selectedPage),
        });
        await load();
        await refreshBootstrap();
        showToast(`Saved page "${selectedPage.title}"`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Content & Storefront Pages</h2>
          <p className="text-xs text-[#52525B]">Edit FEXO policy, company, FAQ, careers, and custom editorial pages with full HTML & SEO control.</p>
        </div>
        <button
          onClick={() =>
            setSelectedPage({
              id: 0,
              title: 'New Custom Page',
              slug: `fexo-story-${Date.now().toString(36)}`,
              hero_subtitle: "FEXO – Redefining Modern Men's Style.",
              hero_image: '',
              content_html: '<h2>Editorial Section</h2><p>Crafted with precision and timeless structure.</p>',
              cta_label: 'Explore Catalog',
              cta_href: '/shop',
              seo_title: 'New Page | FEXO',
              seo_description: '',
              og_image: '',
              status: 'published',
              scheduled_at: '',
              is_system: 0,
            })
          }
          className="inline-flex h-9 items-center gap-1.5 rounded bg-[#111111] px-4 text-xs font-semibold text-white"
        >
          <Plus className="h-3.5 w-3.5" /> New Custom Page
        </button>
      </div>

      <AdminSelectionBar
        totalCount={pages.length}
        selectedCount={sel.selectedIds.length}
        allSelected={sel.allSelected}
        onToggleAll={sel.toggleAll}
        onClear={sel.clear}
      >
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/pages/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'publish' }),
            });
            sel.clear();
            await load();
            await refreshBootstrap();
            showToast('Published selected pages');
          }}
          className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          Publish
        </button>
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/pages/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'draft' }),
            });
            sel.clear();
            await load();
            await refreshBootstrap();
            showToast('Moved selected pages to draft', 'info');
          }}
          className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
        >
          Set Draft
        </button>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm(`Delete ${sel.selectedIds.length} selected custom page(s)? (System pages are protected.)`)) return;
            const res = await apiFetch<{ processed: number; skippedSystem: number }>('/api/admin/pages/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
            });
            sel.clear();
            await load();
            await refreshBootstrap();
            showToast(res.skippedSystem ? `Deleted ${res.processed}, skipped ${res.skippedSystem} system page(s)` : `Deleted ${res.processed} page(s)`, 'info');
          }}
          className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
        >
          Delete Selected
        </button>
      </AdminSelectionBar>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          {pages.map((pg) => (
            <div
              key={pg.id}
              onClick={() => setSelectedPage(pg)}
              className={`flex cursor-pointer items-start gap-2.5 w-full rounded-md border p-3.5 text-left text-xs transition-colors ${
                selectedPage?.id === pg.id ? 'border-[#111111] bg-[#F5F2EC]/60' : 'border-[#E8E8E8] bg-white hover:border-[#A1A1AA]'
              }`}
            >
              <input
                type="checkbox"
                className="mt-0.5"
                checked={sel.selectedIds.includes(pg.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => sel.toggleOne(pg.id)}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#111111]">{pg.title}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${pg.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-[#F5F2EC] text-[#52525B]'}`}>
                    {pg.status}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-[#52525B]">/page/{pg.slug}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-8">
          {selectedPage && (
            <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3">
                <h3 className="font-serif text-xl font-semibold">{selectedPage.id === 0 ? 'Create Page' : selectedPage.title}</h3>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => setPreviewOpen(true)} className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-3 py-1.5 font-semibold">
                    <Eye className="h-3.5 w-3.5" /> Preview HTML
                  </button>
                  {selectedPage.id > 0 && (
                    <button onClick={() => navigate(`/page/${selectedPage.slug}`)} className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-3 py-1.5 font-semibold">
                      <ExternalLink className="h-3.5 w-3.5" /> View Live
                    </button>
                  )}
                  {selectedPage.id > 0 && !selectedPage.is_system && (
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/pages/${selectedPage.id}`, { method: 'DELETE', useAdminToken: true });
                        setSelectedPage(null);
                        await load();
                        await refreshBootstrap();
                        showToast('Page deleted', 'info');
                      }}
                      className="rounded border border-red-200 px-3 py-1.5 text-red-600"
                    >
                      Delete
                    </button>
                  )}
                  <button onClick={savePage} className="inline-flex items-center gap-1 rounded bg-[#111111] px-4 py-1.5 font-semibold text-white">
                    <Save className="h-3.5 w-3.5" /> Save Page
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Title</label>
                  <input value={selectedPage.title} onChange={(e) => setSelectedPage({ ...selectedPage, title: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">URL Slug</label>
                  <input value={selectedPage.slug} onChange={(e) => setSelectedPage({ ...selectedPage, slug: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 font-mono" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Hero Subtitle</label>
                  <input value={selectedPage.hero_subtitle} onChange={(e) => setSelectedPage({ ...selectedPage, hero_subtitle: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Status</label>
                  <select value={selectedPage.status} onChange={(e) => setSelectedPage({ ...selectedPage, status: e.target.value as 'published' | 'draft' })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                    <option value="published">Published</option>
                    <option value="draft">Draft (Hidden)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">CTA Button Text</label>
                  <input value={selectedPage.cta_label} onChange={(e) => setSelectedPage({ ...selectedPage, cta_label: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">CTA Target URL</label>
                  <input value={selectedPage.cta_href} onChange={(e) => setSelectedPage({ ...selectedPage, cta_href: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Rich HTML Body (Sanitized Server-Side)</label>
                  <textarea rows={9} value={selectedPage.content_html} onChange={(e) => setSelectedPage({ ...selectedPage, content_html: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-3 font-mono text-[11px]" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">SEO Title</label>
                  <input value={selectedPage.seo_title} onChange={(e) => setSelectedPage({ ...selectedPage, seo_title: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">SEO Meta Description</label>
                  <input value={selectedPage.seo_description} onChange={(e) => setSelectedPage({ ...selectedPage, seo_description: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {previewOpen && selectedPage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-md bg-white p-8 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <h3 className="font-serif text-2xl font-semibold">{selectedPage.title}</h3>
              <button onClick={() => setPreviewOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-sm text-[#52525B]">{selectedPage.hero_subtitle}</p>
            <div className="prose max-w-none text-sm" dangerouslySetInnerHTML={{ __html: selectedPage.content_html }} />
          </div>
        </div>
      )}
    </div>
  );
};
