import React, { useEffect, useState } from 'react';
import { Printer, EyeOff, Trash2, Plus, Search, X, Check, Edit3 } from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

interface Props {
  mode: 'orders' | 'customers' | 'inventory' | 'coupons' | 'reviews';
}

interface AdminOrderRow {
  id: number;
  order_number: string;
  guest_email: string;
  total_amount: number;
  subtotal: number;
  coupon_discount: number;
  delivery_fee: number;
  tax_amount: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
  tracking_code: string;
  created_at: string;
  address: { fullName?: string; full_name?: string; mobile?: string; line1?: string; city?: string; state?: string; pincode?: string };
  items: Array<{ id: number; sku: string; product_name: string; size_label: string; colour_name: string; quantity: number; unit_price: number; line_total: number }>;
  returns?: Array<{ id: number; reason: string; request_type: string; status: string }>;
}

interface AdminCustomerRow {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  status: string;
  created_at: string;
  loyalty_tier?: string;
  preferred_size?: string;
  order_count: number;
  lifetime_spend: number;
}

interface AdminInventoryVariant {
  variant_id: number;
  sku: string;
  product_id: number;
  product_name: string;
  brand_name: string;
  size: string;
  colour: string;
  stock_on_hand: number;
  reserved_stock: number;
  low_stock_threshold: number;
  available_stock: number;
}

interface AdminCoupon {
  id: number;
  code: string;
  title: string;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order_amount: number;
  max_discount: number;
  scope_type: string;
  usage_limit: number;
  used_count: number;
  starts_at: string;
  expires_at: string;
  active: number;
}

interface AdminReview {
  id: number;
  product_name: string;
  reviewer_name: string;
  rating: number;
  title: string;
  comment: string;
  status: 'published' | 'hidden';
  created_at: string;
}

export const AdminCommerceOps: React.FC<Props> = ({ mode }) => {
  const { showToast, refreshBootstrap } = useStore();
  const [loading, setLoading] = useState(true);

  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [invoiceOrder, setInvoiceOrder] = useState<{ invoiceNumber: string; order: AdminOrderRow; items: AdminOrderRow['items'] } | null>(null);
  const [editingOrder, setEditingOrder] = useState<AdminOrderRow | null>(null);
  const [bulkOrderStatus, setBulkOrderStatus] = useState('confirmed');

  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [custSearch, setCustSearch] = useState('');
  const [customerDetail, setCustomerDetail] = useState<{ customer: AdminCustomerRow; addresses: Array<Record<string, unknown>>; orders: AdminOrderRow[] } | null>(null);
  const [editingCustomer, setEditingCustomer] = useState<AdminCustomerRow | null>(null);
  const [bulkCustomerTier, setBulkCustomerTier] = useState('Gold');

  const [variants, setVariants] = useState<AdminInventoryVariant[]>([]);
  const [adjustments, setAdjustments] = useState<Array<{ id: number; sku: string; product_name: string; delta: number; reason: string; adjusted_by: string; created_at: string }>>([]);
  const [invFilter, setInvFilter] = useState<'all' | 'low' | 'out'>('all');
  const [editingVariant, setEditingVariant] = useState<(AdminInventoryVariant & { reason?: string }) | null>(null);
  const [bulkInvQty, setBulkInvQty] = useState<number>(10);

  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [newCoupon, setNewCoupon] = useState({ code: '', title: '', discountType: 'percent', discountValue: 15, minOrderAmount: 1499, maxDiscount: 1000 });

  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [editingReview, setEditingReview] = useState<AdminReview | null>(null);

  const filteredCustomers = customers.filter(
    (c) =>
      !custSearch.trim() ||
      c.full_name.toLowerCase().includes(custSearch.toLowerCase()) ||
      c.email.toLowerCase().includes(custSearch.toLowerCase())
  );
  const filteredVariants = variants.filter((v) => {
    if (invFilter === 'out') return v.available_stock <= 0;
    if (invFilter === 'low') return v.available_stock > 0 && v.available_stock <= (v.low_stock_threshold || 5);
    return true;
  });

  const visibleIds =
    mode === 'orders'
      ? orders.map((o) => o.id)
      : mode === 'customers'
        ? filteredCustomers.map((c) => c.id)
        : mode === 'inventory'
          ? filteredVariants.slice(0, 60).map((v) => v.variant_id)
          : mode === 'coupons'
            ? coupons.map((cp) => cp.id)
            : reviews.map((r) => r.id);

  const sel = useMultiSelect(visibleIds);

  const load = async () => {
    setLoading(true);
    try {
      if (mode === 'orders') {
        const res = await apiFetch<{ orders: AdminOrderRow[] }>('/api/admin/orders', { useAdminToken: true });
        setOrders(res.orders);
      } else if (mode === 'customers') {
        const res = await apiFetch<{ customers: AdminCustomerRow[] }>('/api/admin/customers', { useAdminToken: true });
        setCustomers(res.customers);
      } else if (mode === 'inventory') {
        const res = await apiFetch<{ variants: AdminInventoryVariant[]; adjustments: typeof adjustments }>('/api/admin/inventory', { useAdminToken: true });
        setVariants(res.variants);
        setAdjustments(res.adjustments);
      } else if (mode === 'coupons') {
        const res = await apiFetch<{ coupons: AdminCoupon[] }>('/api/admin/promotions', { useAdminToken: true });
        setCoupons(res.coupons);
      } else if (mode === 'reviews') {
        const res = await apiFetch<{ reviews: AdminReview[] }>('/api/admin/reviews', { useAdminToken: true });
        setReviews(res.reviews);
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

  if (loading) return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;

  // ---------------------------------------------------------------------------
  // 1. ORDERS & INVOICES
  // ---------------------------------------------------------------------------
  if (mode === 'orders') {
    return (
      <div className="space-y-6">
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Orders, Fulfilment & Returns</h2>
          <p className="text-xs text-[#52525B]">Update shipment stages, edit tracking/payment details, approve returns/refunds, delete orders, and print tax invoices.</p>
        </div>

        <AdminSelectionBar
          totalCount={orders.length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <select value={bulkOrderStatus} onChange={(e) => setBulkOrderStatus(e.target.value)} className="h-7 rounded border border-[#E8E8E8] bg-white px-2 text-[11px]">
            {['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'].map((st) => (
              <option key={st} value={st}>{st.replace('_', ' ')}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/orders/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'status', value: bulkOrderStatus }),
              });
              sel.clear();
              await load();
              showToast('Updated selected orders');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Set Status
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete ${sel.selectedIds.length} selected order(s)?`)) return;
              await apiFetch('/api/admin/orders/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
              });
              sel.clear();
              await load();
              showToast('Deleted selected orders', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="overflow-x-auto rounded-md border border-[#E8E8E8] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] font-semibold uppercase text-[#52525B]">
                <th className="w-8 p-3">
                  <input type="checkbox" checked={sel.allSelected} onChange={sel.toggleAll} />
                </th>
                <th className="p-3">Order</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Items</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3">Payment</th>
                <th className="p-3">Fulfilment Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-3">
                    <input type="checkbox" checked={sel.selectedIds.includes(o.id)} onChange={() => sel.toggleOne(o.id)} />
                  </td>
                  <td className="p-3">
                    <p className="font-mono font-bold text-[#111111]">{o.order_number}</p>
                    <p className="text-[11px] text-[#52525B]">{o.created_at.slice(0, 10)}</p>
                  </td>
                  <td className="p-3">
                    <p className="font-medium text-[#111111]">{o.address?.fullName || o.address?.full_name || 'Guest'}</p>
                    <p className="text-[11px] text-[#52525B]">{o.guest_email}</p>
                  </td>
                  <td className="p-3 font-mono tabular-nums">{o.items?.length || 0} pcs</td>
                  <td className="p-3 text-right font-mono font-bold tabular-nums">{formatINR(o.total_amount)}</td>
                  <td className="p-3">
                    <span className="font-medium">{o.payment_method}</span>
                    <span className="ml-1 text-[10px] uppercase text-[#52525B]">({o.payment_status})</span>
                  </td>
                  <td className="p-3">
                    <select
                      value={o.order_status}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/orders/${o.id}/status`, {
                          method: 'PATCH',
                          useAdminToken: true,
                          body: JSON.stringify({ orderStatus: e.target.value }),
                        });
                        await load();
                        showToast(`Order ${o.order_number} updated`);
                      }}
                      className="h-8 rounded border border-[#E8E8E8] px-2 text-xs font-medium"
                    >
                      {['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'return_requested', 'returned'].map((st) => (
                        <option key={st} value={st}>{st.replace('_', ' ')}</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {o.order_status === 'return_requested' && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/admin/orders/${o.id}/status`, {
                              method: 'PATCH',
                              useAdminToken: true,
                              body: JSON.stringify({ returnAction: 'complete' }),
                            });
                            await load();
                            showToast(`Refund processed for ${o.order_number}`);
                          }}
                          className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Approve & Refund
                        </button>
                      )}
                      <button
                        onClick={async () => {
                          const inv = await apiFetch<{ invoiceNumber: string; order: AdminOrderRow; items: AdminOrderRow['items'] }>(
                            `/api/admin/orders/${o.id}/invoice`,
                            { useAdminToken: true }
                          );
                          setInvoiceOrder(inv);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold hover:bg-[#F5F2EC]"
                      >
                        <Printer className="h-3 w-3" /> Invoice
                      </button>
                      <button
                        onClick={() => setEditingOrder(JSON.parse(JSON.stringify(o)))}
                        title="Edit order"
                        className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          if (!window.confirm(`Delete order ${o.order_number}?`)) return;
                          await apiFetch(`/api/admin/orders/${o.id}`, { method: 'DELETE', useAdminToken: true });
                          await load();
                          showToast(`Order ${o.order_number} deleted`, 'info');
                        }}
                        title="Delete order"
                        className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {editingOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch(`/api/admin/orders/${editingOrder.id}`, {
                  method: 'PUT',
                  useAdminToken: true,
                  body: JSON.stringify({
                    orderStatus: editingOrder.order_status,
                    paymentStatus: editingOrder.payment_status,
                    trackingCode: editingOrder.tracking_code,
                    guestEmail: editingOrder.guest_email,
                    address: editingOrder.address,
                  }),
                });
                setEditingOrder(null);
                await load();
                showToast(`Saved order ${editingOrder.order_number}`);
              }}
              className="w-full max-w-lg rounded-md bg-white p-6 text-xs space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                <h3 className="font-serif text-xl font-semibold">Edit Order {editingOrder.order_number}</h3>
                <button type="button" onClick={() => setEditingOrder(null)}><X className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Order Status</label>
                  <select value={editingOrder.order_status} onChange={(e) => setEditingOrder({ ...editingOrder, order_status: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                    {['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'return_requested', 'returned'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Payment Status</label>
                  <select value={editingOrder.payment_status} onChange={(e) => setEditingOrder({ ...editingOrder, payment_status: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                    {['pending', 'paid', 'failed', 'refunded'].map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Tracking Code</label>
                  <input value={editingOrder.tracking_code || ''} onChange={(e) => setEditingOrder({ ...editingOrder, tracking_code: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3 font-mono" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Customer Email</label>
                  <input value={editingOrder.guest_email || ''} onChange={(e) => setEditingOrder({ ...editingOrder, guest_email: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingOrder(null)} className="rounded border border-[#E8E8E8] px-4 py-2 font-semibold">Cancel</button>
                <button type="submit" className="rounded bg-[#111111] px-4 py-2 font-semibold text-white">Save Order</button>
              </div>
            </form>
          </div>
        )}

        {invoiceOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-md bg-white p-8 text-xs space-y-5">
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-4">
                <div>
                  <img src="/assets/fexo-logo-dark.png" alt="FEXO" className="h-7 w-auto" />
                  <p className="mt-1 font-mono text-[11px] text-[#52525B]">TAX INVOICE · {invoiceOrder.invoiceNumber}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => window.print()} className="inline-flex items-center gap-1 rounded bg-[#111111] px-3 py-1.5 font-semibold text-white">
                    <Printer className="h-3.5 w-3.5" /> Print
                  </button>
                  <button onClick={() => setInvoiceOrder(null)} className="rounded border border-[#E8E8E8] p-1.5"><X className="h-4 w-4" /></button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="font-bold uppercase text-[#52525B]">Billed To</p>
                  <p className="font-semibold text-[#111111]">{invoiceOrder.order.address?.fullName || invoiceOrder.order.address?.full_name}</p>
                  <p>{invoiceOrder.order.address?.line1}</p>
                  <p>{invoiceOrder.order.address?.city}, {invoiceOrder.order.address?.state} — {invoiceOrder.order.address?.pincode}</p>
                  <p>{invoiceOrder.order.guest_email}</p>
                </div>
                <div className="sm:text-right">
                  <p className="font-bold uppercase text-[#52525B]">Order Details</p>
                  <p className="font-mono font-semibold">{invoiceOrder.order.order_number}</p>
                  <p>Payment: {invoiceOrder.order.payment_method}</p>
                  <p>Tracking: {invoiceOrder.order.tracking_code}</p>
                </div>
              </div>

              <table className="w-full border-t border-b border-[#E8E8E8]">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-left text-[11px] text-[#52525B]">
                    <th className="py-2">Item</th>
                    <th className="py-2">Variant</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {invoiceOrder.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 font-medium">{it.product_name}</td>
                      <td className="py-2 text-[#52525B]">{it.size_label} / {it.colour_name}</td>
                      <td className="py-2 text-right font-mono">{it.quantity}</td>
                      <td className="py-2 text-right font-mono font-semibold">{formatINR(it.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="ml-auto max-w-xs space-y-1 text-right font-mono">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatINR(invoiceOrder.order.subtotal)}</span></div>
                <div className="flex justify-between"><span>Tax (Included)</span><span>{formatINR(invoiceOrder.order.tax_amount)}</span></div>
                <div className="flex justify-between"><span>Shipping</span><span>{formatINR(invoiceOrder.order.delivery_fee)}</span></div>
                <div className="flex justify-between border-t border-[#E8E8E8] pt-2 text-sm font-bold">
                  <span>Grand Total</span><span>{formatINR(invoiceOrder.order.total_amount)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. CUSTOMERS
  // ---------------------------------------------------------------------------
  if (mode === 'customers') {
    const filtered = filteredCustomers;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Customer Directory & Loyalty</h2>
            <p className="text-xs text-[#52525B]">View lifetime value, edit profiles, manage loyalty tiers, and delete or bulk-update customer accounts.</p>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#A1A1AA]" />
            <input value={custSearch} onChange={(e) => setCustSearch(e.target.value)} placeholder="Search customer..." className="h-9 w-64 rounded border border-[#E8E8E8] pl-8 pr-3 text-xs" />
          </div>
        </div>

        <AdminSelectionBar
          totalCount={filtered.length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <select value={bulkCustomerTier} onChange={(e) => setBulkCustomerTier(e.target.value)} className="h-7 rounded border border-[#E8E8E8] bg-white px-2 text-[11px]">
            {['Silver', 'Gold', 'Black', 'VIP'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/customers/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'tier', value: bulkCustomerTier }),
              });
              sel.clear();
              await load();
              showToast('Updated tier for selected customers');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Set Tier
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/customers/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'activate' }),
              });
              sel.clear();
              await load();
              showToast('Activated selected customers');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Activate
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/customers/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'block' }),
              });
              sel.clear();
              await load();
              showToast('Blocked selected customers', 'info');
            }}
            className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800"
          >
            Block
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete ${sel.selectedIds.length} selected customer(s)?`)) return;
              await apiFetch('/api/admin/customers/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
              });
              sel.clear();
              await load();
              showToast('Deleted selected customers', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="overflow-x-auto rounded-md border border-[#E8E8E8] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] font-semibold uppercase text-[#52525B]">
                <th className="w-8 p-3">
                  <input type="checkbox" checked={sel.allSelected} onChange={sel.toggleAll} />
                </th>
                <th className="p-3">Customer</th>
                <th className="p-3">Tier</th>
                <th className="p-3 text-right">Orders</th>
                <th className="p-3 text-right">Lifetime Spend</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td className="p-3">
                    <input type="checkbox" checked={sel.selectedIds.includes(c.id)} onChange={() => sel.toggleOne(c.id)} />
                  </td>
                  <td className="p-3">
                    <p className="font-semibold text-[#111111]">{c.full_name}</p>
                    <p className="text-[11px] text-[#52525B]">{c.email} · {c.phone || 'No phone'}</p>
                  </td>
                  <td className="p-3">
                    <select
                      value={c.loyalty_tier || 'Silver'}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/customers/${c.id}`, {
                          method: 'PATCH',
                          useAdminToken: true,
                          body: JSON.stringify({ loyalty_tier: e.target.value }),
                        });
                        await load();
                        showToast('Loyalty tier updated');
                      }}
                      className="h-8 rounded border border-[#E8E8E8] px-2 text-xs"
                    >
                      {['Silver', 'Gold', 'Black', 'VIP'].map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums">{c.order_count}</td>
                  <td className="p-3 text-right font-mono font-bold tabular-nums">{formatINR(c.lifetime_spend)}</td>
                  <td className="p-3">
                    <button
                      onClick={async () => {
                        const next = c.status === 'blocked' ? 'active' : 'blocked';
                        await apiFetch(`/api/admin/customers/${c.id}`, {
                          method: 'PATCH',
                          useAdminToken: true,
                          body: JSON.stringify({ status: next }),
                        });
                        await load();
                        showToast(`Customer set to ${next}`);
                      }}
                      className={`rounded px-2.5 py-1 text-[10px] font-bold uppercase ${
                        c.status === 'blocked' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {c.status || 'active'}
                    </button>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={async () => {
                          const detail = await apiFetch<typeof customerDetail>(`/api/admin/customers/${c.id}`, { useAdminToken: true });
                          setCustomerDetail(detail);
                        }}
                        className="rounded border border-[#E8E8E8] px-2.5 py-1 text-[11px] font-semibold hover:bg-[#F5F2EC]"
                      >
                        Inspect Profile
                      </button>
                      <button
                        onClick={() => setEditingCustomer({ ...c, loyalty_tier: c.loyalty_tier || 'Silver', preferred_size: c.preferred_size || 'M' })}
                        title="Edit customer"
                        className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          if (!window.confirm(`Delete customer "${c.full_name}" (${c.email})?`)) return;
                          await apiFetch(`/api/admin/customers/${c.id}`, { method: 'DELETE', useAdminToken: true });
                          await load();
                          showToast('Customer deleted', 'info');
                        }}
                        title="Delete customer"
                        className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {editingCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch(`/api/admin/customers/${editingCustomer.id}`, {
                    method: 'PATCH',
                    useAdminToken: true,
                    body: JSON.stringify({
                      full_name: editingCustomer.full_name,
                      email: editingCustomer.email,
                      phone: editingCustomer.phone,
                      status: editingCustomer.status || 'active',
                      loyalty_tier: editingCustomer.loyalty_tier || 'Silver',
                      preferred_size: editingCustomer.preferred_size || 'M',
                    }),
                  });
                  setEditingCustomer(null);
                  await load();
                  showToast('Customer updated');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Update failed', 'error');
                }
              }}
              className="w-full max-w-lg rounded-md bg-white p-6 text-xs space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                <h3 className="font-serif text-xl font-semibold">Edit Customer Profile</h3>
                <button type="button" onClick={() => setEditingCustomer(null)}><X className="h-4 w-4" /></button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Full Name</label>
                  <input value={editingCustomer.full_name} onChange={(e) => setEditingCustomer({ ...editingCustomer, full_name: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Email</label>
                  <input type="email" value={editingCustomer.email} onChange={(e) => setEditingCustomer({ ...editingCustomer, email: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Phone</label>
                  <input value={editingCustomer.phone || ''} onChange={(e) => setEditingCustomer({ ...editingCustomer, phone: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Loyalty Tier</label>
                  <select value={editingCustomer.loyalty_tier || 'Silver'} onChange={(e) => setEditingCustomer({ ...editingCustomer, loyalty_tier: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                    {['Silver', 'Gold', 'Black', 'VIP'].map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Preferred Size</label>
                  <input value={editingCustomer.preferred_size || 'M'} onChange={(e) => setEditingCustomer({ ...editingCustomer, preferred_size: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Status</label>
                  <select value={editingCustomer.status || 'active'} onChange={(e) => setEditingCustomer({ ...editingCustomer, status: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                    <option value="active">Active</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingCustomer(null)} className="rounded border border-[#E8E8E8] px-4 py-2 font-semibold">Cancel</button>
                <button type="submit" className="rounded bg-[#111111] px-4 py-2 font-semibold text-white">Save Changes</button>
              </div>
            </form>
          </div>
        )}

        {customerDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-md bg-white p-6 text-xs space-y-4">
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                <h3 className="font-serif text-xl font-semibold">{customerDetail.customer.full_name}</h3>
                <button onClick={() => setCustomerDetail(null)}><X className="h-4 w-4" /></button>
              </div>
              <p className="text-[#52525B]">{customerDetail.customer.email} · Tier: {customerDetail.customer.loyalty_tier || 'Silver'}</p>
              <div>
                <p className="mb-1.5 font-bold uppercase text-[#52525B]">Saved Addresses ({customerDetail.addresses.length})</p>
                {customerDetail.addresses.map((a, i) => (
                  <div key={i} className="mb-1.5 rounded border border-[#E8E8E8] p-2.5">
                    {String(a.line1)}, {String(a.city)}, {String(a.state)} — {String(a.pincode)}
                  </div>
                ))}
              </div>
              <div>
                <p className="mb-1.5 font-bold uppercase text-[#52525B]">Orders ({customerDetail.orders.length})</p>
                {customerDetail.orders.map((o) => (
                  <div key={o.id} className="mb-1.5 flex justify-between rounded border border-[#E8E8E8] p-2.5">
                    <span className="font-mono font-semibold">{o.order_number}</span>
                    <span>{o.order_status} · {formatINR(o.total_amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. INVENTORY
  // ---------------------------------------------------------------------------
  if (mode === 'inventory') {
    const filtered = filteredVariants;

    const adjust = async (variantId: number, delta: number, reason: string) => {
      await apiFetch('/api/admin/inventory/adjust', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ variantId, delta, reason }),
      });
      await load();
      showToast(`Adjusted stock by ${delta > 0 ? `+${delta}` : delta}`);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Variant Inventory & Stock Ledger</h2>
            <p className="text-xs text-[#52525B]">Monitor low-stock alerts, edit exact quantities, zero out stock, and apply bulk stock updates.</p>
          </div>
          <div className="flex gap-1.5 text-xs">
            {[
              { id: 'all', label: `All (${variants.length})` },
              { id: 'low', label: `Low Stock (${variants.filter((v) => v.available_stock > 0 && v.available_stock <= (v.low_stock_threshold || 5)).length})` },
              { id: 'out', label: `Out of Stock (${variants.filter((v) => v.available_stock <= 0).length})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setInvFilter(t.id as 'all' | 'low' | 'out')}
                className={`rounded px-3 py-1.5 font-semibold ${invFilter === t.id ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8] bg-white'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <AdminSelectionBar
          totalCount={filtered.slice(0, 60).length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <input type="number" value={bulkInvQty} onChange={(e) => setBulkInvQty(Number(e.target.value))} className="h-7 w-16 rounded border border-[#E8E8E8] bg-white px-2 font-mono text-[11px]" />
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/inventory/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ variantIds: sel.selectedIds, action: 'set', value: bulkInvQty }),
              });
              sel.clear();
              await load();
              showToast('Stock set for selected SKUs');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Set Stock
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/inventory/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ variantIds: sel.selectedIds, action: 'adjust', value: bulkInvQty }),
              });
              sel.clear();
              await load();
              showToast('Stock adjusted for selected SKUs');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Adjust (+/-)
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Set stock to 0 for ${sel.selectedIds.length} selected SKU(s)?`)) return;
              await apiFetch('/api/admin/inventory/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ variantIds: sel.selectedIds, action: 'zero' }),
              });
              sel.clear();
              await load();
              showToast('Zeroed stock for selected SKUs', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Zero Stock
          </button>
        </AdminSelectionBar>

        <div className="overflow-x-auto rounded-md border border-[#E8E8E8] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] font-semibold uppercase text-[#52525B]">
                <th className="w-8 p-3">
                  <input type="checkbox" checked={sel.allSelected} onChange={sel.toggleAll} />
                </th>
                <th className="p-3">SKU</th>
                <th className="p-3">Product / Variant</th>
                <th className="p-3 text-right">On Hand</th>
                <th className="p-3 text-right">Reserved</th>
                <th className="p-3 text-right">Available</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {filtered.slice(0, 60).map((v) => (
                <tr key={v.variant_id}>
                  <td className="p-3">
                    <input type="checkbox" checked={sel.selectedIds.includes(v.variant_id)} onChange={() => sel.toggleOne(v.variant_id)} />
                  </td>
                  <td className="p-3 font-mono text-[11px]">{v.sku}</td>
                  <td className="p-3">
                    <span className="font-semibold text-[#111111]">{v.product_name}</span>
                    <span className="ml-2 text-[#52525B]">{v.size} / {v.colour}</span>
                  </td>
                  <td className="p-3 text-right font-mono tabular-nums">{v.stock_on_hand}</td>
                  <td className="p-3 text-right font-mono tabular-nums text-[#52525B]">{v.reserved_stock}</td>
                  <td className={`p-3 text-right font-mono tabular-nums font-bold ${v.available_stock <= 0 ? 'text-red-600' : v.available_stock <= 5 ? 'text-amber-600' : 'text-emerald-700'}`}>
                    {v.available_stock}
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button onClick={() => adjust(v.variant_id, 10, 'Restock +10')} className="rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold hover:bg-[#F5F2EC]">+10</button>
                      <button onClick={() => adjust(v.variant_id, 1, 'Restock +1')} className="rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold hover:bg-[#F5F2EC]">+1</button>
                      <button onClick={() => adjust(v.variant_id, -1, 'Audit -1')} className="rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold hover:bg-[#F5F2EC]">-1</button>
                      <button onClick={() => setEditingVariant({ ...v, reason: 'Manual audit' })} title="Edit stock" className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]">
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={async () => {
                          if (!window.confirm(`Clear stock to 0 for ${v.sku}?`)) return;
                          await apiFetch(`/api/admin/inventory/${v.variant_id}`, {
                            method: 'PUT',
                            useAdminToken: true,
                            body: JSON.stringify({ stock_on_hand: 0, reason: 'Stock cleared' }),
                          });
                          await load();
                          showToast(`Cleared stock for ${v.sku}`, 'info');
                        }}
                        title="Zero out stock"
                        className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {editingVariant && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch(`/api/admin/inventory/${editingVariant.variant_id}`, {
                  method: 'PUT',
                  useAdminToken: true,
                  body: JSON.stringify({
                    stock_on_hand: editingVariant.stock_on_hand,
                    low_stock_threshold: editingVariant.low_stock_threshold,
                    reason: editingVariant.reason || 'Manual admin edit',
                  }),
                });
                setEditingVariant(null);
                await load();
                showToast(`Updated ${editingVariant.sku}`);
              }}
              className="w-full max-w-md rounded-md bg-white p-6 text-xs space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                <h3 className="font-serif text-xl font-semibold">Edit Stock · {editingVariant.sku}</h3>
                <button type="button" onClick={() => setEditingVariant(null)}><X className="h-4 w-4" /></button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Stock On Hand</label>
                  <input type="number" min={0} value={editingVariant.stock_on_hand} onChange={(e) => setEditingVariant({ ...editingVariant, stock_on_hand: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Low Stock Threshold</label>
                  <input type="number" min={0} value={editingVariant.low_stock_threshold} onChange={(e) => setEditingVariant({ ...editingVariant, low_stock_threshold: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Adjustment Reason</label>
                  <input value={editingVariant.reason || ''} onChange={(e) => setEditingVariant({ ...editingVariant, reason: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingVariant(null)} className="rounded border border-[#E8E8E8] px-4 py-2 font-semibold">Cancel</button>
                <button type="submit" className="rounded bg-[#111111] px-4 py-2 font-semibold text-white">Save Inventory</button>
              </div>
            </form>
          </div>
        )}

        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <h3 className="mb-3 text-sm font-bold text-[#111111]">Recent Stock Movement History</h3>
          <div className="divide-y divide-[#F0F0F0] text-xs">
            {adjustments.map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-mono font-semibold">{a.sku}</span> · {a.product_name}
                  <span className="ml-2 text-[#52525B]">({a.reason})</span>
                </div>
                <div className="font-mono">
                  <span className={a.delta > 0 ? 'font-bold text-emerald-700' : 'font-bold text-red-600'}>
                    {a.delta > 0 ? `+${a.delta}` : a.delta}
                  </span>
                  <span className="ml-3 text-[11px] text-[#52525B]">{a.created_at}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. DISCOUNTS & COUPONS
  // ---------------------------------------------------------------------------
  if (mode === 'coupons') {
    return (
      <div className="space-y-6">
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Discounts & Promotional Coupons</h2>
            <p className="text-xs text-[#52525B]">Configure percentage or flat coupons, scope rules, minimum spend, usage limits, and expiry dates.</p>
          </div>
          <div className="grid gap-2.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-4 sm:grid-cols-6 text-xs">
            <input value={newCoupon.code} onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })} placeholder="Code (FEXO15)" className="h-9 rounded border border-[#E8E8E8] bg-white px-2.5 font-mono uppercase" />
            <input value={newCoupon.title} onChange={(e) => setNewCoupon({ ...newCoupon, title: e.target.value })} placeholder="Offer Title" className="h-9 rounded border border-[#E8E8E8] bg-white px-2.5 sm:col-span-2" />
            <select value={newCoupon.discountType} onChange={(e) => setNewCoupon({ ...newCoupon, discountType: e.target.value })} className="h-9 rounded border border-[#E8E8E8] bg-white px-2">
              <option value="percent">Percent %</option>
              <option value="flat">Flat ₹</option>
            </select>
            <input type="number" value={newCoupon.discountValue} onChange={(e) => setNewCoupon({ ...newCoupon, discountValue: Number(e.target.value) })} placeholder="Value" className="h-9 rounded border border-[#E8E8E8] bg-white px-2.5" />
            <button
              onClick={async () => {
                if (!newCoupon.code.trim() || !newCoupon.title.trim()) return;
                await apiFetch('/api/admin/coupons', { method: 'POST', useAdminToken: true, body: JSON.stringify(newCoupon) });
                setNewCoupon({ code: '', title: '', discountType: 'percent', discountValue: 15, minOrderAmount: 1499, maxDiscount: 1000 });
                await load();
                await refreshBootstrap();
                showToast('Coupon created');
              }}
              className="inline-flex h-9 items-center justify-center gap-1 rounded bg-[#111111] px-3 font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Create
            </button>
          </div>
        </div>

        <AdminSelectionBar
          totalCount={coupons.length}
          selectedCount={sel.selectedIds.length}
          allSelected={sel.allSelected}
          onToggleAll={sel.toggleAll}
          onClear={sel.clear}
        >
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/coupons/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'activate' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Activated selected coupons');
            }}
            className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            Activate
          </button>
          <button
            type="button"
            onClick={async () => {
              await apiFetch('/api/admin/coupons/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'deactivate' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Deactivated selected coupons', 'info');
            }}
            className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
          >
            Deactivate
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Delete ${sel.selectedIds.length} selected coupon(s)?`)) return;
              await apiFetch('/api/admin/coupons/bulk', {
                method: 'POST',
                useAdminToken: true,
                body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
              });
              sel.clear();
              await load();
              await refreshBootstrap();
              showToast('Deleted selected coupons', 'info');
            }}
            className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Delete Selected
          </button>
        </AdminSelectionBar>

        <div className="space-y-3">
          {coupons.map((cp) => (
            <div key={cp.id} className="grid gap-2.5 rounded-md border border-[#E8E8E8] bg-white p-4 text-xs md:grid-cols-12 items-center">
              <div className="flex items-center gap-2 md:col-span-2">
                <input type="checkbox" checked={sel.selectedIds.includes(cp.id)} onChange={() => sel.toggleOne(cp.id)} />
                <input value={cp.code} onChange={(e) => setCoupons((prev) => prev.map((x) => (x.id === cp.id ? { ...x, code: e.target.value.toUpperCase() } : x)))} className="h-8 w-full rounded border border-[#E8E8E8] px-2 font-mono font-bold" />
              </div>
              <input value={cp.title} onChange={(e) => setCoupons((prev) => prev.map((x) => (x.id === cp.id ? { ...x, title: e.target.value } : x)))} className="h-8 rounded border border-[#E8E8E8] px-2 md:col-span-3" />
              <input type="number" value={cp.discount_value} onChange={(e) => setCoupons((prev) => prev.map((x) => (x.id === cp.id ? { ...x, discount_value: Number(e.target.value) } : x)))} className="h-8 rounded border border-[#E8E8E8] px-2 md:col-span-1" />
              <input type="number" value={cp.min_order_amount} onChange={(e) => setCoupons((prev) => prev.map((x) => (x.id === cp.id ? { ...x, min_order_amount: Number(e.target.value) } : x)))} title="Min Order ₹" className="h-8 rounded border border-[#E8E8E8] px-2 md:col-span-1" />
              <input value={cp.expires_at || ''} onChange={(e) => setCoupons((prev) => prev.map((x) => (x.id === cp.id ? { ...x, expires_at: e.target.value } : x)))} placeholder="YYYY-MM-DD" className="h-8 rounded border border-[#E8E8E8] px-2 md:col-span-2" />
              <label className="flex items-center gap-1 md:col-span-1">
                <input type="checkbox" checked={Boolean(cp.active)} onChange={(e) => setCoupons((prev) => prev.map((x) => (x.id === cp.id ? { ...x, active: e.target.checked ? 1 : 0 } : x)))} />
                Active
              </label>
              <div className="flex justify-end gap-1 md:col-span-2">
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/coupons/${cp.id}`, { method: 'PUT', useAdminToken: true, body: JSON.stringify(cp) });
                    await refreshBootstrap();
                    showToast(`Saved coupon ${cp.code}`);
                  }}
                  className="rounded bg-[#111111] px-2.5 py-1.5 text-[11px] font-semibold text-white"
                >
                  Save
                </button>
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/coupons/${cp.id}`, { method: 'DELETE', useAdminToken: true });
                    await load();
                    showToast('Coupon deleted', 'info');
                  }}
                  className="rounded border border-red-200 p-1.5 text-red-600"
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

  // ---------------------------------------------------------------------------
  // 5. REVIEWS MODERATION
  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
        <h2 className="font-serif text-2xl font-semibold text-[#111111]">Customer Reviews Moderation</h2>
        <p className="text-xs text-[#52525B]">Edit, publish, hide, delete, or bulk-moderate customer product reviews.</p>
      </div>

      <AdminSelectionBar
        totalCount={reviews.length}
        selectedCount={sel.selectedIds.length}
        allSelected={sel.allSelected}
        onToggleAll={sel.toggleAll}
        onClear={sel.clear}
      >
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/reviews/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'publish' }),
            });
            sel.clear();
            await load();
            showToast('Published selected reviews');
          }}
          className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
        >
          Publish Selected
        </button>
        <button
          type="button"
          onClick={async () => {
            await apiFetch('/api/admin/reviews/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'hide' }),
            });
            sel.clear();
            await load();
            showToast('Hid selected reviews', 'info');
          }}
          className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
        >
          Hide Selected
        </button>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm(`Delete ${sel.selectedIds.length} selected review(s)?`)) return;
            await apiFetch('/api/admin/reviews/bulk', {
              method: 'POST',
              useAdminToken: true,
              body: JSON.stringify({ ids: sel.selectedIds, action: 'delete' }),
            });
            sel.clear();
            await load();
            showToast('Deleted selected reviews', 'info');
          }}
          className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
        >
          Delete Selected
        </button>
      </AdminSelectionBar>

      <div className="space-y-3">
        {reviews.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-4 text-xs">
            <div className="flex items-start gap-3 max-w-2xl">
              <input type="checkbox" className="mt-1" checked={sel.selectedIds.includes(r.id)} onChange={() => sel.toggleOne(r.id)} />
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#111111]">{r.product_name}</span>
                  <span className="rounded bg-[#F5F2EC] px-2 py-0.5 font-mono font-bold">{r.rating}★</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${r.status === 'hidden' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                    {r.status || 'published'}
                  </span>
                </div>
                <p className="font-semibold text-[#111111]">{r.title}</p>
                <p className="text-[#52525B]">{r.comment}</p>
                <p className="text-[11px] text-[#A1A1AA]">By {r.reviewer_name} · {r.created_at}</p>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                onClick={() => setEditingReview({ ...r })}
                title="Edit review"
                className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2.5 py-1.5 font-semibold hover:bg-[#F5F2EC]"
              >
                <Edit3 className="h-3.5 w-3.5" /> Edit
              </button>
              <button
                onClick={async () => {
                  const next = r.status === 'hidden' ? 'published' : 'hidden';
                  await apiFetch(`/api/admin/reviews/${r.id}`, { method: 'PATCH', useAdminToken: true, body: JSON.stringify({ status: next }) });
                  await load();
                  showToast(`Review set to ${next}`);
                }}
                className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-3 py-1.5 font-semibold hover:bg-[#F5F2EC]"
              >
                {r.status === 'hidden' ? <><Check className="h-3.5 w-3.5" /> Publish</> : <><EyeOff className="h-3.5 w-3.5" /> Hide</>}
              </button>
              <button
                onClick={async () => {
                  await apiFetch(`/api/admin/reviews/${r.id}`, { method: 'DELETE', useAdminToken: true });
                  await load();
                  showToast('Review deleted', 'info');
                }}
                className="rounded border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {editingReview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch(`/api/admin/reviews/${editingReview.id}`, {
                method: 'PATCH',
                useAdminToken: true,
                body: JSON.stringify({
                  reviewer_name: editingReview.reviewer_name,
                  rating: editingReview.rating,
                  title: editingReview.title,
                  comment: editingReview.comment,
                  status: editingReview.status || 'published',
                }),
              });
              setEditingReview(null);
              await load();
              showToast('Review updated');
            }}
            className="w-full max-w-lg rounded-md bg-white p-6 text-xs space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <h3 className="font-serif text-xl font-semibold">Edit Review · {editingReview.product_name}</h3>
              <button type="button" onClick={() => setEditingReview(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Reviewer Name</label>
                <input value={editingReview.reviewer_name} onChange={(e) => setEditingReview({ ...editingReview, reviewer_name: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
              </div>
              <div>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Rating (1–5)</label>
                <select value={editingReview.rating} onChange={(e) => setEditingReview({ ...editingReview, rating: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} Stars</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Headline</label>
                <input value={editingReview.title} onChange={(e) => setEditingReview({ ...editingReview, title: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Comment</label>
                <textarea rows={4} value={editingReview.comment} onChange={(e) => setEditingReview({ ...editingReview, comment: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-2.5" required />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingReview(null)} className="rounded border border-[#E8E8E8] px-4 py-2 font-semibold">Cancel</button>
              <button type="submit" className="rounded bg-[#111111] px-4 py-2 font-semibold text-white">Save Review</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
