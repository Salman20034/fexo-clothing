import React, { useState } from 'react';
import { Heart, ShoppingBag, Star } from 'lucide-react';
import { formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { ProductCardItem } from '../types/store';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: ProductCardItem;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { navigate, wishlistIds, toggleWishlist, addToBag, recordProductView } = useStore();
  const [hovered, setHovered] = useState(false);
  const [adding, setAdding] = useState(false);

  const isSaved = wishlistIds.has(product.id);
  const primaryHex = product.colours?.[0]?.hex || '#5D6B58';

  const openProduct = () => {
    recordProductView(product);
    navigate(`/product/${product.slug}`);
  };

  const handleQuickAdd = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!product.default_variant_id || adding) return;
    setAdding(true);
    await addToBag(product.default_variant_id, 1);
    setAdding(false);
  };

  return (
    <article
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="group relative flex flex-col bg-white transition-transform duration-200 hover:-translate-y-0.5"
    >
      {/* Product Image / Hover Angle Box */}
      <div
        onClick={openProduct}
        className="relative aspect-[3/4] w-full cursor-pointer overflow-hidden border border-[#E8E8E8] bg-[#F5F2EC]"
      >
        <div className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]">
          <ProductVisual
            imageUrl={product.primary_image}
            svgType={product.svg_type}
            alt={`${product.brand_name} ${product.name}`}
            colourHex={primaryHex}
            angle={hovered ? 'back' : 'front'}
          />
        </div>

        {/* Rating overlay (subtle unboxed hairline card at bottom-left) */}
        {product.rating_count > 0 && (
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#111111] shadow-sm tabular-nums">
            <span>{product.rating_avg.toFixed(1)}</span>
            <Star className="h-3 w-3 fill-[#111111] text-[#111111]" />
            <span className="text-zinc-400">|</span>
            <span className="text-zinc-500">{product.rating_count}</span>
          </div>
        )}

        {/* Wishlist button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleWishlist(product.id, product.default_variant_id);
          }}
          aria-label={isSaved ? 'Remove from wishlist' : 'Add to wishlist'}
          className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-zinc-700 shadow-sm transition-colors hover:text-[#111111]"
        >
          <Heart className={`h-4 w-4 ${isSaved ? 'fill-[#111111] text-[#111111]' : ''}`} />
        </button>

        {/* Quick Add Bar on Hover */}
        <div
          className={`absolute inset-x-0 bottom-0 border-t border-[#E8E8E8] bg-white/95 px-3 py-2.5 backdrop-blur-sm transition-all duration-200 ${
            hovered ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0 pointer-events-none'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="truncate text-[11px] text-zinc-500">
              {product.sizes && product.sizes.length > 0 ? (
                <span>Sizes: {product.sizes.slice(0, 4).join(', ')}</span>
              ) : (
                <span>Out of stock</span>
              )}
            </div>
            <button
              onClick={handleQuickAdd}
              disabled={!product.default_variant_id || product.total_stock <= 0 || adding}
              className="inline-flex items-center gap-1 rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-zinc-800 disabled:bg-zinc-300 shrink-0"
            >
              <ShoppingBag className="h-3 w-3" />
              {adding ? 'Adding' : product.total_stock <= 0 ? 'Sold Out' : 'Quick Add'}
            </button>
          </div>
        </div>
      </div>

      {/* Product Metadata */}
      <div onClick={openProduct} className="mt-3 cursor-pointer space-y-1 px-0.5">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-bold uppercase tracking-wider text-zinc-500">
            {product.brand_name}
          </p>
          {product.colours && product.colours.length > 1 && (
            <div className="flex items-center gap-1 shrink-0">
              {product.colours.slice(0, 3).map((c) => (
                <span
                  key={c.name}
                  title={c.name}
                  className="h-2.5 w-2.5 rounded-full border border-zinc-300"
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          )}
        </div>

        <h3 className="truncate text-sm font-medium text-[#111111] group-hover:underline transition-colors">
          {product.name}
        </h3>

        <div className="flex items-baseline gap-2 pt-0.5 tabular-nums">
          <span className="text-sm font-bold text-[#111111]">{formatINR(product.selling_price)}</span>
          {product.discount_pct > 0 && (
            <>
              <span className="text-xs text-zinc-400 line-through">{formatINR(product.base_price)}</span>
              <span className="text-xs font-semibold text-[#8A7356]">({product.discount_pct}% OFF)</span>
            </>
          )}
        </div>
      </div>
    </article>
  );
};
