import React, { useEffect, useState } from 'react';
import {
  Check,
  Heart,
  Maximize2,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type {
  ProductCardItem,
  ProductDetail,
  ProductImage,
  ProductReview,
  ProductVariant,
} from '../types/store';
import { ProductVisual } from '../components/ProductVisual';
import { ProductCard } from '../components/ProductCard';

interface PdpPayload {
  product: ProductDetail;
  images: ProductImage[];
  variants: ProductVariant[];
  reviews: ProductReview[];
  related: ProductCardItem[];
  similar: ProductCardItem[];
}

export const ProductDetailPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { navigate, addToBag, toggleWishlist, wishlistIds, user, setAuthModalOpen, showToast } = useStore();
  const [data, setData] = useState<PdpPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedColour, setSelectedColour] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number } | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  const [pincode, setPincode] = useState('');
  const [pincodeStatus, setPincodeStatus] = useState<{
    serviceable: boolean;
    deliveryBy: string;
    codAvailable: boolean;
  } | null>(null);
  const [pincodeError, setPincodeError] = useState('');

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [sizeError, setSizeError] = useState('');

  const loadProduct = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<PdpPayload>(`/api/products/${encodeURIComponent(slug)}`);
      setData(res);
      const firstVariant = res.variants.find((v) => v.available_stock > 0) || res.variants[0];
      if (firstVariant) {
        setSelectedColour(firstVariant.colour_name);
        setSelectedSize(''); // Require explicit size selection unless only One Size
        if (res.variants.every((v) => v.size_label === 'One Size')) {
          setSelectedSize('One Size');
        }
      }
      setActiveImageIdx(0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load product');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProduct();
  }, [slug]);

  if (loading) {
    return (
      <main className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7 aspect-[4/5] animate-pulse bg-zinc-100" />
          <div className="lg:col-span-5 space-y-4">
            <div className="h-4 w-1/3 animate-pulse bg-zinc-100" />
            <div className="h-8 w-3/4 animate-pulse bg-zinc-100" />
            <div className="h-6 w-1/4 animate-pulse bg-zinc-100" />
          </div>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#111111]">Style Unavailable</h1>
        <p className="mt-2 text-sm text-zinc-600">{error || 'This product could not be found.'}</p>
        <button
          onClick={() => navigate('/shop')}
          className="mt-6 rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
        >
          Back to Catalog
        </button>
      </main>
    );
  }

  const { product, images, variants, reviews, related, similar } = data;
  const catSlug = product.category_slug;
  const isFootwear = catSlug === 'footwear';
  const isWatch = catSlug === 'watches';
  const isGrooming = catSlug === 'grooming';
  const isOneSizeOnly = variants.length > 0 && variants.every((v) => v.size_label === 'One Size');
  const showSizeSelector = !isOneSizeOnly && !isWatch && !isGrooming;

  const colours = Array.from(
    new Map(variants.map((v) => [v.colour_name, { name: v.colour_name, hex: v.colour_hex }])).values()
  );
  const sizesForColour = variants.filter((v) => v.colour_name === selectedColour);
  const activeVariant = sizesForColour.find((v) => v.size_label === selectedSize) || null;
  const activeColourHex = colours.find((c) => c.name === selectedColour)?.hex || '#5D6B58';

  const currentImg = images[activeImageIdx] || images[0];
  const angleForIdx = (img: ProductImage | undefined): 'front' | 'back' | 'detail' => {
    if (!img || img.url) return 'front';
    if (img.angle_label.toLowerCase().includes('back')) return 'back';
    if (img.angle_label.toLowerCase().includes('fabric') || img.angle_label.toLowerCase().includes('detail')) return 'detail';
    return 'front';
  };

  const handleAddToBag = async () => {
    if (!selectedSize || !activeVariant) {
      setSizeError('Please select a size before adding to your bag.');
      return;
    }
    setSizeError('');
    if (quantity < 1 || quantity > activeVariant.available_stock) {
      setSizeError(`Only ${activeVariant.available_stock} units available in this size.`);
      return;
    }
    await addToBag(activeVariant.id, quantity);
  };

  const checkPincode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPincodeError('');
    setPincodeStatus(null);
    try {
      const res = await apiFetch<{ serviceable: boolean; deliveryBy: string; codAvailable: boolean }>(
        `/api/pincode/${encodeURIComponent(pincode.trim())}`
      );
      setPincodeStatus(res);
    } catch (err: unknown) {
      setPincodeError(err instanceof Error ? err.message : 'Invalid PIN code');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setSubmittingReview(true);
    try {
      await apiFetch(`/api/products/${product.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: reviewRating, title: reviewTitle, comment: reviewComment }),
      });
      setReviewTitle('');
      setReviewComment('');
      showToast('Thank you for your review');
      await loadProduct();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not post review', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const isSaved = wishlistIds.has(product.id);
  const effectivePrice = activeVariant?.price_override ?? product.selling_price;

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        <button onClick={() => navigate('/')} className="hover:text-[#111111]">Home</button>
        <span>/</span>
        <button onClick={() => navigate(`/shop/${product.category_slug}`)} className="hover:text-[#111111]">
          {product.category_name}
        </button>
        {product.subcategory_name && (
          <>
            <span>/</span>
            <button
              onClick={() => navigate(`/shop/${product.category_slug}?subcategory=${encodeURIComponent(product.subcategory_name!)}`)}
              className="hover:text-[#111111]"
            >
              {product.subcategory_name}
            </button>
          </>
        )}
        <span>/</span>
        <span className="font-semibold text-[#111111]">{product.name}</span>
      </nav>

      {/* Top Product Split */}
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left: Multi-image gallery with zoom & lightbox */}
        <div className="lg:col-span-7">
          <div className="flex flex-col-reverse gap-4 sm:flex-row">
            {/* Thumbnails */}
            <div className="flex gap-3 overflow-x-auto sm:flex-col sm:w-20 shrink-0">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  onClick={() => setActiveImageIdx(idx)}
                  className={`relative aspect-[3/4] w-16 sm:w-full overflow-hidden border transition-colors ${
                    activeImageIdx === idx ? 'border-[#111111] ring-1 ring-[#111111]' : 'border-[#E8E8E8]'
                  }`}
                >
                  <ProductVisual
                    imageUrl={img.url}
                    svgType={img.svg_type}
                    alt={`${product.name} ${img.angle_label}`}
                    colourHex={activeColourHex}
                    angle={angleForIdx(img)}
                  />
                </button>
              ))}
            </div>

            {/* Main Viewport with Hover Zoom */}
            <div
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setZoomOrigin({
                  x: ((e.clientX - rect.left) / rect.width) * 100,
                  y: ((e.clientY - rect.top) / rect.height) * 100,
                });
              }}
              onMouseLeave={() => setZoomOrigin(null)}
              className="relative flex-1 aspect-[3/4] max-h-[680px] overflow-hidden border border-[#E8E8E8] bg-[#F5F2EC] cursor-zoom-in"
            >
              <div
                className="h-full w-full transition-transform duration-200"
                style={
                  zoomOrigin
                    ? {
                        transform: 'scale(1.85)',
                        transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                      }
                    : undefined
                }
              >
                <ProductVisual
                  imageUrl={currentImg?.url}
                  svgType={currentImg?.svg_type}
                  alt={product.name}
                  colourHex={activeColourHex}
                  angle={angleForIdx(currentImg)}
                />
              </div>

              <button
                onClick={() => setLightboxOpen(true)}
                aria-label="Open full-screen preview"
                className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-[#111111] shadow hover:bg-white"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <span className="absolute bottom-3 left-3 bg-white/90 px-2.5 py-1 text-[11px] font-medium text-zinc-700">
                {currentImg?.angle_label || 'Studio View'} · Hover to zoom
              </span>
            </div>
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-24 space-y-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-zinc-500">{product.brand_name}</p>
              <h1 className="mt-1 font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">{product.name}</h1>
              <div className="mt-2 flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1 border border-[#E8E8E8] px-2 py-0.5 font-semibold text-[#111111] tabular-nums">
                  {product.rating_avg.toFixed(1)} <Star className="h-3 w-3 fill-[#111111] text-[#111111]" />
                </span>
                <span className="text-zinc-500">{product.rating_count} Verified Ratings</span>
              </div>
            </div>

            <div className="border-y border-[#E8E8E8] py-4">
              <div className="flex items-baseline gap-3 tabular-nums">
                <span className="text-2xl font-bold text-[#111111]">{formatINR(effectivePrice)}</span>
                {product.discount_pct > 0 && (
                  <>
                    <span className="text-sm text-zinc-400 line-through">MRP {formatINR(product.base_price)}</span>
                    <span className="text-sm font-bold text-[#8A7356]">({product.discount_pct}% OFF)</span>
                  </>
                )}
              </div>
              <p className="mt-1 text-xs font-medium text-emerald-700">Inclusive of all taxes (GST included)</p>
            </div>

            {/* Colour Selector */}
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                Colour: <span className="font-medium text-zinc-600">{selectedColour}</span>
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {colours.map((col) => (
                  <button
                    key={col.name}
                    onClick={() => {
                      setSelectedColour(col.name);
                      setSizeError('');
                      const nextSizes = variants.filter((v) => v.colour_name === col.name);
                      if (isOneSizeOnly || nextSizes.every((v) => v.size_label === 'One Size')) {
                        setSelectedSize(nextSizes[0]?.size_label || 'One Size');
                      } else if (!nextSizes.some((v) => v.size_label === selectedSize && v.available_stock > 0)) {
                        setSelectedSize('');
                      }
                    }}
                    title={col.name}
                    className={`flex items-center gap-2 rounded border px-3 py-1.5 text-xs transition-colors ${
                      selectedColour === col.name
                        ? 'border-[#111111] bg-[#F5F2EC] font-semibold'
                        : 'border-[#E8E8E8] hover:border-zinc-400'
                    }`}
                  >
                    <span className="h-3.5 w-3.5 rounded-full border border-zinc-300" style={{ backgroundColor: col.hex }} />
                    <span>{col.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Category-Aware Size / Edition Selector */}
            {showSizeSelector ? (
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                    {isFootwear ? 'Select UK Size' : 'Select Size'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSizeGuideOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] underline underline-offset-4 hover:text-zinc-600"
                  >
                    <Ruler className="h-3.5 w-3.5" /> {isFootwear ? 'Footwear Size Chart' : 'Size Guide'}
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {sizesForColour.map((v) => {
                    const outOfStock = v.available_stock <= 0;
                    const active = selectedSize === v.size_label;
                    return (
                      <button
                        key={v.id}
                        disabled={outOfStock}
                        onClick={() => {
                          setSelectedSize(v.size_label);
                          setQuantity(1);
                          setSizeError('');
                        }}
                        className={`min-w-12 rounded border px-3.5 py-2 text-xs font-bold transition-colors ${
                          outOfStock
                            ? 'cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-300 line-through'
                            : active
                              ? 'border-[#111111] bg-[#111111] text-white'
                              : 'border-[#E8E8E8] bg-white text-[#111111] hover:border-[#111111]'
                        }`}
                      >
                        {v.size_label}
                      </button>
                    );
                  })}
                </div>
                {activeVariant && (
                  <p className="mt-2 text-xs text-zinc-500 tabular-nums">
                    SKU: <span className="font-mono">{activeVariant.sku}</span> ·{' '}
                    {activeVariant.available_stock <= 5
                      ? `Only ${activeVariant.available_stock} left in stock`
                      : 'In stock & ready to ship'}
                  </p>
                )}
                {sizeError && <p className="mt-2 text-xs font-semibold text-red-600">{sizeError}</p>}
              </div>
            ) : (
              <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC]/50 px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-[#111111]">
                  {product.volume_spec
                    ? `Pack Volume: ${product.volume_spec}`
                    : isWatch
                      ? 'Case Sizing: Standard Precision Fit (Adjustable Strap)'
                      : 'Sizing: One Size · Standard Fit'}
                </p>
                {activeVariant && (
                  <p className="mt-1 text-zinc-500 tabular-nums">
                    SKU: <span className="font-mono">{activeVariant.sku}</span> ·{' '}
                    {activeVariant.available_stock <= 5
                      ? `Only ${activeVariant.available_stock} left in stock`
                      : 'In stock & ready to ship'}
                  </p>
                )}
              </div>
            )}

            {/* Quantity & Primary Actions */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-4">
                <span className="text-xs font-bold uppercase tracking-wider text-[#111111]">Qty</span>
                <div className="inline-flex items-center rounded border border-[#E8E8E8]">
                  <button
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="px-3 py-1.5 text-sm font-semibold hover:bg-[#F5F2EC]"
                  >
                    −
                  </button>
                  <span className="w-9 text-center text-xs font-bold tabular-nums">{quantity}</span>
                  <button
                    onClick={() =>
                      setQuantity((q) => Math.min(activeVariant?.available_stock || 5, Math.min(10, q + 1)))
                    }
                    className="px-3 py-1.5 text-sm font-semibold hover:bg-[#F5F2EC]"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={handleAddToBag}
                  className="flex flex-1 items-center justify-center gap-2 rounded bg-[#111111] py-3.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-zinc-800"
                >
                  <ShoppingBag className="h-4 w-4" /> Add to Bag
                </button>
                <button
                  onClick={() => toggleWishlist(product.id, activeVariant?.id ?? null)}
                  className={`flex items-center justify-center gap-2 rounded border px-5 py-3.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                    isSaved
                      ? 'border-[#111111] bg-[#F5F2EC] text-[#111111]'
                      : 'border-[#E8E8E8] text-[#111111] hover:border-[#111111]'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isSaved ? 'fill-[#111111]' : ''}`} />
                  {isSaved ? 'Wishlisted' : 'Wishlist'}
                </button>
              </div>
            </div>

            {/* Pincode Delivery Checker */}
            <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4">
              <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#111111]">
                <Truck className="h-4 w-4 text-zinc-600" /> Delivery Options
              </p>
              <form onSubmit={checkPincode} className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  placeholder="Enter 6-digit PIN code (e.g. 400050)"
                  className="flex-1 rounded border border-[#E8E8E8] bg-white px-3 py-2 text-xs focus:border-[#111111] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded border border-[#111111] bg-white px-4 py-2 text-xs font-semibold text-[#111111] hover:bg-[#111111] hover:text-white"
                >
                  Check
                </button>
              </form>
              {pincodeError && <p className="mt-2 text-xs text-red-600">{pincodeError}</p>}
              {pincodeStatus && (
                <div className="mt-2.5 space-y-1 text-xs text-emerald-800">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Check className="h-3.5 w-3.5" /> Estimated delivery by {pincodeStatus.deliveryBy}
                  </p>
                  <p className="text-zinc-600">
                    {pincodeStatus.codAvailable ? 'Cash on Delivery available · ' : ''}14-day easy returns &amp; exchanges
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Product Specifications & Policies */}
      <section className="mt-14 grid grid-cols-1 gap-8 border-t border-[#E8E8E8] pt-10 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Product Details &amp; Craft</h2>
          <p className="text-sm leading-relaxed text-zinc-700">{product.description}</p>
          <div className="grid grid-cols-2 gap-4 border-t border-[#E8E8E8] pt-4 text-xs">
            {isWatch ? (
              <>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Movement</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.movement || 'Precision Movement'}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Dial Colour</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.dial_colour || selectedColour}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Strap Material</p>
                  <p className="mt-1 font-semibold text-[#111111]">
                    {product.strap_material || product.material || product.fabric}
                  </p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Case &amp; Crystal</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.material || product.fabric}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Occasion</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.occasion}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Care &amp; Warranty</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.wash_care}</p>
                </div>
              </>
            ) : isGrooming ? (
              <>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Fragrance / Formula</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.fragrance_type || product.pattern}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Net Volume</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.volume_spec || 'Standard Pack'}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Key Notes &amp; Actives</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.fabric}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Suitability</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.fit || "All Men's Types"}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-zinc-400 uppercase tracking-wider">Usage &amp; Storage</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.wash_care}</p>
                </div>
              </>
            ) : isFootwear || catSlug === 'accessories' ? (
              <>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Material</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.material || product.fabric}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Finish / Pattern</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.pattern}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Fit &amp; Silhouette</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.fit}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Occasion</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.occasion}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-zinc-400 uppercase tracking-wider">Care Instructions</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.wash_care}</p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Fabric &amp; Material</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.fabric}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Fit</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.fit}</p>
                </div>
                <div>
                  <p className="text-zinc-400 uppercase tracking-wider">Pattern</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.pattern}</p>
                </div>
                {product.sleeve && product.sleeve !== 'Not Applicable' ? (
                  <div>
                    <p className="text-zinc-400 uppercase tracking-wider">Sleeve</p>
                    <p className="mt-1 font-semibold text-[#111111]">{product.sleeve}</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-zinc-400 uppercase tracking-wider">Occasion</p>
                    <p className="mt-1 font-semibold text-[#111111]">{product.occasion}</p>
                  </div>
                )}
                {product.sleeve && product.sleeve !== 'Not Applicable' && (
                  <div>
                    <p className="text-zinc-400 uppercase tracking-wider">Occasion</p>
                    <p className="mt-1 font-semibold text-[#111111]">{product.occasion}</p>
                  </div>
                )}
                <div className={product.sleeve && product.sleeve !== 'Not Applicable' ? '' : 'col-span-2'}>
                  <p className="text-zinc-400 uppercase tracking-wider">Wash &amp; Care</p>
                  <p className="mt-1 font-semibold text-[#111111]">{product.wash_care}</p>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Delivery &amp; Return Assurance</h2>
          <div className="space-y-3 rounded border border-[#E8E8E8] bg-[#F5F2EC] p-5 text-xs text-zinc-700">
            <p className="flex items-start gap-2.5">
              <Truck className="h-4 w-4 shrink-0 text-[#111111]" />
              <span>
                <strong className="text-[#111111]">Free Express Shipping:</strong> Orders above ₹1,999 ship free across India within 2–5 business days.
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#111111]" />
              <span>
                <strong className="text-[#111111]">14-Day Hassle-Free Returns &amp; Exchanges:</strong> Instant doorstep pickup with full refund or size exchange.
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Customer Reviews */}
      <section className="mt-12 border-t border-[#E8E8E8] pt-10">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">
              Customer Reviews ({reviews.length})
            </h2>
            <div className="mt-5 divide-y divide-[#E8E8E8]">
              {reviews.map((r) => (
                <div key={r.id} className="py-4">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#111111]">
                      {r.rating} <Star className="h-3 w-3 fill-[#111111] text-[#111111]" /> · {r.title}
                    </span>
                    <span className="text-[11px] text-zinc-400">{r.created_at.slice(0, 10)}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">{r.comment}</p>
                  <p className="mt-2 text-[11px] text-zinc-400">
                    {r.reviewer_name} {r.verified_purchase ? '· Verified Buyer' : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <form onSubmit={submitReview} className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#111111]">Write a Review</h3>
              <div>
                <label className="block text-xs font-semibold text-zinc-700">Rating</label>
                <div className="mt-1 flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() => setReviewRating(n)}
                      className={`rounded border px-2.5 py-1 text-xs font-semibold ${
                        reviewRating >= n ? 'border-[#111111] bg-[#111111] text-white' : 'border-[#E8E8E8] bg-white'
                      }`}
                    >
                      {n}★
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700">Headline</label>
                <input
                  type="text"
                  required
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Summary of fit and finish"
                  className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700">Review</label>
                <textarea
                  rows={3}
                  required
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share fabric quality, sizing, and styling feedback"
                  className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={submittingReview}
                className="rounded bg-[#111111] px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                {user ? (submittingReview ? 'Submitting...' : 'Submit Review') : 'Sign In to Review'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Related & Similar Products */}
      {(related.length > 0 || similar.length > 0) && (
        <section className="mt-12 border-t border-[#E8E8E8] pt-10 space-y-10">
          {related.length > 0 && (
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#111111]">Related Styles</h2>
              <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-6">
                {related.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          )}
          {similar.length > 0 && (
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#111111]">Similar Occasion Picks</h2>
              <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-6">
                {similar.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Lightbox Modal */}
      {lightboxOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <button
            onClick={() => setLightboxOpen(false)}
            className="absolute right-6 top-6 rounded-full bg-white p-2 text-[#111111]"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="h-[85vh] max-w-3xl w-full bg-[#F5F2EC] overflow-hidden">
            <ProductVisual
              imageUrl={currentImg?.url}
              svgType={currentImg?.svg_type}
              alt={product.name}
              colourHex={activeColourHex}
              angle={angleForIdx(currentImg)}
              className="object-contain"
            />
          </div>
        </div>
      )}

      {/* Size Guide Modal */}
      {sizeGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
          <div className="relative w-full max-w-lg rounded-lg bg-white p-6 shadow-2xl">
            <button
              onClick={() => setSizeGuideOpen(false)}
              className="absolute right-4 top-4 text-zinc-400 hover:text-[#111111]"
            >
              <X className="h-5 w-5" />
            </button>
            <h3 className="font-serif text-2xl font-semibold text-[#111111]">
              {isFootwear ? "Men's Footwear Size Guide" : "Men's Apparel Size Guide (Inches)"}
            </h3>
            {isFootwear ? (
              <table className="mt-4 w-full text-left text-xs tabular-nums border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-zinc-500">
                    <th className="py-2">UK / India</th>
                    <th className="py-2">US</th>
                    <th className="py-2">EU</th>
                    <th className="py-2">Foot Length (cm)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {[
                    ['UK 6', '7', '40', '25.1'],
                    ['UK 7', '8', '41', '25.7'],
                    ['UK 8', '9', '42', '26.4'],
                    ['UK 9', '10', '43', '27.3'],
                    ['UK 10', '11', '44', '28.0'],
                    ['UK 11', '12', '45', '28.9'],
                  ].map((row) => (
                    <tr key={row[0]}>
                      <td className="py-2 font-bold">{row[0]}</td>
                      <td className="py-2">{row[1]}</td>
                      <td className="py-2">{row[2]}</td>
                      <td className="py-2">{row[3]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="mt-4 w-full text-left text-xs tabular-nums border-collapse">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-zinc-500">
                    <th className="py-2">Size</th>
                    <th className="py-2">Chest</th>
                    <th className="py-2">Waist</th>
                    <th className="py-2">Shoulder</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {[
                    ['S', '36–38', '30–31', '17.0'],
                    ['M', '38–40', '32–33', '17.8'],
                    ['L', '40–42', '34–35', '18.5'],
                    ['XL', '42–44', '36–38', '19.2'],
                    ['XXL', '44–46', '38–40', '20.0'],
                  ].map((row) => (
                    <tr key={row[0]}>
                      <td className="py-2 font-bold">{row[0]}</td>
                      <td className="py-2">{row[1]}</td>
                      <td className="py-2">{row[2]}</td>
                      <td className="py-2">{row[3]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
