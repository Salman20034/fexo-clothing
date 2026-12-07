import React, { useState } from 'react';
import { ArrowRight, Heart, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { ProductVisual } from '../components/ProductVisual';
import { FexoLogo } from '../components/FexoLogo';

export const BagPage: React.FC = () => {
  const {
    cart,
    coupons,
    navigate,
    updateCartQty,
    removeCartItem,
    applyCoupon,
    removeCoupon,
    toggleWishlist,
  } = useStore();
  const [couponInput, setCouponInput] = useState('');

  if (cart.items.length === 0) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="mb-6 flex justify-center">
          <FexoLogo variant="dark" size="sm" />
        </div>
        <ShoppingBag className="mx-auto h-12 w-12 text-zinc-300" />
        <h1 className="mt-4 font-serif text-3xl font-semibold text-[#111111]">Your FEXO shopping bag is empty</h1>
        <p className="mt-2 text-xs text-zinc-500">
          Explore our curated collections or move saved items from your wishlist.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={() => navigate('/shop')}
            className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
          >
            Continue Shopping
          </button>
          <button
            onClick={() => navigate('/wishlist')}
            className="rounded border border-[#E8E8E8] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-[#111111] hover:border-[#111111]"
          >
            View Wishlist
          </button>
        </div>
      </main>
    );
  }

  const remainingForFreeShipping = Math.max(0, cart.freeDeliveryThreshold - (cart.subtotal - cart.couponDiscount));

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#E8E8E8] pb-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <FexoLogo variant="dark" size="sm" className="hidden sm:block" />
          <h1 className="font-serif text-3xl font-semibold text-[#111111]">Shopping Bag</h1>
        </div>
        <span className="text-xs font-semibold text-zinc-500 tabular-nums">{cart.totalItems} item(s)</span>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Cart Items */}
        <div className="lg:col-span-8 space-y-4">
          {remainingForFreeShipping > 0 ? (
            <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] px-4 py-3 text-xs text-zinc-700">
              Add <span className="font-bold text-[#111111]">{formatINR(remainingForFreeShipping)}</span> more to qualify for complimentary express shipping.
            </div>
          ) : (
            <div className="rounded border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
              Your FEXO order qualifies for complimentary express delivery.
            </div>
          )}

          {cart.items.map((item) => (
            <div
              key={item.item_id}
              className="flex gap-4 rounded border border-[#E8E8E8] bg-white p-4 sm:gap-6"
            >
              <button
                onClick={() => navigate(`/product/${item.product_slug}`)}
                className="aspect-[3/4] w-24 sm:w-28 shrink-0 overflow-hidden border border-[#E8E8E8] bg-[#F5F2EC]"
              >
                <ProductVisual
                  imageUrl={item.image_url}
                  svgType={item.svg_type}
                  alt={item.product_name}
                  colourHex={item.colour_hex}
                />
              </button>

              <div className="flex flex-1 flex-col justify-between">
                <div className="flex flex-col justify-between gap-2 sm:flex-row">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      {item.brand_name}
                    </p>
                    <button
                      onClick={() => navigate(`/product/${item.product_slug}`)}
                      className="text-left text-sm font-semibold text-[#111111] hover:underline"
                    >
                      {item.product_name}
                    </button>
                    <p className="mt-1 text-xs text-zinc-500">
                      Size: <span className="font-semibold text-[#111111]">{item.size_label}</span> · Colour:{' '}
                      <span className="font-semibold text-[#111111]">{item.colour_name}</span>
                    </p>
                  </div>

                  <div className="text-left sm:text-right tabular-nums">
                    <p className="text-sm font-bold text-[#111111]">
                      {formatINR(item.unit_price * item.quantity)}
                    </p>
                    {item.mrp_price > item.unit_price && (
                      <p className="text-xs text-zinc-400 line-through">
                        {formatINR(item.mrp_price * item.quantity)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E8E8E8] pt-3">
                  <div className="inline-flex items-center rounded border border-[#E8E8E8]">
                    <button
                      onClick={() => updateCartQty(item.item_id, Math.max(1, item.quantity - 1))}
                      disabled={item.quantity <= 1}
                      className="px-2.5 py-1 text-xs font-bold disabled:opacity-40"
                    >
                      −
                    </button>
                    <span className="w-8 text-center text-xs font-bold tabular-nums">{item.quantity}</span>
                    <button
                      onClick={() => updateCartQty(item.item_id, item.quantity + 1)}
                      disabled={item.quantity >= item.available_stock}
                      className="px-2.5 py-1 text-xs font-bold disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <button
                      onClick={async () => {
                        await toggleWishlist(item.product_id, item.variant_id);
                        await removeCartItem(item.item_id);
                      }}
                      className="inline-flex items-center gap-1 font-medium text-zinc-600 hover:text-[#111111]"
                    >
                      <Heart className="h-3.5 w-3.5" /> Move to Wishlist
                    </button>
                    <button
                      onClick={() => removeCartItem(item.item_id)}
                      className="inline-flex items-center gap-1 font-medium text-zinc-500 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Right: Coupons & Price Summary */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Coupons */}
          <div className="rounded border border-[#E8E8E8] bg-white p-5">
            <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#111111]">
              <Tag className="h-3.5 w-3.5 text-[#111111]" /> Apply Coupon
            </h2>
            {cart.appliedCoupon ? (
              <div className="mt-3 flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                <div>
                  <p className="font-bold text-emerald-900">{cart.appliedCoupon.code}</p>
                  <p className="text-emerald-700">Saved {formatINR(cart.couponDiscount)}</p>
                </div>
                <button onClick={removeCoupon} className="font-semibold text-red-600 hover:underline">
                  Remove
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (couponInput.trim()) applyCoupon(couponInput.trim());
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Enter coupon code (e.g. FEXO10)"
                  className="flex-1 rounded border border-[#E8E8E8] px-3 py-2 text-xs font-mono uppercase focus:border-[#111111] focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  Apply
                </button>
              </form>
            )}

            {coupons.length > 0 && !cart.appliedCoupon && (
              <div className="mt-3 space-y-1.5 border-t border-[#E8E8E8] pt-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Available Offers</p>
                {coupons.map((c) => (
                  <button
                    key={c.code}
                    onClick={() => applyCoupon(c.code)}
                    className="flex w-full items-center justify-between rounded border border-dashed border-[#C9BBA8] px-2.5 py-1.5 text-left text-[11px] hover:border-[#111111]"
                  >
                    <span>
                      <strong className="font-mono text-[#111111]">{c.code}</strong> — {c.title}
                    </span>
                    <span className="font-semibold text-[#111111]">Apply</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Price Breakdown */}
          <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-5 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#111111]">Price Details</h2>
            <div className="space-y-2 border-b border-[#C9BBA8]/40 pb-3 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-zinc-600">Total MRP</span>
                <span>{formatINR(cart.mrpTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-600">Discount on MRP</span>
                <span className="text-emerald-700">−{formatINR(cart.productDiscount)}</span>
              </div>
              {cart.couponDiscount > 0 && (
                <div className="flex justify-between">
                  <span className="text-zinc-600">Coupon ({cart.couponCode})</span>
                  <span className="text-emerald-700">−{formatINR(cart.couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-zinc-600">Shipping Fee</span>
                <span>{cart.deliveryFee === 0 ? 'FREE' : formatINR(cart.deliveryFee)}</span>
              </div>
              <div className="flex justify-between text-zinc-500">
                <span>Included GST (5%)</span>
                <span>{formatINR(cart.taxAmount)}</span>
              </div>
            </div>

            <div className="flex justify-between text-base font-bold text-[#111111] tabular-nums">
              <span>Total Amount</span>
              <span>{formatINR(cart.totalPayable)}</span>
            </div>

            <button
              onClick={() => navigate('/checkout')}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded bg-[#111111] py-3.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-zinc-800"
            >
              Place Order <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};
