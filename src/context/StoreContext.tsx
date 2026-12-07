import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, getAdminToken, getCustomerToken, setAdminToken, setCustomerToken } from '../lib/api';
import type {
  Banner,
  Brand,
  CartPayload,
  Category,
  CmsPayload,
  CouponSummary,
  ProductCardItem,
  UserProfile,
  WishlistItem,
} from '../types/store';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface StoreContextValue {
  currentPath: string;
  navigate: (path: string) => void;
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  coupons: CouponSummary[];
  popularSearches: string[];
  cms: CmsPayload | null;
  cmsPreviewMode: boolean;
  setCmsPreviewMode: (draft: boolean) => void;
  refreshBootstrap: (forceDraft?: boolean) => Promise<void>;
  cart: CartPayload;
  wishlist: WishlistItem[];
  wishlistIds: Set<number>;
  user: UserProfile | null;
  adminEmail: string | null;
  recentlyViewed: ProductCardItem[];
  recentSearches: string[];
  loadingBootstrap: boolean;
  toast: ToastState | null;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  refreshCart: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  addToBag: (variantId: number, quantity?: number) => Promise<boolean>;
  updateCartQty: (itemId: number, quantity: number) => Promise<void>;
  removeCartItem: (itemId: number) => Promise<void>;
  applyCoupon: (code: string) => Promise<void>;
  removeCoupon: () => Promise<void>;
  toggleWishlist: (productId: number, variantId?: number | null) => Promise<void>;
  moveWishlistToBag: (productId: number) => Promise<void>;
  recordProductView: (product: ProductCardItem) => void;
  recordSearchTerm: (term: string) => void;
  loginCustomer: (token: string, user: UserProfile) => Promise<void>;
  logoutCustomer: () => void;
  refreshUser: () => Promise<void>;
  loginAdmin: (token: string, email: string) => void;
  logoutAdmin: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  policyModal: string | null;
  setPolicyModal: (topic: string | null) => void;
}

const EMPTY_CART: CartPayload = {
  items: [],
  totalItems: 0,
  mrpTotal: 0,
  productDiscount: 0,
  subtotal: 0,
  couponCode: '',
  appliedCoupon: null,
  couponDiscount: 0,
  deliveryFee: 0,
  freeDeliveryThreshold: 1999,
  taxAmount: 0,
  totalPayable: 0,
};

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname + window.location.search);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [coupons, setCoupons] = useState<CouponSummary[]>([]);
  const [popularSearches, setPopularSearches] = useState<string[]>([]);
  const [cms, setCms] = useState<CmsPayload | null>(null);
  const [cmsPreviewMode, setCmsPreviewMode] = useState<boolean>(() =>
    window.location.search.includes('cmsPreview=draft')
  );
  const [cart, setCart] = useState<CartPayload>(EMPTY_CART);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [recentlyViewed, setRecentlyViewed] = useState<ProductCardItem[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [policyModal, setPolicyModal] = useState<string | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }, []);

  const navigate = useCallback((path: string) => {
    const target = path.startsWith('/') ? path : `/${path}`;
    if (window.location.pathname + window.location.search !== target) {
      window.history.pushState({}, '', target);
    }
    setCurrentPath(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Apply dynamic theme CSS variables, document title, meta description & favicon
  useEffect(() => {
    if (!cms) return;
    const root = document.documentElement;
    const c = cms.theme?.colours || {};
    const t = cms.theme?.typography || {};
    const l = cms.theme?.layout || {};
    if (c.primary) root.style.setProperty('--fexo-primary', c.primary);
    if (c.secondary) root.style.setProperty('--fexo-secondary', c.secondary);
    if (c.background) root.style.setProperty('--fexo-bg', c.background);
    if (c.text) root.style.setProperty('--fexo-text', c.text);
    if (c.accent) root.style.setProperty('--fexo-accent', c.accent);
    if (c.border) root.style.setProperty('--fexo-border', c.border);
    if (t.headingFont) root.style.setProperty('--fexo-heading-font', `"${t.headingFont}", Georgia, serif`);
    if (t.bodyFont) root.style.setProperty('--fexo-body-font', `"${t.bodyFont}", system-ui, sans-serif`);
    if (l.maxContentWidth) root.style.setProperty('--fexo-max-width', l.maxContentWidth);
    if (l.buttonRadius) root.style.setProperty('--fexo-btn-radius', l.buttonRadius);

    if (cms.seo?.site_title) {
      document.title = cms.seo.site_title;
    }
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && cms.seo?.site_description) {
      metaDesc.setAttribute('content', cms.seo.site_description);
    }
    const fav = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (fav && (cms.seo?.favicon_url || cms.theme?.faviconUrl)) {
      fav.href = cms.seo?.favicon_url || cms.theme?.faviconUrl || '/favicon.png';
    }
  }, [cms]);

  const refreshCart = useCallback(async () => {
    try {
      const data = await apiFetch<CartPayload>('/api/cart');
      if (data && Array.isArray(data.items)) setCart(data);
    } catch {
      // ignore transient error
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    try {
      const data = await apiFetch<{ items: WishlistItem[] }>('/api/wishlist');
      setWishlist(Array.isArray(data?.items) ? data.items : []);
    } catch {
      // ignore
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!getCustomerToken()) {
      setUser(null);
      return;
    }
    try {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setCustomerToken(null);
      setUser(null);
    }
  }, []);

  const refreshBootstrap = useCallback(async (forceDraft?: boolean) => {
    try {
      const useDraft = forceDraft !== undefined ? forceDraft : cmsPreviewMode;
      const boot = await apiFetch<{
        categories: Category[];
        brands: Brand[];
        banners: Banner[];
        coupons: CouponSummary[];
        popularSearches: string[];
        cms?: CmsPayload;
      }>('/api/bootstrap');

      setCategories(Array.isArray(boot?.categories) ? boot.categories : []);
      setBrands(Array.isArray(boot?.brands) ? boot.brands : []);
      setBanners(Array.isArray(boot?.banners) ? boot.banners : []);
      setCoupons(Array.isArray(boot?.coupons) ? boot.coupons : []);
      setPopularSearches(Array.isArray(boot?.popularSearches) ? boot.popularSearches : []);

      if (useDraft && getAdminToken()) {
        try {
          const draftCms = await apiFetch<CmsPayload>('/api/cms/preview', { useAdminToken: true });
          setCms(draftCms);
        } catch {
          if (boot.cms) setCms(boot.cms);
        }
      } else if (boot.cms) {
        setCms(boot.cms);
      }
    } catch (err) {
      console.error('Bootstrap refresh failed:', err);
    }
  }, [cmsPreviewMode]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [boot, cartRes, wlRes] = await Promise.all([
          apiFetch<{
            categories: Category[];
            brands: Brand[];
            banners: Banner[];
            coupons: CouponSummary[];
            popularSearches: string[];
            cms?: CmsPayload;
          }>('/api/bootstrap'),
          apiFetch<CartPayload>('/api/cart'),
          apiFetch<{ items: WishlistItem[] }>('/api/wishlist'),
        ]);
        if (!active) return;
        setCategories(Array.isArray(boot?.categories) ? boot.categories : []);
        setBrands(Array.isArray(boot?.brands) ? boot.brands : []);
        setBanners(Array.isArray(boot?.banners) ? boot.banners : []);
        setCoupons(Array.isArray(boot?.coupons) ? boot.coupons : []);
        setPopularSearches(Array.isArray(boot?.popularSearches) ? boot.popularSearches : []);
        if (boot?.cms) setCms(boot.cms);
        if (cartRes && Array.isArray(cartRes.items)) setCart(cartRes);
        setWishlist(Array.isArray(wlRes?.items) ? wlRes.items : []);
      } catch (err) {
        console.error('Bootstrap failed:', err);
      } finally {
        if (active) setLoadingBootstrap(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const addToBag = useCallback(
    async (variantId: number, quantity = 1) => {
      try {
        const updated = await apiFetch<CartPayload>('/api/cart/items', {
          method: 'POST',
          body: JSON.stringify({ variantId, quantity }),
        });
        setCart(updated);
        showToast('Added to shopping bag');
        return true;
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Unable to add item', 'error');
        return false;
      }
    },
    [showToast]
  );

  const updateCartQty = useCallback(
    async (itemId: number, quantity: number) => {
      try {
        const updated = await apiFetch<CartPayload>(`/api/cart/items/${itemId}`, {
          method: 'PATCH',
          body: JSON.stringify({ quantity }),
        });
        setCart(updated);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Unable to update quantity', 'error');
      }
    },
    [showToast]
  );

  const removeCartItem = useCallback(
    async (itemId: number) => {
      try {
        const updated = await apiFetch<CartPayload>(`/api/cart/items/${itemId}`, { method: 'DELETE' });
        setCart(updated);
        showToast('Item removed from bag', 'info');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Failed to remove item', 'error');
      }
    },
    [showToast]
  );

  const applyCoupon = useCallback(
    async (code: string) => {
      try {
        const updated = await apiFetch<CartPayload>('/api/cart/coupon', {
          method: 'POST',
          body: JSON.stringify({ code }),
        });
        setCart(updated);
        showToast(`Coupon ${code.toUpperCase()} applied`);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Invalid coupon', 'error');
      }
    },
    [showToast]
  );

  const removeCoupon = useCallback(async () => {
    const updated = await apiFetch<CartPayload>('/api/cart/coupon', { method: 'DELETE' });
    setCart(updated);
    showToast('Coupon removed', 'info');
  }, [showToast]);

  const toggleWishlist = useCallback(
    async (productId: number, variantId: number | null = null) => {
      try {
        const res = await apiFetch<{ saved: boolean }>('/api/wishlist/toggle', {
          method: 'POST',
          body: JSON.stringify({ productId, variantId }),
        });
        await refreshWishlist();
        showToast(res.saved ? 'Saved to wishlist' : 'Removed from wishlist', res.saved ? 'success' : 'info');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Could not update wishlist', 'error');
      }
    },
    [refreshWishlist, showToast]
  );

  const moveWishlistToBag = useCallback(
    async (productId: number) => {
      try {
        const res = await apiFetch<{ cart: CartPayload }>(`/api/wishlist/move-to-bag/${productId}`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        setCart(res.cart);
        await refreshWishlist();
        showToast('Moved to shopping bag');
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Unable to move to bag', 'error');
      }
    },
    [refreshWishlist, showToast]
  );

  const recordProductView = useCallback((product: ProductCardItem) => {
    setRecentlyViewed((prev) => [product, ...prev.filter((p) => p.id !== product.id)].slice(0, 8));
  }, []);

  const recordSearchTerm = useCallback((term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => [clean, ...prev.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, 6));
  }, []);

  const loginCustomer = useCallback(
    async (token: string, nextUser: UserProfile) => {
      setCustomerToken(token);
      setUser(nextUser);
      await Promise.all([refreshCart(), refreshWishlist()]);
      setAuthModalOpen(false);
      showToast(`Welcome back, ${nextUser.fullName || nextUser.full_name || 'Guest'}`);
    },
    [refreshCart, refreshWishlist, showToast]
  );

  const logoutCustomer = useCallback(() => {
    setCustomerToken(null);
    setUser(null);
    refreshCart();
    refreshWishlist();
    showToast('Signed out', 'info');
  }, [refreshCart, refreshWishlist, showToast]);

  const loginAdmin = useCallback((token: string, email: string) => {
    setAdminToken(token);
    setAdminEmail(email);
  }, []);

  const logoutAdmin = useCallback(() => {
    setAdminToken(null);
    setAdminEmail(null);
    setCmsPreviewMode(false);
  }, []);

  useEffect(() => {
    if (!getAdminToken()) {
      setAdminEmail(null);
    }
  }, []);

  const wishlistIds = new Set(wishlist.map((w) => w.product_id));

  return (
    <StoreContext.Provider
      value={{
        currentPath,
        navigate,
        categories,
        brands,
        banners,
        coupons,
        popularSearches,
        cms,
        cmsPreviewMode,
        setCmsPreviewMode,
        refreshBootstrap,
        cart,
        wishlist,
        wishlistIds,
        user,
        adminEmail,
        recentlyViewed,
        recentSearches,
        loadingBootstrap,
        toast,
        showToast,
        refreshCart,
        refreshWishlist,
        addToBag,
        updateCartQty,
        removeCartItem,
        applyCoupon,
        removeCoupon,
        toggleWishlist,
        moveWishlistToBag,
        recordProductView,
        recordSearchTerm,
        loginCustomer,
        logoutCustomer,
        refreshUser,
        loginAdmin,
        logoutAdmin,
        authModalOpen,
        setAuthModalOpen,
        policyModal,
        setPolicyModal,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
