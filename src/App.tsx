import React from 'react';
import { Eye, Heart, Home, Search, ShoppingBag, User } from 'lucide-react';
import { StoreProvider, useStore } from './context/StoreContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { BagPage } from './pages/BagPage';
import { WishlistPage } from './pages/WishlistPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { CmsPage } from './pages/CmsPage';
import { UnsubscribePage } from './pages/UnsubscribePage';

function AppRouter() {
  const {
    currentPath,
    navigate,
    cart,
    wishlist,
    user,
    setAuthModalOpen,
    toast,
    cmsPreviewMode,
    setCmsPreviewMode,
    refreshBootstrap,
  } = useStore();
  const pathname = currentPath.split('?')[0];
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/');

  let view: React.ReactNode = <HomePage />;

  if (pathname === '/' || pathname === '') {
    view = <HomePage />;
  } else if (pathname === '/shop') {
    view = <CatalogPage categorySlug="all" />;
  } else if (pathname.startsWith('/shop/')) {
    const slug = pathname.replace('/shop/', '').split('/')[0];
    view = <CatalogPage categorySlug={slug || 'all'} />;
  } else if (pathname.startsWith('/collection/')) {
    const slug = pathname.replace('/collection/', '').split('/')[0];
    view = <CatalogPage categorySlug="all" collectionSlug={slug} />;
  } else if (pathname.startsWith('/product/')) {
    const slug = pathname.replace('/product/', '').split('/')[0];
    view = <ProductDetailPage slug={slug} />;
  } else if (pathname.startsWith('/page/')) {
    const slug = pathname.replace('/page/', '').split('/')[0];
    view = <CmsPage slug={slug} />;
  } else if (pathname === '/bag') {
    view = <BagPage />;
  } else if (pathname === '/wishlist') {
    view = <WishlistPage />;
  } else if (pathname === '/checkout') {
    view = <CheckoutPage />;
  } else if (pathname === '/account') {
    view = <AccountPage />;
  } else if (pathname === '/unsubscribe') {
    view = <UnsubscribePage />;
  } else if (isAdminRoute) {
    view = <AdminPage />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#111111]">
      {!isAdminRoute && cmsPreviewMode && (
        <div className="flex items-center justify-between bg-[#111111] px-4 py-2 text-xs text-[#F5F2EC] border-b border-[#C9BBA8]/40">
          <span className="flex items-center gap-2 font-semibold">
            <Eye className="h-3.5 w-3.5 text-[#C9BBA8]" />
            Draft Preview Mode — Viewing unpublished CMS changes
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/admin')}
              className="rounded border border-[#C9BBA8]/60 px-3 py-1 font-semibold text-[#C9BBA8] hover:bg-[#C9BBA8] hover:text-[#111111]"
            >
              Back to Admin Builder
            </button>
            <button
              onClick={async () => {
                setCmsPreviewMode(false);
                await refreshBootstrap(false);
              }}
              className="rounded bg-white px-3 py-1 font-semibold text-[#111111]"
            >
              View Live Store
            </button>
          </div>
        </div>
      )}

      {!isAdminRoute && <Header />}
      <div className={`flex-1 ${isAdminRoute ? '' : 'pb-16 md:pb-0'}`}>{view}</div>
      {!isAdminRoute && <Footer />}
      <AuthModal />

      {/* Mobile Sticky Bottom Navigation (Storefront only) */}
      {!isAdminRoute && (
        <nav className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-around border-t border-[#E8E8E8] bg-white/95 backdrop-blur-sm md:hidden">
          <button
            onClick={() => navigate('/')}
            className={`flex flex-col items-center text-[10px] font-semibold ${
              pathname === '/' ? 'text-[#111111]' : 'text-zinc-500'
            }`}
          >
            <Home className="h-4 w-4" />
            <span className="mt-0.5">Home</span>
          </button>
          <button
            onClick={() => navigate('/shop')}
            className={`flex flex-col items-center text-[10px] font-semibold ${
              pathname.startsWith('/shop') ? 'text-[#111111]' : 'text-zinc-500'
            }`}
          >
            <Search className="h-4 w-4" />
            <span className="mt-0.5">Shop</span>
          </button>
          <button
            onClick={() => navigate('/wishlist')}
            className={`relative flex flex-col items-center text-[10px] font-semibold ${
              pathname === '/wishlist' ? 'text-[#111111]' : 'text-zinc-500'
            }`}
          >
            <Heart className="h-4 w-4" />
            {wishlist.length > 0 && (
              <span className="absolute -right-2 -top-1 rounded-full bg-[#111111] px-1 text-[9px] text-white tabular-nums">
                {wishlist.length}
              </span>
            )}
            <span className="mt-0.5">Wishlist</span>
          </button>
          <button
            onClick={() => navigate('/bag')}
            className={`relative flex flex-col items-center text-[10px] font-semibold ${
              pathname === '/bag' ? 'text-[#111111]' : 'text-zinc-500'
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            {cart.totalItems > 0 && (
              <span className="absolute -right-2 -top-1 rounded-full bg-[#111111] px-1 text-[9px] text-[#F5F2EC] tabular-nums">
                {cart.totalItems}
              </span>
            )}
            <span className="mt-0.5">Bag</span>
          </button>
          <button
            onClick={() => (user ? navigate('/account') : setAuthModalOpen(true))}
            className={`flex flex-col items-center text-[10px] font-semibold ${
              pathname === '/account' ? 'text-[#111111]' : 'text-zinc-500'
            }`}
          >
            <User className="h-4 w-4" />
            <span className="mt-0.5">{user ? 'Account' : 'Sign In'}</span>
          </button>
        </nav>
      )}

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-16 right-4 z-50 rounded border px-4 py-2.5 text-xs font-semibold shadow-lg md:bottom-6 ${
            toast.tone === 'error'
              ? 'border-red-200 bg-red-600 text-white'
              : toast.tone === 'info'
                ? 'border-[#E8E8E8] bg-white text-[#111111]'
                : 'border-[#111111] bg-[#111111] text-[#F5F2EC]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AppRouter />
    </StoreProvider>
  );
}
