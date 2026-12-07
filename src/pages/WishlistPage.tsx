import React from 'react';
import { Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from '../components/ProductVisual';

export const WishlistPage: React.FC = () => {
  const { wishlist, navigate, toggleWishlist, moveWishlistToBag } = useStore();

  if (wishlist.length === 0) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <Heart className="mx-auto h-12 w-12 text-zinc-300" />
        <h1 className="mt-4 font-serif text-3xl font-semibold text-[#111111]">Your FEXO wishlist is empty</h1>
        <p className="mt-2 text-xs text-zinc-500">
          Save styles you love while browsing to compare fits or move them to your shopping bag later.
        </p>
        <button
          onClick={() => navigate('/shop')}
          className="mt-6 rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
        >
          Discover Styles
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#E8E8E8] pb-4 flex items-baseline justify-between">
        <h1 className="font-serif text-3xl font-semibold text-[#111111]">Saved Wishlist</h1>
        <span className="text-xs font-semibold text-zinc-500 tabular-nums">{wishlist.length} item(s)</span>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
        {wishlist.map((item) => {
          const inStock = item.total_stock > 0;
          return (
            <div key={item.wishlist_item_id} className="flex flex-col border border-[#E8E8E8] bg-white">
              <div
                onClick={() => navigate(`/product/${item.slug}`)}
                className="relative aspect-[3/4] cursor-pointer overflow-hidden bg-[#F5F2EC]"
              >
                <ProductVisual
                  imageUrl={item.primary_image}
                  svgType={item.svg_type}
                  alt={item.name}
                />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleWishlist(item.product_id);
                  }}
                  aria-label="Remove from wishlist"
                  className="absolute right-2.5 top-2.5 rounded-full bg-white/90 p-2 text-zinc-500 shadow hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="p-3.5 flex flex-1 flex-col justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    {item.brand_name}
                  </p>
                  <button
                    onClick={() => navigate(`/product/${item.slug}`)}
                    className="mt-0.5 block truncate text-left text-sm font-medium text-[#111111] hover:underline"
                  >
                    {item.name}
                  </button>
                  <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
                    <span className="text-sm font-bold text-[#111111]">{formatINR(item.selling_price)}</span>
                    {item.discount_pct > 0 && (
                      <span className="text-xs font-semibold text-[#8A7356]">({item.discount_pct}% OFF)</span>
                    )}
                  </div>
                  <p className={`mt-1 text-[11px] font-medium ${inStock ? 'text-emerald-700' : 'text-red-600'}`}>
                    {inStock ? 'In Stock' : 'Currently Out of Stock'}
                  </p>
                </div>

                <button
                  disabled={!inStock}
                  onClick={() => moveWishlistToBag(item.product_id)}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded border border-[#111111] py-2 text-xs font-bold uppercase tracking-wider text-[#111111] transition-colors hover:bg-[#111111] hover:text-white disabled:border-zinc-200 disabled:text-zinc-300"
                >
                  <ShoppingBag className="h-3.5 w-3.5" /> Move to Bag
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
};
