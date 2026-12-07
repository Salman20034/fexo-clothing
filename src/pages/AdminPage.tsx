import React, { useEffect, useState } from 'react';
import {
  Search,
  Bell,
  Plus,
  Eye,
  UploadCloud,
  LogOut,
  ArrowLeft,
  Menu,
  X,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import { apiFetch, getAdminToken } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { ADMIN_MODULES, ADMIN_MODULE_GROUPS, type AdminModuleKey, type PermissionMap } from '../components/admin/adminTypes';
import { AdminDashboardOverview } from '../components/admin/AdminDashboardOverview';
import { AdminWebsiteBuilder } from '../components/admin/AdminWebsiteBuilder';
import { AdminHomepageBuilder } from '../components/admin/AdminHomepageBuilder';
import { AdminAppearanceNav } from '../components/admin/AdminAppearanceNav';
import { AdminProductsManager } from '../components/admin/AdminProductsManager';
import { AdminCatalogTaxonomy } from '../components/admin/AdminCatalogTaxonomy';
import { AdminContentMedia } from '../components/admin/AdminContentMedia';
import { AdminCommerceOps } from '../components/admin/AdminCommerceOps';
import { AdminPlatformConfig } from '../components/admin/AdminPlatformConfig';
import { AdminEngagementNotifications } from '../components/admin/AdminEngagementNotifications';

interface GlobalSearchResult {
  products: Array<{ id: number; name: string; sku_prefix: string }>;
  orders: Array<{ id: number; order_number: string; order_status: string }>;
  customers: Array<{ id: number; full_name: string; email: string }>;
  pages: Array<{ id: number; title: string; slug: string }>;
  collections: Array<{ id: number; name: string }>;
}

export const AdminPage: React.FC = () => {
  const { adminEmail, loginAdmin, logoutAdmin, navigate, showToast, refreshBootstrap, setCmsPreviewMode } = useStore();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [authMode, setAuthMode] = useState<'passcode' | 'staff'>('passcode');
  const [passcode, setPasscode] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [activeModule, setActiveModule] = useState<AdminModuleKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [roleName, setRoleName] = useState<string>('Super Admin');
  const [permissions, setPermissions] = useState<PermissionMap>({});
  const [notifications, setNotifications] = useState<Array<{ id: number; actor_email: string; summary: string; created_at: string }>>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResult | null>(null);
  const [hasUnpublished, setHasUnpublished] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [newProductTrigger, setNewProductTrigger] = useState(0);
  const [newPageTrigger, setNewPageTrigger] = useState(0);

  const isSignedIn = Boolean(getAdminToken() || adminEmail);

  const loadSessionMeta = async () => {
    if (!getAdminToken()) return;
    try {
      const [me, builder] = await Promise.all([
        apiFetch<{
          admin: { email: string; roleName: string };
          permissions: PermissionMap;
          notifications: typeof notifications;
        }>('/api/admin/me', { useAdminToken: true }),
        apiFetch<{ hasUnpublishedChanges: boolean }>('/api/admin/builder/state', { useAdminToken: true }).catch(() => ({ hasUnpublishedChanges: false })),
      ]);
      setRoleName(me.admin.roleName);
      setPermissions(me.permissions);
      setNotifications(me.notifications || []);
      setHasUnpublished(builder.hasUnpublishedChanges);

      // Ensure active module is permitted
      const firstPermitted = ADMIN_MODULES.find((m) => me.permissions[m.key]?.view)?.key || 'dashboard';
      if (!me.permissions[activeModule]?.view) {
        setActiveModule(firstPermitted);
      }
    } catch {
      logoutAdmin();
    }
  };

  useEffect(() => {
    apiFetch<{ configured: boolean }>('/api/admin/auth/status')
      .then((res) => setConfigured(res.configured))
      .catch(() => setConfigured(true));
  }, []);

  useEffect(() => {
    if (isSignedIn) {
      loadSessionMeta();
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!isSignedIn || !searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const timer = window.setTimeout(() => {
      apiFetch<GlobalSearchResult>(`/api/admin/search?q=${encodeURIComponent(searchQuery.trim())}`, { useAdminToken: true })
        .then(setSearchResults)
        .catch(() => setSearchResults(null));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery, isSignedIn]);

  const handlePasscodeAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const endpoint = configured ? '/api/admin/auth/login' : '/api/admin/auth/claim';
      const res = await apiFetch<{ token: string; admin: { email: string } }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      loginAdmin(res.token, res.admin.email);
      setConfigured(true);
      setPasscode('');
      showToast(configured ? 'Signed in as Super Admin' : 'Admin passcode set up and signed in');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      if (msg.toLowerCase().includes('not been set up')) {
        setConfigured(false);
        showToast('No admin passcode configured yet. Enter a 6+ character passcode to set it up.', 'info');
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStaffAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; admin: { email: string; roleName: string } }>('/api/admin/auth/user-login', {
        method: 'POST',
        body: JSON.stringify({ email: staffEmail, password: staffPassword }),
      });
      loginAdmin(res.token, res.admin.email);
      setRoleName(res.admin.roleName);
      setStaffPassword('');
      showToast(`Signed in as ${res.admin.roleName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid staff credentials', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleQuickPublish = async () => {
    setPublishing(true);
    try {
      await apiFetch('/api/admin/builder/publish', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({}),
      });
      setHasUnpublished(false);
      await refreshBootstrap(false);
      showToast('Published all draft CMS updates live');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Publish failed', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handlePreviewDraft = async () => {
    setCmsPreviewMode(true);
    await refreshBootstrap(true);
    navigate('/');
  };

  // ---------------------------------------------------------------------------
  // LOGIN GATE
  // ---------------------------------------------------------------------------
  if (!isSignedIn) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F2EC] p-4">
        <div className="w-full max-w-md rounded-md border border-[#E8E8E8] bg-white p-8 shadow-sm space-y-6">
          <div className="text-center space-y-2">
            <img src="/assets/fexo-logo-dark.png" alt="FEXO" className="mx-auto h-8 w-auto object-contain" />
            <h1 className="font-serif text-2xl font-semibold text-[#111111]">FEXO Enterprise Control Panel</h1>
            <p className="text-xs text-[#52525B]">
              {configured === false
                ? 'First-time setup: create a Super Admin passcode (6+ characters) to claim ownership.'
                : 'Sign in with Super Admin Passcode or your RBAC Staff Account.'}
            </p>
          </div>

          {configured !== false && (
            <div className="grid grid-cols-2 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-1 text-xs font-semibold">
              <button
                onClick={() => setAuthMode('passcode')}
                className={`rounded py-2 ${authMode === 'passcode' ? 'bg-[#111111] text-white' : 'text-[#52525B]'}`}
              >
                Admin Passcode
              </button>
              <button
                onClick={() => setAuthMode('staff')}
                className={`rounded py-2 ${authMode === 'staff' ? 'bg-[#111111] text-white' : 'text-[#52525B]'}`}
              >
                Staff Account
              </button>
            </div>
          )}

          {authMode === 'passcode' || configured === false ? (
            <form onSubmit={handlePasscodeAuth} className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-semibold uppercase tracking-wider text-[#52525B]">
                  {configured === false ? 'Create Master Passcode' : 'Super Admin Passcode'}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[#A1A1AA]" />
                  <input
                    type="password"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter 6+ character passcode"
                    className="h-10 w-full rounded border border-[#E8E8E8] pl-9 pr-3"
                    required
                    minLength={6}
                  />
                </div>
              </div>
              <button
                disabled={authBusy}
                type="submit"
                className="h-10 w-full rounded bg-[#111111] font-semibold uppercase tracking-wider text-white hover:bg-[#27272A]"
              >
                {authBusy ? 'Authenticating...' : configured === false ? 'Claim & Enter Admin Panel' : 'Enter Control Panel'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleStaffAuth} className="space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Staff Email</label>
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="manager@fexo.com"
                  className="h-10 w-full rounded border border-[#E8E8E8] px-3"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Password</label>
                <input
                  type="password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-10 w-full rounded border border-[#E8E8E8] px-3"
                  required
                />
              </div>
              <button
                disabled={authBusy}
                type="submit"
                className="h-10 w-full rounded bg-[#111111] font-semibold uppercase tracking-wider text-white hover:bg-[#27272A]"
              >
                {authBusy ? 'Signing In...' : 'Sign In As Staff'}
              </button>
            </form>
          )}

          <button
            onClick={() => navigate('/')}
            className="flex w-full items-center justify-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#111111]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Return to FEXO Storefront
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // AUTHENTICATED ADMIN WORKSPACE (27 MODULES)
  // ---------------------------------------------------------------------------
  const canView = (mod: AdminModuleKey) => {
    if (Object.keys(permissions).length === 0) return true;
    return Boolean(permissions[mod]?.view);
  };

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <AdminDashboardOverview onNavigateModule={setActiveModule} />;
      case 'website_builder':
        return <AdminWebsiteBuilder onNavigateModule={setActiveModule} onStatusChanged={loadSessionMeta} />;
      case 'homepage':
        return <AdminHomepageBuilder onDraftUpdated={() => setHasUnpublished(true)} />;
      case 'header':
      case 'navigation':
      case 'footer':
      case 'theme':
        return <AdminAppearanceNav mode={activeModule} onDraftUpdated={() => setHasUnpublished(true)} />;
      case 'products':
        return <AdminProductsManager openNewTrigger={newProductTrigger} />;
      case 'categories':
      case 'brands':
      case 'collections':
        return <AdminCatalogTaxonomy mode={activeModule} />;
      case 'media':
      case 'pages':
        return <AdminContentMedia mode={activeModule} openNewPageTrigger={newPageTrigger} />;
      case 'orders':
      case 'customers':
      case 'inventory':
      case 'coupons':
      case 'reviews':
        return <AdminCommerceOps mode={activeModule} />;
      case 'seo':
      case 'emails':
      case 'shipping':
      case 'payments':
      case 'tax':
      case 'users':
      case 'reports':
      case 'settings':
      case 'activity':
        return <AdminPlatformConfig mode={activeModule} onDraftUpdated={() => setHasUnpublished(true)} />;
      case 'engagement':
        return <AdminEngagementNotifications />;
      default:
        return null;
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F5F2EC]/45 text-[#111111]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && <div onClick={() => setSidebarOpen(false)} className="fixed inset-0 z-30 bg-black/40 lg:hidden" />}

      {/* Left 27-Module Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[#E8E8E8] bg-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#E8E8E8] px-5">
          <div className="flex items-center gap-2.5">
            <img src="/assets/fexo-logo-dark.png" alt="FEXO" className="h-6 w-auto object-contain" />
            <span className="rounded bg-[#111111] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
              CMS
            </span>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden"><X className="h-4 w-4" /></button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {ADMIN_MODULE_GROUPS.map((grp) => {
            const items = ADMIN_MODULES.filter((m) => m.group === grp && canView(m.key));
            if (items.length === 0) return null;
            return (
              <div key={grp}>
                <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#A1A1AA]">{grp}</p>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const active = activeModule === item.key;
                    return (
                      <button
                        key={item.key}
                        onClick={() => {
                          setActiveModule(item.key);
                          setSidebarOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                          active ? 'bg-[#111111] text-white' : 'text-[#52525B] hover:bg-[#F5F2EC] hover:text-[#111111]'
                        }`}
                      >
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-[#E8E8E8] p-3 text-xs space-y-2">
          <button
            onClick={() => navigate('/')}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-[#E8E8E8] py-2 font-semibold text-[#111111] hover:bg-[#F5F2EC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> View Live Storefront
          </button>
          <button
            onClick={logoutAdmin}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-red-200 py-2 font-semibold text-red-700 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out Admin
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Bar: Global Search, Quick Actions, Notifications, Role Profile */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[#E8E8E8] bg-white px-4 lg:px-6">
          <div className="flex items-center gap-3 flex-1 max-w-lg">
            <button onClick={() => setSidebarOpen(true)} className="rounded p-1.5 hover:bg-[#F5F2EC] lg:hidden">
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative w-full">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#A1A1AA]" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Global search: products, orders, customers, pages..."
                className="h-9 w-full rounded border border-[#E8E8E8] bg-[#FAFAFA] pl-9 pr-3 text-xs focus:border-[#111111] focus:bg-white focus:outline-none"
              />
              {searchResults && (
                <div className="absolute left-0 right-0 top-10 z-50 max-h-80 overflow-y-auto rounded-md border border-[#E8E8E8] bg-white p-3 shadow-lg text-xs space-y-2">
                  {searchResults.products.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#52525B]">Products</p>
                      {searchResults.products.map((p) => (
                        <button
                          key={p.id}
                          onClick={() => { setActiveModule('products'); setSearchQuery(''); }}
                          className="block w-full rounded px-2 py-1 text-left hover:bg-[#F5F2EC]"
                        >
                          {p.name} <span className="font-mono text-[#52525B]">({p.sku_prefix})</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.orders.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#52525B]">Orders</p>
                      {searchResults.orders.map((o) => (
                        <button
                          key={o.id}
                          onClick={() => { setActiveModule('orders'); setSearchQuery(''); }}
                          className="block w-full rounded px-2 py-1 text-left hover:bg-[#F5F2EC]"
                        >
                          {o.order_number} · {o.order_status}
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.customers.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#52525B]">Customers</p>
                      {searchResults.customers.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => { setActiveModule('customers'); setSearchQuery(''); }}
                          className="block w-full rounded px-2 py-1 text-left hover:bg-[#F5F2EC]"
                        >
                          {c.full_name} ({c.email})
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.pages.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#52525B]">Pages</p>
                      {searchResults.pages.map((pg) => (
                        <button
                          key={pg.id}
                          onClick={() => { setActiveModule('pages'); setSearchQuery(''); }}
                          className="block w-full rounded px-2 py-1 text-left hover:bg-[#F5F2EC]"
                        >
                          {pg.title} (/page/{pg.slug})
                        </button>
                      ))}
                    </div>
                  )}
                  {!searchResults.products.length && !searchResults.orders.length && !searchResults.customers.length && !searchResults.pages.length && (
                    <p className="text-center text-[#52525B] py-2">No matching records found.</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Quick Actions + Notifications + Profile */}
          <div className="flex items-center gap-2">
            {canView('products') && (
              <button
                onClick={() => { setActiveModule('products'); setNewProductTrigger((n) => n + 1); }}
                className="hidden sm:inline-flex h-8 items-center gap-1 rounded border border-[#E8E8E8] px-2.5 text-xs font-semibold hover:bg-[#F5F2EC]"
              >
                <Plus className="h-3.5 w-3.5" /> Product
              </button>
            )}
            {canView('pages') && (
              <button
                onClick={() => { setActiveModule('pages'); setNewPageTrigger((n) => n + 1); }}
                className="hidden md:inline-flex h-8 items-center gap-1 rounded border border-[#E8E8E8] px-2.5 text-xs font-semibold hover:bg-[#F5F2EC]"
              >
                <Plus className="h-3.5 w-3.5" /> Page
              </button>
            )}
            <button
              onClick={handlePreviewDraft}
              className="inline-flex h-8 items-center gap-1 rounded border border-[#E8E8E8] px-2.5 text-xs font-semibold hover:bg-[#F5F2EC]"
              title="Preview Storefront With Draft Changes"
            >
              <Eye className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Preview</span>
            </button>
            {permissions.website_builder?.publish !== false && (
              <button
                disabled={publishing}
                onClick={handleQuickPublish}
                className={`inline-flex h-8 items-center gap-1 rounded px-3 text-xs font-semibold text-white ${
                  hasUnpublished ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#111111] hover:bg-[#27272A]'
                }`}
              >
                <UploadCloud className="h-3.5 w-3.5" /> {publishing ? '...' : hasUnpublished ? 'Publish Changes' : 'Published'}
              </button>
            )}

            <div className="relative">
              <button onClick={() => setNotifOpen(!notifOpen)} className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]">
                <Bell className="h-4 w-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-10 z-50 w-72 rounded-md border border-[#E8E8E8] bg-white p-3 shadow-lg text-xs">
                  <p className="mb-2 font-bold text-[#111111]">Recent Admin Activity</p>
                  <div className="divide-y divide-[#F0F0F0] max-h-64 overflow-y-auto">
                    {notifications.map((n) => (
                      <div key={n.id} className="py-2">
                        <p className="font-medium text-[#111111]">{n.summary}</p>
                        <p className="text-[10px] text-[#52525B]">{n.actor_email} · {n.created_at}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden lg:flex items-center gap-1.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] px-2.5 py-1 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-[#8A7356]" />
              <div className="leading-tight">
                <p className="font-bold text-[#111111]">{roleName}</p>
                <p className="text-[10px] text-[#52525B]">{adminEmail || 'admin@fexo.com'}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 lg:p-6">
          {renderModule()}
        </main>
      </div>
    </div>
  );
};
