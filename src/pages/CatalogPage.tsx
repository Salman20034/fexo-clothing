import React, { useEffect, useState } from 'react';
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { ProductCardItem } from '../types/store';
import { ProductCard } from '../components/ProductCard';

interface CatalogResponse {
  products: ProductCardItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  facets: {
    brands: Array<{ id: number; name: string; slug: string }>;
    subcategories?: Array<{ id: number; name: string; slug: string }>;
    sizes: Array<{ label: string; category_type: string }>;
    colours: Array<{ name: string; hex_code: string }>;
    fabrics: Array<{ fabric: string }>;
    patterns: Array<{ pattern: string }>;
    fits: Array<{ fit: string }>;
    sleeves?: Array<{ sleeve: string }>;
    materials?: Array<{ material: string }>;
    movements?: Array<{ movement: string }>;
    strapMaterials?: Array<{ strap_material: string }>;
    dialColours?: Array<{ dial_colour: string }>;
    fragranceTypes?: Array<{ fragrance_type: string }>;
    occasions: Array<{ occasion: string }>;
  };
}

interface CatalogPageProps {
  categorySlug?: string;
  collectionSlug?: string;
}

export const CatalogPage: React.FC<CatalogPageProps> = ({ categorySlug = 'all', collectionSlug = '' }) => {
  const { currentPath, navigate, categories } = useStore();
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const searchParams = new URLSearchParams(currentPath.split('?')[1] || '');
  const [subcategory, setSubcategory] = useState(searchParams.get('subcategory') || '');
  const [selectedBrands, setSelectedBrands] = useState<string[]>(
    (searchParams.get('brand') || '').split(',').filter(Boolean)
  );
  const [selectedSizes, setSelectedSizes] = useState<string[]>(
    (searchParams.get('size') || '').split(',').filter(Boolean)
  );
  const [selectedColours, setSelectedColours] = useState<string[]>(
    (searchParams.get('colour') || '').split(',').filter(Boolean)
  );
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') || '');
  const [minDiscount, setMinDiscount] = useState(searchParams.get('minDiscount') || '');
  const [fabric, setFabric] = useState(searchParams.get('fabric') || '');
  const [pattern, setPattern] = useState(searchParams.get('pattern') || '');
  const [fit, setFit] = useState(searchParams.get('fit') || '');
  const [sleeve, setSleeve] = useState(searchParams.get('sleeve') || '');
  const [material, setMaterial] = useState(searchParams.get('material') || '');
  const [movement, setMovement] = useState(searchParams.get('movement') || '');
  const [strapMaterial, setStrapMaterial] = useState(searchParams.get('strap_material') || '');
  const [dialColour, setDialColour] = useState(searchParams.get('dial_colour') || '');
  const [fragranceType, setFragranceType] = useState(searchParams.get('fragrance_type') || '');
  const [occasion, setOccasion] = useState(searchParams.get('occasion') || '');
  const [minRating, setMinRating] = useState(searchParams.get('minRating') || '');
  const [inStockOnly, setInStockOnly] = useState(searchParams.get('inStock') === '1');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'recommended');
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1);

  const activeCollection = collectionSlug || searchParams.get('collection') || '';

  // Sync URL query params when path changes externally (MegaMenu / Search / Occasion click)
  useEffect(() => {
    const sp = new URLSearchParams(currentPath.split('?')[1] || '');
    setSubcategory(sp.get('subcategory') || '');
    setSelectedBrands((sp.get('brand') || '').split(',').filter(Boolean));
    setSelectedSizes((sp.get('size') || '').split(',').filter(Boolean));
    setSelectedColours((sp.get('colour') || '').split(',').filter(Boolean));
    setMinPrice(sp.get('minPrice') || '');
    setMaxPrice(sp.get('maxPrice') || '');
    setMinDiscount(sp.get('minDiscount') || '');
    setFabric(sp.get('fabric') || '');
    setPattern(sp.get('pattern') || '');
    setFit(sp.get('fit') || '');
    setSleeve(sp.get('sleeve') || '');
    setMaterial(sp.get('material') || '');
    setMovement(sp.get('movement') || '');
    setStrapMaterial(sp.get('strap_material') || '');
    setDialColour(sp.get('dial_colour') || '');
    setFragranceType(sp.get('fragrance_type') || '');
    setOccasion(sp.get('occasion') || '');
    setMinRating(sp.get('minRating') || '');
    setInStockOnly(sp.get('inStock') === '1');
    setSearchQuery(sp.get('search') || '');
    setSort(sp.get('sort') || 'recommended');
    setPage(Number(sp.get('page')) || 1);
  }, [currentPath]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (activeCollection) params.set('collection', activeCollection);
    if (categorySlug && categorySlug !== 'all') params.set('category', categorySlug);
    if (subcategory) params.set('subcategory', subcategory);
    if (selectedBrands.length) params.set('brand', selectedBrands.join(','));
    if (selectedSizes.length) params.set('size', selectedSizes.join(','));
    if (selectedColours.length) params.set('colour', selectedColours.join(','));
    if (minPrice) params.set('minPrice', minPrice);
    if (maxPrice) params.set('maxPrice', maxPrice);
    if (minDiscount) params.set('minDiscount', minDiscount);
    if (fabric) params.set('fabric', fabric);
    if (pattern) params.set('pattern', pattern);
    if (fit) params.set('fit', fit);
    if (sleeve) params.set('sleeve', sleeve);
    if (material) params.set('material', material);
    if (movement) params.set('movement', movement);
    if (strapMaterial) params.set('strap_material', strapMaterial);
    if (dialColour) params.set('dial_colour', dialColour);
    if (fragranceType) params.set('fragrance_type', fragranceType);
    if (occasion) params.set('occasion', occasion);
    if (minRating) params.set('minRating', minRating);
    if (inStockOnly) params.set('inStock', '1');
    if (searchQuery) params.set('search', searchQuery);
    params.set('sort', sort);
    params.set('page', String(page));
    params.set('limit', '12');

    apiFetch<CatalogResponse>(`/api/products?${params.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    activeCollection,
    categorySlug,
    subcategory,
    selectedBrands,
    selectedSizes,
    selectedColours,
    minPrice,
    maxPrice,
    minDiscount,
    fabric,
    pattern,
    fit,
    sleeve,
    material,
    movement,
    strapMaterial,
    dialColour,
    fragranceType,
    occasion,
    minRating,
    inStockOnly,
    searchQuery,
    sort,
    page,
  ]);

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setPage(1);
    setter(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  const clearAllFilters = () => {
    setSubcategory('');
    setSelectedBrands([]);
    setSelectedSizes([]);
    setSelectedColours([]);
    setMinPrice('');
    setMaxPrice('');
    setMinDiscount('');
    setFabric('');
    setPattern('');
    setFit('');
    setSleeve('');
    setMaterial('');
    setMovement('');
    setStrapMaterial('');
    setDialColour('');
    setFragranceType('');
    setOccasion('');
    setMinRating('');
    setInStockOnly(false);
    setSearchQuery('');
    setPage(1);
    if (collectionSlug) {
      navigate(`/collection/${collectionSlug}`);
    } else {
      navigate(categorySlug !== 'all' ? `/shop/${categorySlug}` : '/shop');
    }
  };

  const activeCategoryObj = categories.find((c) => c.slug === categorySlug);
  const formattedCollection = activeCollection
    ? activeCollection.replace(/-/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
    : '';
  const headingTitle = searchQuery
    ? `Search: “${searchQuery}”`
    : formattedCollection
      ? `${formattedCollection} Collection`
      : categorySlug === 'collections'
        ? 'Curated Collections'
        : subcategory
          ? `${activeCategoryObj?.name || ''} · ${subcategory}`
          : activeCategoryObj?.name || "All Men's Catalog";

  const hideSizes = ['watches', 'grooming', 'accessories'].includes(categorySlug);
  const filteredSizes = (data?.facets.sizes || []).filter((sz) => {
    if (categorySlug === 'footwear') return sz.category_type === 'footwear';
    if (categorySlug === 'clothing' || categorySlug === 'sports-lifestyle') {
      return sz.category_type !== 'footwear' && sz.label !== 'One Size';
    }
    return sz.label !== 'One Size';
  });

  const filterSidebarContent = (
    <div className="space-y-6 text-xs">
      <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#111111]">Filters</span>
        <button onClick={clearAllFilters} className="font-semibold text-[#111111] underline underline-offset-4 hover:text-zinc-600">
          Clear All
        </button>
      </div>

      {/* Category */}
      <div>
        <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">Category</h4>
        <div className="space-y-1.5">
          <button
            onClick={() => navigate('/shop')}
            className={`block text-left ${categorySlug === 'all' && !activeCollection ? 'font-bold text-[#111111] underline decoration-[#C9BBA8] decoration-2 underline-offset-4' : 'text-zinc-600 hover:text-[#111111]'}`}
          >
            All Men&apos;s
          </button>
          {categories
            .filter((c) => !['new-arrivals', 'sale', 'collections'].includes(c.slug))
            .map((cat) => (
              <button
                key={cat.id}
                onClick={() => navigate(`/shop/${cat.slug}`)}
                className={`block text-left ${categorySlug === cat.slug ? 'font-bold text-[#111111] underline decoration-[#C9BBA8] decoration-2 underline-offset-4' : 'text-zinc-600 hover:text-[#111111]'}`}
              >
                {cat.name}
              </button>
            ))}
        </div>
      </div>

      {/* Subcategories when viewing a category */}
      {data?.facets.subcategories && data.facets.subcategories.length > 0 && (
        <div className="border-t border-[#E8E8E8] pt-4">
          <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">Subcategory</h4>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => {
                setSubcategory('');
                setPage(1);
              }}
              className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                !subcategory
                  ? 'border-[#111111] bg-[#111111] text-white'
                  : 'border-[#E8E8E8] bg-white text-zinc-700 hover:border-[#111111]'
              }`}
            >
              All
            </button>
            {data.facets.subcategories.map((sub) => (
              <button
                key={sub.id}
                onClick={() => {
                  setSubcategory(subcategory === sub.name ? '' : sub.name);
                  setPage(1);
                }}
                className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  subcategory === sub.name
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#E8E8E8] bg-white text-zinc-700 hover:border-[#111111]'
                }`}
              >
                {sub.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Brand */}
      {data?.facets.brands && (
        <div className="border-t border-[#E8E8E8] pt-4">
          <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">Label</h4>
          <div className="space-y-2 max-h-44 overflow-y-auto">
            {data.facets.brands.map((b) => (
              <label key={b.id} className="flex cursor-pointer items-center gap-2 text-zinc-700">
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(b.slug)}
                  onChange={() => toggleItem(selectedBrands, b.slug, setSelectedBrands)}
                  className="h-3.5 w-3.5 accent-[#111111]"
                />
                <span>{b.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Price Range */}
      <div className="border-t border-[#E8E8E8] pt-4">
        <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">Price</h4>
        <div className="space-y-1.5">
          {[
            { label: 'All Prices', min: '', max: '' },
            { label: 'Under ₹1,999', min: '', max: '1999' },
            { label: '₹2,000 – ₹4,999', min: '2000', max: '4999' },
            { label: '₹5,000 & Above', min: '5000', max: '' },
          ].map((range) => {
            const active = minPrice === range.min && maxPrice === range.max;
            return (
              <button
                key={range.label}
                onClick={() => {
                  setMinPrice(range.min);
                  setMaxPrice(range.max);
                  setPage(1);
                }}
                className={`block text-left ${active ? 'font-bold text-[#111111] underline decoration-[#C9BBA8] decoration-2 underline-offset-4' : 'text-zinc-600 hover:text-[#111111]'}`}
              >
                {range.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Size (Category-aware: UK sizes for Footwear, Apparel sizes for Clothing, Hidden for Watches/Grooming/Accessories) */}
      {!hideSizes && filteredSizes.length > 0 && (
        <div className="border-t border-[#E8E8E8] pt-4">
          <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">
            {categorySlug === 'footwear' ? 'UK Shoe Size' : 'Size'}
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {filteredSizes.slice(0, 14).map((sz) => {
              const active = selectedSizes.includes(sz.label);
              return (
                <button
                  key={sz.label}
                  onClick={() => toggleItem(selectedSizes, sz.label, setSelectedSizes)}
                  className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[#111111] bg-[#111111] text-white'
                      : 'border-[#E8E8E8] bg-white text-zinc-700 hover:border-[#111111]'
                  }`}
                >
                  {sz.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Colour */}
      {data?.facets.colours && (
        <div className="border-t border-[#E8E8E8] pt-4">
          <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">Colour</h4>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {data.facets.colours.map((col) => (
              <label key={col.name} className="flex cursor-pointer items-center gap-2 text-zinc-700">
                <input
                  type="checkbox"
                  checked={selectedColours.includes(col.name)}
                  onChange={() => toggleItem(selectedColours, col.name, setSelectedColours)}
                  className="h-3.5 w-3.5 accent-[#111111]"
                />
                <span
                  className="h-3 w-3 rounded-full border border-zinc-300 shrink-0"
                  style={{ backgroundColor: col.hex_code }}
                />
                <span className="truncate">{col.name}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Discount */}
      <div className="border-t border-[#E8E8E8] pt-4">
        <h4 className="mb-2.5 font-bold uppercase tracking-wider text-[#111111]">Discount Range</h4>
        <div className="space-y-1.5">
          {[
            { label: 'Any Discount', val: '' },
            { label: '10% and above', val: '10' },
            { label: '25% and above', val: '25' },
            { label: '35% and above', val: '35' },
          ].map((d) => (
            <label key={d.label} className="flex cursor-pointer items-center gap-2 text-zinc-700">
              <input
                type="radio"
                name="discountFilter"
                checked={minDiscount === d.val}
                onChange={() => {
                  setMinDiscount(d.val);
                  setPage(1);
                }}
                className="accent-[#111111]"
              />
              <span>{d.label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Category-Aware Attributes */}
      <div className="border-t border-[#E8E8E8] pt-4 space-y-3">
        {data?.facets.occasions && data.facets.occasions.length > 0 && (
          <div>
            <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Occasion</label>
            <select
              value={occasion}
              onChange={(e) => {
                setOccasion(e.target.value);
                setPage(1);
              }}
              className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Occasions</option>
              {data.facets.occasions.map((o) => (
                <option key={o.occasion} value={o.occasion}>
                  {o.occasion}
                </option>
              ))}
            </select>
          </div>
        )}

        {(categorySlug === 'watches' || (data?.facets.movements && data.facets.movements.length > 0)) &&
          data?.facets.movements &&
          data.facets.movements.length > 0 && (
            <>
              <div>
                <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Movement</label>
                <select
                  value={movement}
                  onChange={(e) => {
                    setMovement(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Movements</option>
                  {data.facets.movements.map((m) => (
                    <option key={m.movement} value={m.movement}>
                      {m.movement}
                    </option>
                  ))}
                </select>
              </div>
              {data.facets.strapMaterials && data.facets.strapMaterials.length > 0 && (
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Strap Material</label>
                  <select
                    value={strapMaterial}
                    onChange={(e) => {
                      setStrapMaterial(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="">All Straps</option>
                    {data.facets.strapMaterials.map((s) => (
                      <option key={s.strap_material} value={s.strap_material}>
                        {s.strap_material}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {data.facets.dialColours && data.facets.dialColours.length > 0 && (
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Dial Colour</label>
                  <select
                    value={dialColour}
                    onChange={(e) => {
                      setDialColour(e.target.value);
                      setPage(1);
                    }}
                    className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="">All Dial Colours</option>
                    {data.facets.dialColours.map((d) => (
                      <option key={d.dial_colour} value={d.dial_colour}>
                        {d.dial_colour}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

        {data?.facets.fragranceTypes && data.facets.fragranceTypes.length > 0 && (
          <div>
            <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">
              Fragrance / Formula
            </label>
            <select
              value={fragranceType}
              onChange={(e) => {
                setFragranceType(e.target.value);
                setPage(1);
              }}
              className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Types</option>
              {data.facets.fragranceTypes.map((f) => (
                <option key={f.fragrance_type} value={f.fragrance_type}>
                  {f.fragrance_type}
                </option>
              ))}
            </select>
          </div>
        )}

        {data?.facets.materials && data.facets.materials.length > 0 && (
          <div>
            <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Material</label>
            <select
              value={material}
              onChange={(e) => {
                setMaterial(e.target.value);
                setPage(1);
              }}
              className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Materials</option>
              {data.facets.materials.map((m) => (
                <option key={m.material} value={m.material}>
                  {m.material}
                </option>
              ))}
            </select>
          </div>
        )}

        {!['watches', 'grooming'].includes(categorySlug) && (
          <>
            {data?.facets.fits && data.facets.fits.length > 0 && (
              <div>
                <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Fit</label>
                <select
                  value={fit}
                  onChange={(e) => {
                    setFit(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Fits</option>
                  {data.facets.fits.map((f) => (
                    <option key={f.fit} value={f.fit}>
                      {f.fit}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {data?.facets.sleeves && data.facets.sleeves.length > 0 && (
              <div>
                <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Sleeve</label>
                <select
                  value={sleeve}
                  onChange={(e) => {
                    setSleeve(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Sleeves</option>
                  {data.facets.sleeves.map((s) => (
                    <option key={s.sleeve} value={s.sleeve}>
                      {s.sleeve}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {data?.facets.patterns && data.facets.patterns.length > 0 && (
              <div>
                <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Pattern</label>
                <select
                  value={pattern}
                  onChange={(e) => {
                    setPattern(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Patterns</option>
                  {data.facets.patterns.map((p) => (
                    <option key={p.pattern} value={p.pattern}>
                      {p.pattern}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {data?.facets.fabrics && data.facets.fabrics.length > 0 && (
              <div>
                <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Fabric</label>
                <select
                  value={fabric}
                  onChange={(e) => {
                    setFabric(e.target.value);
                    setPage(1);
                  }}
                  className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">All Fabrics</option>
                  {data.facets.fabrics.map((f) => (
                    <option key={f.fabric} value={f.fabric}>
                      {f.fabric}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        )}
      </div>

      {/* Availability & Customer Rating */}
      <div className="border-t border-[#E8E8E8] pt-4 space-y-2.5">
        <label className="flex cursor-pointer items-center gap-2 font-semibold text-zinc-700">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => {
              setInStockOnly(e.target.checked);
              setPage(1);
            }}
            className="h-3.5 w-3.5 accent-[#111111]"
          />
          <span>In Stock Only</span>
        </label>

        <div>
          <label className="block font-bold uppercase tracking-wider text-[#111111] mb-1">Customer Rating</label>
          <select
            value={minRating}
            onChange={(e) => {
              setMinRating(e.target.value);
              setPage(1);
            }}
            className="w-full rounded border border-[#E8E8E8] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">All Ratings</option>
            <option value="4.5">4.5★ &amp; above</option>
            <option value="4">4.0★ &amp; above</option>
            <option value="3">3.0★ &amp; above</option>
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-xs text-zinc-500">
        <button onClick={() => navigate('/')} className="hover:text-[#111111]">
          Home
        </button>
        <span>/</span>
        <button onClick={() => navigate('/shop')} className="hover:text-[#111111]">
          Shop
        </button>
        {formattedCollection ? (
          <>
            <span>/</span>
            <span className="font-semibold text-[#111111]">{formattedCollection}</span>
          </>
        ) : (
          categorySlug !== 'all' && (
            <>
              <span>/</span>
              <span className="font-semibold text-[#111111]">
                {activeCategoryObj?.name || (categorySlug === 'collections' ? 'Collections' : categorySlug)}
              </span>
            </>
          )
        )}
        {subcategory && (
          <>
            <span>/</span>
            <span className="font-semibold text-[#111111]">{subcategory}</span>
          </>
        )}
      </nav>

      {/* Heading & Sort Row */}
      <div className="mt-4 flex flex-col gap-4 border-b border-[#E8E8E8] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">{headingTitle}</h1>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            {data ? `${data.total} styles found` : 'Loading catalog...'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileFiltersOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-3 py-2 text-xs font-semibold text-[#111111] lg:hidden"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
          </button>

          <div className="relative flex items-center">
            <label htmlFor="sortSelect" className="mr-2 text-xs text-zinc-500">
              Sort by:
            </label>
            <select
              id="sortSelect"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="appearance-none rounded border border-[#E8E8E8] bg-white py-2 pl-3 pr-8 text-xs font-semibold text-[#111111] focus:border-[#111111] focus:outline-none"
            >
              <option value="recommended">Recommended</option>
              <option value="newest">What&apos;s New</option>
              <option value="popularity">Popularity</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="rating">Customer Rating</option>
              <option value="discount">Better Discount</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-zinc-500" />
          </div>
        </div>
      </div>

      {/* Main Split: Filter Sidebar + Product Grid */}
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 xl:col-span-2 lg:block">{filterSidebarContent}</aside>

        <div className="lg:col-span-9 xl:col-span-10">
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4 lg:gap-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="space-y-2.5">
                  <div className="aspect-[3/4] animate-pulse bg-zinc-100" />
                  <div className="h-3 w-1/3 animate-pulse bg-zinc-100" />
                  <div className="h-4 w-3/4 animate-pulse bg-zinc-100" />
                </div>
              ))}
            </div>
          ) : data && data.products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4 lg:gap-6">
                {data.products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              {/* Pagination */}
              {data.totalPages > 1 && (
                <div className="mt-10 flex items-center justify-center gap-2 border-t border-[#E8E8E8] pt-6">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-[#E8E8E8] px-4 py-2 text-xs font-semibold text-[#111111] disabled:opacity-40 hover:border-[#111111]"
                  >
                    Previous
                  </button>
                  <span className="px-3 text-xs font-medium text-zinc-600 tabular-nums">
                    Page {page} of {data.totalPages}
                  </span>
                  <button
                    disabled={page >= data.totalPages}
                    onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                    className="rounded border border-[#E8E8E8] px-4 py-2 text-xs font-semibold text-[#111111] disabled:opacity-40 hover:border-[#111111]"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            /* No-Result Recommendations */
            <div className="rounded-lg border border-[#E8E8E8] bg-[#F5F2EC] p-10 text-center">
              <h2 className="font-serif text-2xl font-semibold text-[#111111]">No exact styles matched your filters</h2>
              <p className="mt-2 text-xs text-zinc-600">
                Try clearing a few filters or explore our curated FEXO collections below.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  onClick={clearAllFilters}
                  className="rounded bg-[#111111] px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  Reset Filters
                </button>
                <button
                  onClick={() => navigate('/shop/clothing')}
                  className="rounded border border-[#E8E8E8] bg-white px-5 py-2.5 text-xs font-semibold text-[#111111]"
                >
                  Shop Clothing
                </button>
                <button
                  onClick={() => navigate('/shop/footwear')}
                  className="rounded border border-[#E8E8E8] bg-white px-5 py-2.5 text-xs font-semibold text-[#111111]"
                >
                  Shop Footwear
                </button>
                <button
                  onClick={() => navigate('/shop/watches')}
                  className="rounded border border-[#E8E8E8] bg-white px-5 py-2.5 text-xs font-semibold text-[#111111]"
                >
                  Shop Watches
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filters Drawer */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileFiltersOpen(false)} />
          <div className="relative z-10 h-full w-80 max-w-[85vw] overflow-y-auto bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-bold text-[#111111]">Refine Results</span>
              <button onClick={() => setMobileFiltersOpen(false)}>
                <X className="h-5 w-5 text-zinc-500" />
              </button>
            </div>
            {filterSidebarContent}
            <button
              onClick={() => setMobileFiltersOpen(false)}
              className="mt-6 w-full rounded bg-[#111111] py-2.5 text-xs font-semibold text-white"
            >
              Apply Filters
            </button>
          </div>
        </div>
      )}
    </main>
  );
};
