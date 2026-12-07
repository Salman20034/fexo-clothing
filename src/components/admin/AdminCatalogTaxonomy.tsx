import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

interface Props {
  mode: 'categories' | 'brands' | 'collections';
}

interface AdminCategory {
  id: number;
  name: string;
  slug: string;
  description?: string;
  image_url: string;
  sort_order: number;
  is_nav: number;
  seo_title?: string;
  seo_description?: string;
  active?: number;
  subcategories: Array<{ id: number; name: string; slug: string }>;
}

interface AdminBrand {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  logo_url?: string;
  banner_url?: string;
  description?: string;
  featured: number;
  active?: number;
}

interface AdminCollection {
  id: number;
  name: string;
  slug: string;
  collection_type: string;
  description: string;
  banner_image: string;
  cta_label: string;
  target_url: string;
  visible_from: string;
  visible_until: string;
  active: number;
  productIds: number[];
}

export const AdminCatalogTaxonomy: React.FC<Props> = ({ mode }) => {
  const { showToast, refreshBootstrap } = useStore();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [brands, setBrands] = useState<AdminBrand[]>([]);
  const [collections, setCollections] = useState<AdminCollection[]>([]);
  const [productsLite, setProductsLite] = useState<Array<{ id: number; name: string; sku_prefix: string }>>([]);

  const [newCat, setNewCat] = useState({ name: '', imageUrl: '' });
  const [newSubMap, setNewSubMap] = useState<Record<number, string>>({});
  const [newBrand, setNewBrand] = useState({ name: '', tagline: '' });
  const [newCol, setNewCol] = useState({ name: '', collection_type: 'seasonal', description: '', banner_image: '', cta_label: 'Explore Capsule' });

  const visibleIds =
    mode === 'categories'
      ? categories.map((c) => c.id)
      : mode === 'brands'
        ? brands.map((b) => b.id)
        : collections.map((col) => col.id);
  const sel = useMultiSelect(visibleIds);

  const load = async () => {
    setLoading(true);
    try {
      if (mode === 'categories') {
        const res = await apiFetch<{ categories: AdminCategory[] }>('/api/admin/categories', { useAdminToken: true });
        setCategories(res.categories);
      } else if (mode === 'brands') {
        const res = await apiFetch<{ brands: AdminBrand[] }>('/api/admin/brands', { useAdminToken: true });
        setBrands(res.brands);
      } else {
        const [colRes, prodRes] = await Promise.all([
          apiFetch<{ collections: AdminCollection[] }>('/api/admin/collections', { useAdminToken: true }),
          apiFetch<{ products: Array<{ id: number; name: string; sku_prefix: string }> }>('/api/admin/products', { useAdminToken: true }),
        ]);
        setCollections(colRes.collections);
        setProductsLite(prodRes.products);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    sel.clear();
    load();
  }, [mode]);

  if (loading) return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;

  if (mode === 'categories') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Categories & Subcategories</h2>
            <p className="text-xs text-[#52525B]">Organize fashion departments, menu placement, SEO tags, and nested subcategories.</p>
          </div>
          <div className="flex gap-2">
            <input value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} placeholder="New category (e.g. EYEWEAR)" className="h-9 rounded border border-[#E8E8E8] px-3 text-xs" />
            <input value={newCat.imageUrl} onChange={(e) => setNewCat({ ...newCat, imageUrl: e.target.value })} placeholder="Banner Image URL" className="h-9 rounded border border-[#E8E8E8] px-3 text-xs" />
            <button
              onClick={async () => {
                if (!newCat.name.trim()) return;
                await apiFetch('/api/admin/categories', { method: 'POST', useAdminToken: true, body: JSON.stringify(newCat) });
                setNewCat({ name: '', imageUrl: '' });
                await load();
                await refreshBootstrap();
                showToast('Category added');
              }}
              className="inline-flex h-9 items-center gap-1 rounded bg-[#111111] px-4 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </div>

        <AdminSelectionBar
          totalCount={categories.length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/categories/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'activate' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Activated selected categories');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Activate
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/categories/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'disable' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Disabled selected categories', 'info');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Disable
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete/disable ${sel.selectedIds.length} selected category(s)?`)) return;
              await apiFetch('/api/admin/categories/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Deleted selected categories', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="grid gap-4 md:grid-cols-2">
          {categories.map((c) => (
            <div key={c.id} className="rounded-md border border-[#E8E8E8] bg-white p-4 space-y-3 text-xs">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={sel.selectedIds.includes(c.id)} onChange={() => sel.toggleOne(c.id)} />
                  <input
                    value={c.name}
                    onChange={(e) => setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)))}
                    className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-bold"
                  />
                </div>
                <input
                  value={c.image_url}
                  onChange={(e) => setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, image_url: e.target.value } : x)))}
                  placeholder="Image URL"
                  className="h-8 rounded border border-[#E8E8E8] px-2.5 font-mono text-[11px]"
                />
                <input
                  value={c.seo_title || ''}
                  onChange={(e) => setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, seo_title: e.target.value } : x)))}
                  placeholder="SEO Title"
                  className="h-8 rounded border border-[#E8E8E8] px-2.5"
                />
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={Boolean(c.is_nav)} onChange={(e) => setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, is_nav: e.target.checked ? 1 : 0 } : x)))} />
                    Nav
                  </label>
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={c.active !== 0} onChange={(e) => setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, active: e.target.checked ? 1 : 0 } : x)))} />
                    Active
                  </label>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/categories/${c.id}`, {
                        method: 'PUT',
                        useAdminToken: true,
                        body: JSON.stringify({
                          name: c.name,
                          description: c.description || '',
                          imageUrl: c.image_url,
                          sortOrder: c.sort_order,
                          isNav: Boolean(c.is_nav),
                          seoTitle: c.seo_title || '',
                          seoDescription: c.seo_description || '',
                          active: c.active !== 0,
                        }),
                      });
                      await refreshBootstrap();
                      showToast(`Saved category "${c.name}"`);
                    }}
                    className="ml-auto rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Save
                  </button>
                  <button
                    onClick={async () => {
                      if (!window.confirm(`Delete/disable category "${c.name}"?`)) return;
                      const res = await apiFetch<{ mode?: string }>(`/api/admin/categories/${c.id}`, { method: 'DELETE', useAdminToken: true });
                      await load();
                      await refreshBootstrap();
                      showToast(res.mode === 'deleted' ? 'Category deleted' : 'Category disabled', 'info');
                    }}
                    title="Delete category"
                    className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="border-t border-[#F0F0F0] pt-2.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase text-[#52525B]">Subcategories ({c.subcategories.length})</p>
                <div className="flex flex-wrap gap-1.5">
                  {c.subcategories.map((sc) => (
                    <span key={sc.id} className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] px-2.5 py-1">
                      {sc.name}
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/subcategories/${sc.id}`, { method: 'DELETE', useAdminToken: true });
                          await load();
                        }}
                        className="text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={newSubMap[c.id] || ''}
                    onChange={(e) => setNewSubMap({ ...newSubMap, [c.id]: e.target.value })}
                    placeholder="Add subcategory"
                    className="h-8 flex-1 rounded border border-[#E8E8E8] px-2.5"
                  />
                  <button
                    onClick={async () => {
                      const val = newSubMap[c.id]?.trim();
                      if (!val) return;
                      await apiFetch('/api/admin/subcategories', { method: 'POST', useAdminToken: true, body: JSON.stringify({ categoryId: c.id, name: val }) });
                      setNewSubMap({ ...newSubMap, [c.id]: '' });
                      await load();
                      await refreshBootstrap();
                    }}
                    className="h-8 rounded border border-[#111111] px-3 font-semibold"
                  >
                    + Sub
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'brands') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Brand Portfolio Management</h2>
            <p className="text-xs text-[#52525B]">Manage FEXO house labels & designer brands, taglines, logos, banners, and visibility.</p>
          </div>
          <div className="flex gap-2">
            <input value={newBrand.name} onChange={(e) => setNewBrand({ ...newBrand, name: e.target.value })} placeholder="Brand name" className="h-9 rounded border border-[#E8E8E8] px-3 text-xs" />
            <input value={newBrand.tagline} onChange={(e) => setNewBrand({ ...newBrand, tagline: e.target.value })} placeholder="Tagline" className="h-9 rounded border border-[#E8E8E8] px-3 text-xs" />
            <button
              onClick={async () => {
                if (!newBrand.name.trim()) return;
                await apiFetch('/api/admin/brands', { method: 'POST', useAdminToken: true, body: JSON.stringify(newBrand) });
                setNewBrand({ name: '', tagline: '' });
                await load();
                await refreshBootstrap();
                showToast('Brand added');
              }}
              className="h-9 rounded bg-[#111111] px-4 text-xs font-semibold text-white"
            >
              + Add Brand
            </button>
          </div>
        </div>

        <AdminSelectionBar
          totalCount={brands.length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/brands/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'activate' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Activated selected brands');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Activate
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/brands/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'disable' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Disabled selected brands', 'info');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Disable
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/brands/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'feature' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Featured selected brands');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Feature
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete/disable ${sel.selectedIds.length} selected brand(s)?`)) return;
              await apiFetch('/api/admin/brands/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Deleted selected brands', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="space-y-3">
          {brands.map((b) => (
            <div key={b.id} className="grid gap-3 rounded-md border border-[#E8E8E8] bg-white p-4 text-xs md:grid-cols-12 items-center">
              <div className="flex items-center gap-2 md:col-span-2">
                <input type="checkbox" checked={sel.selectedIds.includes(b.id)} onChange={() => sel.toggleOne(b.id)} />
                <input value={b.name} onChange={(e) => setBrands((prev) => prev.map((x) => (x.id === b.id ? { ...x, name: e.target.value } : x)))} className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-bold" />
              </div>
              <input value={b.tagline} onChange={(e) => setBrands((prev) => prev.map((x) => (x.id === b.id ? { ...x, tagline: e.target.value } : x)))} placeholder="Tagline" className="h-8 rounded border border-[#E8E8E8] px-2.5 md:col-span-3" />
              <input value={b.logo_url || ''} onChange={(e) => setBrands((prev) => prev.map((x) => (x.id === b.id ? { ...x, logo_url: e.target.value } : x)))} placeholder="Logo URL" className="h-8 rounded border border-[#E8E8E8] px-2.5 font-mono text-[11px] md:col-span-3" />
              <div className="flex items-center gap-3 md:col-span-2">
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={Boolean(b.featured)} onChange={(e) => setBrands((prev) => prev.map((x) => (x.id === b.id ? { ...x, featured: e.target.checked ? 1 : 0 } : x)))} />
                  Featured
                </label>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={b.active !== 0} onChange={(e) => setBrands((prev) => prev.map((x) => (x.id === b.id ? { ...x, active: e.target.checked ? 1 : 0 } : x)))} />
                  Active
                </label>
              </div>
              <div className="flex justify-end gap-1.5 md:col-span-2">
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/brands/${b.id}`, {
                      method: 'PUT',
                      useAdminToken: true,
                      body: JSON.stringify({
                        name: b.name,
                        tagline: b.tagline,
                        logoUrl: b.logo_url || '',
                        bannerUrl: b.banner_url || '',
                        description: b.description || '',
                        featured: Boolean(b.featured),
                        active: b.active !== 0,
                      }),
                    });
                    await refreshBootstrap();
                    showToast(`Saved brand "${b.name}"`);
                  }}
                  className="rounded bg-[#111111] px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  Save
                </button>
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/brands/${b.id}`, { method: 'DELETE', useAdminToken: true });
                    await load();
                    showToast('Brand unpublished', 'info');
                  }}
                  className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Collections
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Collections & Capsule Drops</h2>
          <p className="text-xs text-[#52525B]">Curate seasonal capsules, assign products, set banners, and schedule collection visibility.</p>
        </div>

        <div className="grid gap-2.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-4 sm:grid-cols-6 text-xs">
          <input value={newCol.name} onChange={(e) => setNewCol({ ...newCol, name: e.target.value })} placeholder="Collection Name" className="h-9 rounded border border-[#E8E8E8] bg-white px-3 sm:col-span-2" />
          <select value={newCol.collection_type} onChange={(e) => setNewCol({ ...newCol, collection_type: e.target.value })} className="h-9 rounded border border-[#E8E8E8] bg-white px-2">
            <option value="seasonal">Seasonal</option>
            <option value="featured">Featured</option>
            <option value="promotional">Promotional</option>
          </select>
          <input value={newCol.banner_image} onChange={(e) => setNewCol({ ...newCol, banner_image: e.target.value })} placeholder="Banner URL" className="h-9 rounded border border-[#E8E8E8] bg-white px-3 sm:col-span-2" />
          <button
            onClick={async () => {
              if (!newCol.name.trim()) return;
              await apiFetch('/api/admin/collections', { method: 'POST', useAdminToken: true, body: JSON.stringify(newCol) });
              setNewCol({ name: '', collection_type: 'seasonal', description: '', banner_image: '', cta_label: 'Explore Capsule' });
              await load();
              await refreshBootstrap();
              showToast('Collection created');
            }}
            className="h-9 rounded bg-[#111111] px-4 font-semibold text-white"
          >
            + Create
          </button>
        </div>
      </div>

      <AdminSelectionBar
        totalCount={collections.length}
        selectedCount={sel.selectedIds.length}
        allSelected={sel.allSelected}
        onToggleAll={sel.toggleAll}
        onClear={sel.clear}
      >
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/collections/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'publish' }),
            });
            sel.clear();
            await load();
            await refreshBootstrap();
            showToast('Published selected collections');
          }}
          className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          Publish
        </button>
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/collections/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'unpublish' }),
            });
            sel.clear();
            await load();
            await refreshBootstrap();
            showToast('Unpublished selected collections', 'info');
          }}
          className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
        >
          Unpublish
        </button>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm(`Delete ${sel.selectedIds.length} selected collection(s)?`)) return;
            await apiFetch('/api/admin/collections/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
            });
            sel.clear();
            await load();
            await refreshBootstrap();
            showToast('Deleted selected collections', 'info');
          }}
          className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
        >
          Delete Selected
        </button>
      </AdminSelectionBar>

      <div className="space-y-4">
        {collections.map((col) => (
          <div key={col.id} className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <input type="checkbox" checked={sel.selectedIds.includes(col.id)} onChange={() => sel.toggleOne(col.id)} />
                <input
                  value={col.name}
                  onChange={(e) => setCollections((prev) => prev.map((x) => (x.id === col.id ? { ...x, name: e.target.value } : x)))}
                  className="h-9 rounded border border-[#E8E8E8] px-3 font-serif text-base font-semibold"
                />
                <select
                  value={col.collection_type}
                  onChange={(e) => setCollections((prev) => prev.map((x) => (x.id === col.id ? { ...x, collection_type: e.target.value } : x)))}
                  className="h-9 rounded border border-[#E8E8E8] px-2"
                >
                  <option value="seasonal">seasonal</option>
                  <option value="featured">featured</option>
                  <option value="promotional">promotional</option>
                </select>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={Boolean(col.active)} onChange={(e) => setCollections((prev) => prev.map((x) => (x.id === col.id ? { ...x, active: e.target.checked ? 1 : 0 } : x)))} />
                  Published
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/collections/${col.id}`, { method: 'PUT', useAdminToken: true, body: JSON.stringify(col) });
                    await refreshBootstrap();
                    showToast(`Saved collection "${col.name}"`);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[#111111] px-3.5 py-2 font-semibold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> Save Collection
                </button>
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/collections/${col.id}`, { method: 'DELETE', useAdminToken: true });
                    await load();
                    showToast('Collection deleted', 'info');
                  }}
                  className="rounded border border-red-200 p-2 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input value={col.description} onChange={(e) => setCollections((prev) => prev.map((x) => (x.id === col.id ? { ...x, description: e.target.value } : x)))} placeholder="Description" className="h-8 rounded border border-[#E8E8E8] px-2.5 sm:col-span-2" />
              <input value={col.target_url} onChange={(e) => setCollections((prev) => prev.map((x) => (x.id === col.id ? { ...x, target_url: e.target.value } : x)))} placeholder="/collection/..." className="h-8 rounded border border-[#E8E8E8] px-2.5 font-mono text-[11px]" />
            </div>

            <div>
              <p className="mb-2 font-semibold uppercase text-[#52525B]">Assigned Products ({col.productIds.length})</p>
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded border border-[#E8E8E8] bg-[#FAFAFA] p-2.5">
                {productsLite.map((pr) => {
                  const checked = col.productIds.includes(pr.id);
                  return (
                    <label
                      key={pr.id}
                      className={`cursor-pointer rounded border px-2 py-1 text-[11px] ${checked ? 'border-[#111111] bg-[#111111] text-white' : 'border-[#E8E8E8] bg-white text-[#111111]'}`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => {
                          const nextIds = checked ? col.productIds.filter((id) => id !== pr.id) : [...col.productIds, pr.id];
                          setCollections((prev) => prev.map((x) => (x.id === col.id ? { ...x, productIds: nextIds } : x)));
                        }}
                      />
                      {pr.name}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
