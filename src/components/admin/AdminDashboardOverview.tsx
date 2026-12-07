import React, { useEffect, useState } from 'react';
import { RefreshCw, ArrowUpRight, AlertTriangle, PackageX } from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api';
import type { AdminModuleKey } from './adminTypes';

interface AnalyticsPayload {
  kpis: {
    totalRevenue: number;
    totalOrders: number;
    totalProducts: number;
    totalCustomers: number;
    pendingOrders: number;
    completedOrders: number;
    lowStockProducts: number;
    outOfStockProducts: number;
    averageOrderValue: number;
    conversionRate: number;
    cancelledOrders: number;
    returnRequests: number;
  };
  charts: {
    dailyRevenue: Array<{ day: string; orders: number; revenue: number }>;
    monthlyRevenue: Array<{ month: string; revenue: number; orders: number }>;
    orderTrends: Array<{ day: string; total: number; completed: number; cancelled: number }>;
    bestSellingProducts: Array<{ id: number; name: string; brand_name: string; units_sold: number; revenue: number }>;
    categoryWiseSales: Array<{ category: string; revenue: number; units: number }>;
    customerGrowth: Array<{ day: string; new_customers: number }>;
  };
}

interface Props {
  onNavigateModule: (mod: AdminModuleKey) => void;
}

export const AdminDashboardOverview: React.FC<Props> = ({ onNavigateModule }) => {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AnalyticsPayload>('/api/admin/analytics', { useAdminToken: true });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-64 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />
          <div className="h-64 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error || 'Analytics unavailable.'}
      </div>
    );
  }

  const { kpis, charts } = data;
  const kpiCards = [
    { label: 'Total Revenue', value: formatINR(kpis.totalRevenue), target: 'orders' as AdminModuleKey },
    { label: 'Total Orders', value: kpis.totalOrders.toLocaleString('en-IN'), target: 'orders' as AdminModuleKey },
    { label: 'Total Products', value: kpis.totalProducts.toLocaleString('en-IN'), target: 'products' as AdminModuleKey },
    { label: 'Total Customers', value: kpis.totalCustomers.toLocaleString('en-IN'), target: 'customers' as AdminModuleKey },
    { label: 'Pending Orders', value: kpis.pendingOrders.toLocaleString('en-IN'), target: 'orders' as AdminModuleKey },
    { label: 'Completed Orders', value: kpis.completedOrders.toLocaleString('en-IN'), target: 'orders' as AdminModuleKey },
    { label: 'Low Stock Products', value: kpis.lowStockProducts.toLocaleString('en-IN'), warn: kpis.lowStockProducts > 0, target: 'inventory' as AdminModuleKey },
    { label: 'Out of Stock Products', value: kpis.outOfStockProducts.toLocaleString('en-IN'), danger: kpis.outOfStockProducts > 0, target: 'inventory' as AdminModuleKey },
    { label: 'Average Order Value', value: formatINR(kpis.averageOrderValue), target: 'reports' as AdminModuleKey },
    { label: 'Conversion Rate', value: `${kpis.conversionRate}%`, target: 'reports' as AdminModuleKey },
  ];

  const maxDailyRev = Math.max(1, ...charts.dailyRevenue.map((d) => d.revenue));
  const maxMonthlyRev = Math.max(1, ...charts.monthlyRevenue.map((m) => m.revenue));
  const maxTrend = Math.max(1, ...charts.orderTrends.map((t) => t.total));
  const maxCatRev = Math.max(1, ...charts.categoryWiseSales.map((c) => c.revenue));
  const maxCust = Math.max(1, ...charts.customerGrowth.map((c) => c.new_customers));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Executive Commerce Overview</h2>
          <p className="text-xs text-[#52525B]">Live metrics calculated directly from database orders, inventory, and customer records.</p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-2 rounded border border-[#E8E8E8] bg-white px-3.5 py-2 text-xs font-semibold text-[#111111] hover:bg-[#F5F2EC]"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Metrics
        </button>
      </div>

      {/* 10 Dynamic KPI Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            onClick={() => onNavigateModule(card.target)}
            className="group rounded-md border border-[#E8E8E8] bg-white p-4 text-left transition-colors hover:border-[#111111]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52525B]">{card.label}</span>
              {card.danger ? (
                <PackageX className="h-3.5 w-3.5 text-red-600" />
              ) : card.warn ? (
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              ) : (
                <ArrowUpRight className="h-3.5 w-3.5 text-[#A1A1AA] group-hover:text-[#111111]" />
              )}
            </div>
            <p
              className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                card.danger ? 'text-red-700' : card.warn ? 'text-amber-700' : 'text-[#111111]'
              }`}
            >
              {card.value}
            </p>
          </button>
        ))}
      </div>

      {/* 6 Database Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Daily Revenue */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">Daily Revenue</h3>
              <p className="text-xs text-[#52525B]">Last 14 active sales days</p>
            </div>
            <span className="font-mono text-xs text-[#52525B]">{charts.dailyRevenue.length} days</span>
          </div>
          {charts.dailyRevenue.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#52525B]">No sales records yet.</p>
          ) : (
            <div className="flex h-44 items-end gap-2 border-b border-[#E8E8E8] pb-2">
              {charts.dailyRevenue.map((d) => {
                const h = Math.max(8, Math.round((d.revenue / maxDailyRev) * 100));
                return (
                  <div key={d.day} className="group relative flex flex-1 flex-col items-center justify-end h-full">
                    <div
                      style={{ height: `${h}%` }}
                      title={`${d.day}: ${formatINR(d.revenue)} (${d.orders} orders)`}
                      className="w-full max-w-[32px] rounded-t bg-[#111111] transition-colors group-hover:bg-[#8A7356]"
                    />
                    <span className="mt-1.5 font-mono text-[10px] text-[#52525B] truncate max-w-full">{d.day.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Monthly Revenue */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">Monthly Revenue</h3>
              <p className="text-xs text-[#52525B]">Cumulative non-cancelled revenue by month</p>
            </div>
          </div>
          <div className="space-y-3">
            {charts.monthlyRevenue.length === 0 ? (
              <p className="py-10 text-center text-xs text-[#52525B]">No monthly revenue data yet.</p>
            ) : (
              charts.monthlyRevenue.map((m) => (
                <div key={m.month} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono font-medium text-[#111111]">{m.month}</span>
                    <span className="font-mono tabular-nums text-[#52525B]">
                      {formatINR(m.revenue)} · {m.orders} orders
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded bg-[#F5F2EC]">
                    <div
                      style={{ width: `${Math.max(4, Math.round((m.revenue / maxMonthlyRev) * 100))}%` }}
                      className="h-full rounded bg-[#111111]"
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 3. Order Trends */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">Order Trends</h3>
              <p className="text-xs text-[#52525B]">Total vs completed vs cancelled per day</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#52525B]">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#111111]" /> Total</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-600" /> Delivered</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> Cancelled</span>
            </div>
          </div>
          <div className="space-y-2.5">
            {charts.orderTrends.map((t) => (
              <div key={t.day} className="grid grid-cols-12 items-center gap-2 text-xs">
                <span className="col-span-3 font-mono text-[#52525B]">{t.day.slice(5)}</span>
                <div className="col-span-7 flex h-3 gap-1 overflow-hidden rounded bg-[#F5F2EC]">
                  <div
                    style={{ width: `${Math.round((t.completed / maxTrend) * 100)}%` }}
                    className="h-full bg-emerald-600"
                    title={`Delivered: ${t.completed}`}
                  />
                  <div
                    style={{ width: `${Math.round((Math.max(0, t.total - t.completed - t.cancelled) / maxTrend) * 100)}%` }}
                    className="h-full bg-[#111111]"
                    title={`Active: ${Math.max(0, t.total - t.completed - t.cancelled)}`}
                  />
                  <div
                    style={{ width: `${Math.round((t.cancelled / maxTrend) * 100)}%` }}
                    className="h-full bg-red-500"
                    title={`Cancelled: ${t.cancelled}`}
                  />
                </div>
                <span className="col-span-2 text-right font-mono tabular-nums font-semibold text-[#111111]">{t.total}</span>
              </div>
            ))}
          </div>
        </div>

        {/* 4. Best-Selling Products */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">Best-Selling Products</h3>
              <p className="text-xs text-[#52525B]">Ranked by units sold and gross sales</p>
            </div>
            <button onClick={() => onNavigateModule('products')} className="text-xs font-semibold text-[#111111] underline">
              Manage Catalog
            </button>
          </div>
          <div className="divide-y divide-[#F0F0F0]">
            {charts.bestSellingProducts.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                <div className="min-w-0 pr-3">
                  <p className="truncate font-semibold text-[#111111]">{p.name}</p>
                  <p className="text-[11px] text-[#52525B]">{p.brand_name}</p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p className="font-bold text-[#111111]">{formatINR(p.revenue)}</p>
                  <p className="text-[11px] text-[#52525B]">{p.units_sold} units</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 5. Category-Wise Sales */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-[#111111]">Category-Wise Sales</h3>
            <p className="text-xs text-[#52525B]">Revenue share across fashion departments</p>
          </div>
          <div className="space-y-3">
            {charts.categoryWiseSales.map((c) => (
              <div key={c.category} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-[#111111]">{c.category}</span>
                  <span className="font-mono tabular-nums text-[#52525B]">
                    {formatINR(c.revenue)} ({c.units} pcs)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded bg-[#F5F2EC]">
                  <div
                    style={{ width: `${Math.max(4, Math.round((c.revenue / maxCatRev) * 100))}%` }}
                    className="h-full rounded bg-[#8A7356]"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 6. Customer Growth */}
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111111]">Customer Growth</h3>
              <p className="text-xs text-[#52525B]">New customer account signups by date</p>
            </div>
            <button onClick={() => onNavigateModule('customers')} className="text-xs font-semibold text-[#111111] underline">
              View Directory
            </button>
          </div>
          {charts.customerGrowth.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#52525B]">No customer registrations yet.</p>
          ) : (
            <div className="flex h-40 items-end gap-2 border-b border-[#E8E8E8] pb-2">
              {charts.customerGrowth.map((cg) => {
                const h = Math.max(12, Math.round((cg.new_customers / maxCust) * 100));
                return (
                  <div key={cg.day} className="flex h-full flex-1 flex-col items-center justify-end">
                    <span className="mb-1 font-mono text-[10px] font-semibold text-[#111111]">{cg.new_customers}</span>
                    <div
                      style={{ height: `${h}%` }}
                      className="w-full max-w-[32px] rounded-t bg-[#C9BBA8]"
                      title={`${cg.day}: ${cg.new_customers} new customers`}
                    />
                    <span className="mt-1.5 font-mono text-[10px] text-[#52525B] truncate max-w-full">{cg.day.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
