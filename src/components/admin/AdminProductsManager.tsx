import React, { useEffect, useState } from 'react';
import { Plus, Copy, Trash2, Edit3, Upload, Download, X, Save, Search } from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import { ProductImagesEditor, type ProductImageDraft } from './ProductImagesEditor';

interface AdminVariantRow {
  id: number;
  sku: string;
  price_override: number | null;
  size: string;
  colour: string;
  hex_code: string;
  stock_on_hand: number;
  reserved_stock: number;
  fabric?: string;
  fit?: string;
  pattern?: string;
  variant_image_url?: string;
  active?: number;
}

interface AdminImageRow {
  id?: number;
  url: string;
  svg_type?: string;
  angle_label?: string;
  alt_text?: string;
  sort_order?: number;
}

interface AdminProductRow {
  id: number;
  sku_prefix: string;
  barcode?: string;
  name: string;
  slug: string;
  short_description?: string;
  description: string;
  product_type?: string;
  category_id: number;
  subcategory_id: number | null;
  brand_id: number;
  collection_id?: number | null;
  category_name: string;
  brand_name: string;
  base_price: number;
  selling_price: number;
  discount_pct: number;
  cost_price?: number;
  tax_category?: string;
  currency?: string;
  fabric: string;
  pattern: string;
  fit: string;
  sleeve?: string;
  material?: string;
  movement?: string;
  strap_material?: string;
  dial_colour?: string;
  fragrance_type?: string;
  volume_spec?: string;
  occasion: string;
  wash_care: string;
  tags?: string;
  is_trending: number;
  is_new_arrival: number;
  is_featured?: number;
  is_best_seller?: number;
  is_recommended?: number;
  video_url?: string;
  seo_title?: string;
  seo_description?: string;
  low_stock_threshold?: number;
  status?: string;
  active: number;
  total_stock: number;
  variants: AdminVariantRow[];
  images: AdminImageRow[];
}

export const AdminProductsManager: React.FC<{ openNewTrigger?: number }> = ({ openNewTrigger }) => {
  const { categories, brands, showToast, refreshBootstrap } = useStore();
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [collections, setCollections] = useState<Array<{ id: number; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkValue, setBulkValue] = useState<string>('10');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newProd, setNewProd] = useState({
    name: '',
    skuPrefix: '',
    categoryId: 1,
    brandId: 1,
    basePrice: 2499,
    sellingPrice: 1999,
    costPrice: 0,
    fabric: '100% Cotton',
    occasion: 'Casual wear',
    images: [] as ProductImageDraft[],
    initialStock: 15,
    description: '',
  });

  // CSV Modal
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('name,sku_prefix,category,brand,base_price,selling_price,fabric,occasion,stock\nFEXO Atelier Overshirt,FX-OVR,Clothing,FEXO,3999,2999,Cotton Twill,Casual wear,18');

  // Full Edit Drawer
  const [editing, setEditing] = useState<AdminProductRow | null>(null);
  const [editTab, setEditTab] = useState<'general' | 'pricing' | 'gallery' | 'variants' | 'seo'>('general');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ products: AdminProductRow[] }>('/api/admin/products', { useAdminToken: true }),
        apiFetch<{ collections: Array<{ id: number; name: string }> }>('/api/admin/collections', { useAdminToken: true }).catch(() => ({ collections: [] })),
      ]);
      setProducts(pRes.products);
      setCollections(cRes.collections || []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load products', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (openNewTrigger && openNewTrigger > 0) setCreateOpen(true);
  }, [openNewTrigger]);

  const filtered = products.filter((p) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku_prefix.toLowerCase().includes(q) ||
      p.category_name.toLowerCase().includes(q) ||
      p.brand_name.toLowerCase().includes(q);
    const isPub = p.active === 1 && p.status !== 'draft';
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'published' ? isPub : !isPub);
    return matchesSearch && matchesStatus;
  });

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkAction = async (action: 'publish' | 'unpublish' | 'archive' | 'price_percent' | 'stock_set' | 'delete') => {
    if (selectedIds.length === 0) {
      showToast('Select at least one product first', 'info');
      return;
    }
    if (action === 'delete' && !window.confirm(`Delete or archive ${selectedIds.length} selected product(s)?`)) {
      return;
    }
    try {
      await apiFetch('/api/admin/products/bulk-action', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ productIds: selectedIds, action, value: Number(bulkValue) || 0 }),
      });
      setSelectedIds([]);
      await load();
      await refreshBootstrap();
      showToast(`Bulk action "${action}" completed`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bulk action failed', 'error');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCat = categories.find((c) => c.id === newProd.categoryId);
    const catSlug = chosenCat?.slug || '';
    const defaultSizes =
      catSlug === 'footwear'
        ? ['UK 7', 'UK 8', 'UK 9', 'UK 10']
        : ['watches', 'grooming', 'accessories'].includes(catSlug)
          ? ['One Size']
          : ['S', 'M', 'L', 'XL'];

    try {
      await apiFetch('/api/admin/products', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          ...newProd,
          imageUrl: newProd.images[0]?.url || '',
          images: newProd.images,
          sizes: defaultSizes,
          colours: ['Obsidian Black', 'Ivory'],
        }),
      });
      setCreateOpen(false);
      setNewProd({
        name: '',
        skuPrefix: '',
        categoryId: categories[0]?.id || 1,
        brandId: brands[0]?.id || 1,
        basePrice: 2499,
        sellingPrice: 1999,
        costPrice: 0,
        fabric: '100% Cotton',
        occasion: 'Casual wear',
        images: [],
        initialStock: 15,
        description: '',
      });
      await load();
      await refreshBootstrap();
      showToast('Product created');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Create failed', 'error');
    }
  };

  const handleDuplicate = async (id: number) => {
    try {
      await apiFetch(`/api/admin/products/${id}/duplicate`, { method: 'POST', useAdminToken: true, body: JSON.stringify({}) });
      await load();
      showToast('Product duplicated into draft');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Duplicate failed', 'error');
    }
  };

  const handleArchive = async (id: number) => {
    if (!window.confirm('Delete this product? (Products with existing orders will be archived instead.)')) return;
    const res = await apiFetch<{ mode?: string }>(`/api/admin/products/${id}`, { method: 'DELETE', useAdminToken: true });
    await load();
    await refreshBootstrap();
    showToast(res.mode === 'deleted' ? 'Product deleted' : 'Product archived', 'info');
  };

  const handleSaveFullProduct = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/api/admin/products/${editing.id}/full`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          ...editing,
          status: editing.active ? 'published' : 'draft',
        }),
      });
      await apiFetch(`/api/admin/products/${editing.id}/images`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ images: editing.images }),
      });
      await load();
      await refreshBootstrap();
      showToast(`Saved "${editing.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVariant = async (v: AdminVariantRow) => {
    try {
      await apiFetch(`/api/admin/variants/${v.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify(v),
      });
      showToast(`Saved variant ${v.sku}`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Variant update failed', 'error');
    }
  };

  const handleCsvImport = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      showToast('Include header row and at least one product row', 'error');
      return;
    }
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const obj: Record<string, string | number> = {};
      headers.forEach((h, i) => {
        obj[h] = cols[i] || '';
      });
      return {
        name: String(obj.name || ''),
        sku_prefix: String(obj.sku_prefix || ''),
        category: String(obj.category || ''),
        brand: String(obj.brand || ''),
        base_price: Number(obj.base_price) || 1999,
        selling_price: Number(obj.selling_price) || 1499,
        fabric: String(obj.fabric || '100% Cotton'),
        occasion: String(obj.occasion || 'Casual wear'),
        stock: Number(obj.stock) || 12,
      };
    });
    try {
      const res = await apiFetch<{ created: number }>('/api/admin/products/bulk-csv', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ rows }),
      });
      setCsvOpen(false);
      await load();
      await refreshBootstrap();
      showToast(`Imported ${res.created} product(s) from CSV`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'CSV import failed', 'error');
    }
  };

  const exportCsv = () => {
    const header = 'id,sku_prefix,name,category,brand,base_price,selling_price,cost_price,discount_pct,total_stock,status';
    const body = products.map((p) =>
      [p.id, p.sku_prefix, `"${p.name.replace(/"/g, '""')}"`, p.category_name, p.brand_name, p.base_price, p.selling_price, p.cost_price ?? 0, p.discount_pct, p.total_stock, p.active ? 'published' : 'draft'].join(',')
    );
    const blob = new Blob([[header, ...body].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fexo-products-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Product Catalog & Merchandising</h2>
          <p className="text-xs text-[#52525B]">Manage SKUs, multi-image galleries, variants, pricing, bulk actions, and CSV import/export.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportCsv} className="inline-flex h-9 items-center gap-1.5 rounded border border-[#E8E8E8] px-3 text-xs font-semibold hover:bg-[#F5F2EC]">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button onClick={() => setCsvOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded border border-[#E8E8E8] px-3 text-xs font-semibold hover:bg-[#F5F2EC]">
            <Upload className="h-3.5 w-3.5" /> Bulk CSV Import
          </button>
          <button onClick={() => setCreateOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded bg-[#111111] px-4 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" /> Add Product
          </button>
        </div>
      </div>

      {/* Filter & Bulk Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E8E8E8] bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#A1A1AA]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, brand..."
              className="h-8 w-64 rounded border border-[#E8E8E8] pl-8 pr-3 text-xs"
            />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'published' | 'draft')} className="h-8 rounded border border-[#E8E8E8] px-2.5 text-xs">
            <option value="all">All Status ({products.length})</option>
            <option value="published">Published</option>
            <option value="draft">Draft / Inactive</option>
          </select>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-[#C9BBA8] bg-[#F5F2EC] px-3 py-1.5 text-xs">
            <span className="font-bold text-[#111111]">{selectedIds.length} selected</span>
            <button onClick={() => handleBulkAction('publish')} className="rounded bg-[#111111] px-2.5 py-1 text-[11px] text-white">Publish</button>
            <button onClick={() => handleBulkAction('unpublish')} className="rounded border border-[#111111] px-2.5 py-1 text-[11px]">Unpublish</button>
            <input value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className="h-7 w-14 rounded border border-[#E8E8E8] bg-white px-1.5 text-center font-mono text-[11px]" />
            <button onClick={() => handleBulkAction('price_percent')} className="rounded border border-[#E8E8E8] bg-white px-2 py-1 text-[11px]">Price %</button>
            <button onClick={() => handleBulkAction('stock_set')} className="rounded border border-[#E8E8E8] bg-white px-2 py-1 text-[11px]">Set Stock</button>
            <button onClick={() => handleBulkAction('delete')} className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">Delete Selected</button>
          </div>
        )}
      </div>

      {/* Product Table */}
      <div className="overflow-x-auto rounded-md border border-[#E8E8E8] bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
              <th className="p-3 w-8">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selectedIds.length === filtered.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((p) => p.id) : [])}
                />
              </th>
              <th className="p-3">Product</th>
              <th className="p-3">SKU</th>
              <th className="p-3">Category / Brand</th>
              <th className="p-3 text-right">Price</th>
              <th className="p-3 text-right">Stock</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F0F0]">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-[#FAFAFA]">
                <td className="p-3">
                  <input type="checkbox" checked={selectedIds.includes(p.id)} onChange={() => toggleSelect(p.id)} />
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-3">
                    {p.images?.[0]?.url ? (
                      <img src={p.images[0].url} alt={p.name} className="h-10 w-8 rounded object-cover border border-[#E8E8E8]" />
                    ) : (
                      <div className="h-10 w-8 rounded bg-[#F5F2EC] border border-[#E8E8E8]" />
                    )}
                    <div>
                      <p className="font-semibold text-[#111111]">{p.name}</p>
                      <p className="text-[11px] text-[#52525B]">{p.variants?.length || 0} variants</p>
                    </div>
                  </div>
                </td>
                <td className="p-3 font-mono text-[11px] text-[#52525B]">{p.sku_prefix}</td>
                <td className="p-3 text-[#52525B]">
                  {p.category_name} · <span className="font-semibold text-[#111111]">{p.brand_name}</span>
                </td>
                <td className="p-3 text-right font-mono tabular-nums">
                  <div>
                    <span className="font-bold text-[#111111]">{formatINR(p.selling_price)}</span>
                    {p.discount_pct > 0 && <span className="ml-1 text-[10px] text-[#8A7356]">(-{p.discount_pct}%)</span>}
                  </div>
                  {(p.cost_price ?? 0) > 0 && (
                    <div className="text-[10px] text-[#52525B]" title="Admin-only purchase cost">
                      Cost: {formatINR(p.cost_price || 0)}
                    </div>
                  )}
                </td>
                <td className={`p-3 text-right font-mono tabular-nums font-semibold ${p.total_stock <= 5 ? 'text-red-600' : 'text-[#111111]'}`}>
                  {p.total_stock}
                </td>
                <td className="p-3">
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${p.active ? 'bg-emerald-100 text-emerald-800' : 'bg-[#F5F2EC] text-[#52525B]'}`}>
                    {p.active ? 'Published' : 'Draft'}
                  </span>
                </td>
                <td className="p-3 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button onClick={() => { setEditing(JSON.parse(JSON.stringify(p))); setEditTab('general'); }} className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]" title="Full Edit">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => handleDuplicate(p.id)} className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]" title="Duplicate">
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => handleArchive(p.id)} className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50" title="Archive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create Product Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCreateProduct} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-md bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <h3 className="font-serif text-xl font-semibold">Add New FEXO Product</h3>
              <button type="button" onClick={() => setCreateOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">Product Name</label>
                <input value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} placeholder="Product Name" className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">SKU Prefix</label>
                <input value={newProd.skuPrefix} onChange={(e) => setNewProd({ ...newProd, skuPrefix: e.target.value })} placeholder="SKU Prefix (e.g. FX-SLK)" className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">Category</label>
                <select value={newProd.categoryId} onChange={(e) => setNewProd({ ...newProd, categoryId: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">Brand</label>
                <select value={newProd.brandId} onChange={(e) => setNewProd({ ...newProd, brandId: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                  {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">MRP (₹)</label>
                <input type="number" value={newProd.basePrice} onChange={(e) => setNewProd({ ...newProd, basePrice: Number(e.target.value) })} placeholder="MRP" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">Selling Price (₹)</label>
                <input type="number" value={newProd.sellingPrice} onChange={(e) => setNewProd({ ...newProd, sellingPrice: Number(e.target.value) })} placeholder="Selling Price" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                  Purchase Price / Cost (₹) <span className="font-normal text-[#8A7356]">(Admin Only)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={newProd.costPrice}
                  onChange={(e) => setNewProd({ ...newProd, costPrice: Math.max(0, Number(e.target.value)) })}
                  placeholder="Purchase / Cost Price"
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
                {newProd.costPrice > 0 && newProd.sellingPrice > 0 && (
                  <p className="mt-1 text-[10px] text-[#52525B]">
                    Est. margin: {formatINR(newProd.sellingPrice - newProd.costPrice)} ({Math.round(((newProd.sellingPrice - newProd.costPrice) / newProd.sellingPrice) * 100)}%)
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">Initial Stock / Variant</label>
                <input type="number" value={newProd.initialStock} onChange={(e) => setNewProd({ ...newProd, initialStock: Number(e.target.value) })} placeholder="Initial Stock / Variant" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
              </div>
              <div className="sm:col-span-2">
                <ProductImagesEditor
                  images={newProd.images}
                  onChange={(images) => setNewProd({ ...newProd, images })}
                  defaultAltText={newProd.name}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">Description</label>
                <textarea rows={3} value={newProd.description} onChange={(e) => setNewProd({ ...newProd, description: e.target.value })} placeholder="Product description" className="w-full rounded border border-[#E8E8E8] p-2.5" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded border border-[#E8E8E8] px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white">Create Product</button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV Modal */}
      {csvOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-md bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <h3 className="font-serif text-xl font-semibold">Bulk Product CSV Import</h3>
              <button onClick={() => setCsvOpen(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-[#52525B]">Paste CSV rows or upload a `.csv` file with columns: `name,sku_prefix,category,brand,base_price,selling_price,fabric,occasion,stock`</p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                file.text().then(setCsvText);
              }}
              className="text-xs"
            />
            <textarea rows={7} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full rounded border border-[#E8E8E8] p-3 font-mono text-xs" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setCsvOpen(false)} className="rounded border border-[#E8E8E8] px-4 py-2 text-xs font-semibold">Cancel</button>
              <button onClick={handleCsvImport} className="rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white">Import Products</button>
            </div>
          </div>
        </div>
      )}

      {/* Full Edit Drawer */}
      {editing && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="flex h-full w-full max-w-3xl flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] px-6 py-4">
              <div>
                <span className="font-mono text-[11px] text-[#52525B]">{editing.sku_prefix}</span>
                <h3 className="font-serif text-xl font-semibold text-[#111111]">{editing.name}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button disabled={saving} onClick={handleSaveFullProduct} className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white">
                  <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Changes'}
                </button>
                <button onClick={() => setEditing(null)} className="rounded p-1.5 hover:bg-[#F5F2EC]"><X className="h-4 w-4" /></button>
              </div>
            </div>

            <div className="flex gap-4 border-b border-[#E8E8E8] px-6 text-xs font-semibold">
              {(['general', 'pricing', 'gallery', 'variants', 'seo'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setEditTab(t)}
                  className={`border-b-2 py-3 uppercase tracking-wider ${editTab === t ? 'border-[#111111] text-[#111111]' : 'border-transparent text-[#52525B]'}`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6 text-xs space-y-4">
              {editTab === 'general' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Name</label>
                    <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Slug</label>
                    <input value={editing.slug} onChange={(e) => setEditing({ ...editing, slug: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">SKU Prefix</label>
                    <input value={editing.sku_prefix} onChange={(e) => setEditing({ ...editing, sku_prefix: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Barcode / EAN</label>
                    <input value={editing.barcode || ''} onChange={(e) => setEditing({ ...editing, barcode: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Category</label>
                    <select value={editing.category_id} onChange={(e) => setEditing({ ...editing, category_id: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Brand</label>
                    <select value={editing.brand_id} onChange={(e) => setEditing({ ...editing, brand_id: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                      {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Collection</label>
                    <select value={editing.collection_id || ''} onChange={(e) => setEditing({ ...editing, collection_id: e.target.value ? Number(e.target.value) : null })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                      <option value="">None</option>
                      {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Publish Status</label>
                    <select value={editing.active ? 'published' : 'draft'} onChange={(e) => setEditing({ ...editing, active: e.target.value === 'published' ? 1 : 0 })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                      <option value="published">Published (Live)</option>
                      <option value="draft">Draft (Hidden)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Short Description</label>
                    <input value={editing.short_description || ''} onChange={(e) => setEditing({ ...editing, short_description: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Full Editorial Description</label>
                    <textarea rows={4} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-3" />
                  </div>
                </div>
              )}

              {editTab === 'pricing' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">MRP / Base Price (₹)</label>
                    <input type="number" value={editing.base_price} onChange={(e) => setEditing({ ...editing, base_price: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Selling Price (₹)</label>
                    <input type="number" value={editing.selling_price} onChange={(e) => setEditing({ ...editing, selling_price: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">
                      Purchase Price / Cost (₹) <span className="font-normal text-[#8A7356]">(Admin Only)</span>
                    </label>
                    <input type="number" min={0} value={editing.cost_price || 0} onChange={(e) => setEditing({ ...editing, cost_price: Math.max(0, Number(e.target.value)) })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Tax Category</label>
                    <input value={editing.tax_category || 'Apparel GST 5%'} onChange={(e) => setEditing({ ...editing, tax_category: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Currency</label>
                    <input value={editing.currency || 'INR'} onChange={(e) => setEditing({ ...editing, currency: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Low Stock Alert Threshold</label>
                    <input type="number" value={editing.low_stock_threshold ?? 5} onChange={(e) => setEditing({ ...editing, low_stock_threshold: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                </div>
              )}

              {editTab === 'gallery' && (
                <div className="space-y-4">
                  <ProductImagesEditor
                    images={editing.images}
                    onChange={(images) => setEditing({ ...editing, images })}
                    defaultAltText={editing.name}
                    defaultSvgType={editing.images[0]?.svg_type || 'tee'}
                  />
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Runway / Lookbook Video URL</label>
                    <input value={editing.video_url || ''} onChange={(e) => setEditing({ ...editing, video_url: e.target.value })} placeholder="https://.../lookbook.mp4" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                </div>
              )}

              {editTab === 'variants' && (
                <div className="space-y-2.5">
                  <p className="font-bold text-[#111111]">Variant SKU, Price Override & Stock Matrix</p>
                  {editing.variants.map((v, idx) => (
                    <div key={v.id} className="grid gap-2 rounded border border-[#E8E8E8] p-3 sm:grid-cols-12 items-center">
                      <div className="sm:col-span-3 font-medium">
                        {v.size} / {v.colour}
                      </div>
                      <input
                        value={v.sku}
                        onChange={(e) => {
                          const next = [...editing.variants];
                          next[idx] = { ...next[idx], sku: e.target.value };
                          setEditing({ ...editing, variants: next });
                        }}
                        className="h-8 rounded border border-[#E8E8E8] px-2 font-mono text-[11px] sm:col-span-3"
                      />
                      <input
                        type="number"
                        value={v.price_override ?? ''}
                        onChange={(e) => {
                          const next = [...editing.variants];
                          next[idx] = { ...next[idx], price_override: e.target.value ? Number(e.target.value) : null };
                          setEditing({ ...editing, variants: next });
                        }}
                        placeholder="Override ₹"
                        className="h-8 rounded border border-[#E8E8E8] px-2 sm:col-span-2"
                      />
                      <input
                        type="number"
                        value={v.stock_on_hand}
                        onChange={(e) => {
                          const next = [...editing.variants];
                          next[idx] = { ...next[idx], stock_on_hand: Number(e.target.value) };
                          setEditing({ ...editing, variants: next });
                        }}
                        className="h-8 rounded border border-[#E8E8E8] px-2 sm:col-span-2"
                      />
                      <button
                        onClick={() => handleSaveVariant(v)}
                        className="h-8 rounded bg-[#111111] px-2 text-[11px] font-semibold text-white sm:col-span-2"
                      >
                        Save SKU
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {editTab === 'seo' && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Fabric / Key Notes</label>
                      <input value={editing.fabric} onChange={(e) => setEditing({ ...editing, fabric: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Material (Leather / Steel / Sole)</label>
                      <input value={editing.material || ''} onChange={(e) => setEditing({ ...editing, material: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Fit / Silhouette</label>
                      <input value={editing.fit} onChange={(e) => setEditing({ ...editing, fit: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Pattern / Finish</label>
                      <input value={editing.pattern} onChange={(e) => setEditing({ ...editing, pattern: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Sleeve (Apparel)</label>
                      <input value={editing.sleeve || ''} onChange={(e) => setEditing({ ...editing, sleeve: e.target.value })} placeholder="Full Sleeve / Half Sleeve / Not Applicable" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Occasion</label>
                      <input value={editing.occasion} onChange={(e) => setEditing({ ...editing, occasion: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Watch Movement</label>
                      <input value={editing.movement || ''} onChange={(e) => setEditing({ ...editing, movement: e.target.value })} placeholder="Automatic / Swiss Quartz / AMOLED Smart" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Watch Strap Material</label>
                      <input value={editing.strap_material || ''} onChange={(e) => setEditing({ ...editing, strap_material: e.target.value })} placeholder="Italian Calfskin / Stainless Steel" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Watch Dial Colour</label>
                      <input value={editing.dial_colour || ''} onChange={(e) => setEditing({ ...editing, dial_colour: e.target.value })} placeholder="Midnight Sunburst / Obsidian" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Fragrance / Grooming Type</label>
                      <input value={editing.fragrance_type || ''} onChange={(e) => setEditing({ ...editing, fragrance_type: e.target.value })} placeholder="Woody Amber Eau de Parfum / Botanical Wash" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Volume / Size Spec</label>
                      <input value={editing.volume_spec || ''} onChange={(e) => setEditing({ ...editing, volume_spec: e.target.value })} placeholder="100 ml / 40 mm / 5-Piece Set" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold uppercase text-[#52525B]">Tags (comma separated)</label>
                      <input value={editing.tags || ''} onChange={(e) => setEditing({ ...editing, tags: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[
                      { key: 'is_featured', label: 'Featured' },
                      { key: 'is_new_arrival', label: 'New Arrival' },
                      { key: 'is_trending', label: 'Trending' },
                      { key: 'is_best_seller', label: 'Best Seller' },
                      { key: 'is_recommended', label: 'Recommended' },
                    ].map((f) => (
                      <label key={f.key} className="flex items-center gap-2 rounded border border-[#E8E8E8] p-2.5">
                        <input
                          type="checkbox"
                          checked={Boolean(editing[f.key as keyof AdminProductRow])}
                          onChange={(e) => setEditing({ ...editing, [f.key]: e.target.checked ? 1 : 0 })}
                        />
                        {f.label}
                      </label>
                    ))}
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">SEO Title</label>
                    <input value={editing.seo_title || ''} onChange={(e) => setEditing({ ...editing, seo_title: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">SEO Meta Description</label>
                    <textarea rows={3} value={editing.seo_description || ''} onChange={(e) => setEditing({ ...editing, seo_description: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-2.5" />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
