import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
  ChevronRight,
  Clock,
  TrendingUp,
} from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { FexoLogo } from './FexoLogo';
import { NotificationBell } from './NotificationBell';

interface SuggestResponse {
  products: Array<{
    id: number;
    name: string;
    slug: string;
    selling_price: number;
    brand_name: string;
    category_name: string;
  }>;
  brands: Array<{ id: number; name: string; slug: string }>;
  categories: Array<{ id: number; name: string; slug: string }>;
  collections?: Array<{ id: number; name: string; slug: string }>;
}

export const Header: React.FC = () => {
  const {
    categories,
    banners,
    cms,
    cart,
    wishlist,
    user,
    navigate,
    currentPath,
    popularSearches,
    recentSearches,
    recordSearchTerm,
    setAuthModalOpen,
  } = useStore();

  const [announcementOpen, setAnnouncementOpen] = useState(true);
  const [announcementIdx, setAnnouncementIdx] = useState(0);
  const [activeMegaId, setActiveMegaId] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestResponse | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const megaTimerRef = useRef<number | null>(null);

  const headerCfg = cms?.headerConfig || {};
  const theme = cms?.theme;
  const logoSrc = headerCfg.logoUrl || theme?.logoUrl || '/assets/fexo-logo-dark.png';
  const logoWidth = Number(headerCfg.logoWidth || 112);
  const logoHeight = Number(headerCfg.logoHeight || 40);
  const isLogoCentered = headerCfg.logoPosition === 'center';
  const headerBg = headerCfg.bgColor || '#FFFFFF';
  const headerText = headerCfg.textColor || '#111111';
  const headerHeight = Number(headerCfg.headerHeight || 64);
  const navFont = headerCfg.navFont || 'Plus Jakarta Sans';
  const navFontSize = Math.min(11.5, Number(headerCfg.navFontSize || 11.5));
  const searchPlaceholder = headerCfg.searchPlaceholder || 'Search shirts, sneakers, watches, oud...';
  const searchHeight = Number(headerCfg.searchHeight || 36);
  const stickyHeader = headerCfg.stickyHeader !== false;
  const iconColor = headerCfg.iconColor || headerText;
  const iconSize = Number(headerCfg.iconSize || 20);
  const showSearch = headerCfg.showSearch !== false;
  const showProfileIcon = headerCfg.showProfileIcon !== false;
  const showWishlistIcon = headerCfg.showWishlistIcon !== false;
  const showBagIcon = headerCfg.showBagIcon !== false;

  const fallbackAnn = banners.find((b) => b.slot_type === 'announcement');
  const announcementMessages = useMemo(() => {
    if (Array.isArray(headerCfg.announcementMessages) && headerCfg.announcementMessages.length > 0) {
      return headerCfg.announcementMessages;
    }
    if (fallbackAnn) {
      return [{ text: fallbackAnn.title, href: fallbackAnn.cta_href }];
    }
    return [];
  }, [headerCfg.announcementMessages, fallbackAnn]);

  useEffect(() => {
    if (announcementMessages.length <= 1) return;
    const t = window.setInterval(() => {
      setAnnouncementIdx((prev) => (prev + 1) % announcementMessages.length);
    }, 5000);
    return () => window.clearInterval(t);
  }, [announcementMessages.length]);

  // Dynamic primary menu items from navigation_menus/navigation_items (fallback to navCategories)
  const primaryMenuItems = useMemo(() => {
    const primary = cms?.navigationMenus?.find((m) => m.menu_key === 'primary_header') || cms?.navigationMenus?.[0];
    if (primary && primary.items.length > 0) {
      const tops = primary.items.filter((i) => !i.parent_id && i.enabled === 1);
      return tops.map((top) => {
        const children = primary.items.filter((c) => c.parent_id === top.id && c.enabled === 1);
        const groupsMap = new Map<string, Array<{ id: number; label: string; href: string }>>();
        for (const ch of children) {
          const grpTitle = ch.column_title || 'Explore';
          const list = groupsMap.get(grpTitle) || [];
          list.push({ id: ch.id, label: ch.label, href: ch.href });
          groupsMap.set(grpTitle, list);
        }
        return {
          id: top.id,
          label: top.label,
          href: top.href,
          promoTitle: top.promo_title,
          promoCaption: top.promo_caption,
          promoImage: top.promo_image,
          promoHref: top.promo_href || top.href,
          groups: Array.from(groupsMap.entries()).map(([title, items]) => ({ title, items })),
        };
      });
    }
    return categories
      .filter((c) => c.is_nav === 1)
      .map((c) => ({
        id: c.id,
        label: c.name,
        href: `/shop/${c.slug}`,
        promoTitle: c.name,
        promoCaption: '',
        promoImage: c.image_url,
        promoHref: `/shop/${c.slug}`,
        groups: c.subcategories?.length
          ? [{ title: 'Shop', items: c.subcategories.map((s) => ({ id: s.id, label: s.name, href: `/shop/${c.slug}?subcategory=${encodeURIComponent(s.name)}` })) }]
          : [],
      }));
  }, [cms?.navigationMenus, categories]);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSuggestions(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<SuggestResponse>(`/api/products/suggest?q=${encodeURIComponent(q)}`);
        setSuggestions(res);
      } catch {
        setSuggestions(null);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const submitSearch = (term: string) => {
    const q = term.trim();
    if (!q) return;
    recordSearchTerm(q);
    setSearchFocused(false);
    setMobileSearchOpen(false);
    navigate(`/shop?search=${encodeURIComponent(q)}`);
  };

  const openMega = (id: number, hasGroups: boolean) => {
    if (megaTimerRef.current) window.clearTimeout(megaTimerRef.current);
    setActiveMegaId(hasGroups ? id : null);
  };

  const scheduleCloseMega = () => {
    if (megaTimerRef.current) window.clearTimeout(megaTimerRef.current);
    megaTimerRef.current = window.setTimeout(() => setActiveMegaId(null), 160);
  };

  const activeMegaItem = primaryMenuItems.find((m) => m.id === activeMegaId && m.groups.length > 0);
  const currentAnnouncement = announcementMessages[announcementIdx % Math.max(1, announcementMessages.length)];

  return (
    <>
      <header
        style={{ backgroundColor: headerBg, color: headerText }}
        className={`${stickyHeader ? 'sticky top-0' : 'relative'} z-40 border-b border-[#E8E8E8] backdrop-blur-sm`}
      >
        {/* Announcement Bar */}
        {announcementOpen && headerCfg.announcementEnabled !== false && currentAnnouncement && (
          <div
            style={{
              backgroundColor: headerCfg.announcementBg || '#111111',
              color: headerCfg.announcementTextColor || '#F5F2EC',
            }}
            className="flex h-8 items-center justify-between px-4 text-xs sm:px-8"
          >
            <div className="w-4" />
            <button
              onClick={() => navigate(currentAnnouncement.href || '/shop')}
              className="truncate text-center font-medium tracking-wider transition-opacity hover:opacity-80"
            >
              {currentAnnouncement.text}
            </button>
            <button
              onClick={() => setAnnouncementOpen(false)}
              aria-label="Dismiss announcement"
              className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Primary Navigation Row */}
        <div
          style={{ minHeight: `${headerHeight}px` }}
          className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8"
          onMouseLeave={scheduleCloseMega}
        >
          {/* Left: Mobile Menu + Brand Logo */}
          <div className={`flex items-center gap-3 shrink-0 ${isLogoCentered ? 'lg:order-2' : ''}`}>
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-[#F5F2EC] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => navigate('/')}
              aria-label="FEXO Home"
              className="flex items-center py-1 shrink-0 focus:outline-none"
            >
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt={theme?.brandName || 'FEXO'}
                  referrerPolicy="no-referrer"
                  style={{ width: `${logoWidth}px`, maxHeight: `${logoHeight}px` }}
                  className="h-auto w-auto object-contain"
                />
              ) : (
                <FexoLogo variant="dark" size="md" />
              )}
            </button>
          </div>

          {/* Center: Desktop Dynamic Navigation */}
          <nav
            style={{ fontFamily: `"${navFont}", system-ui, sans-serif` }}
            className={`hidden lg:flex items-center gap-2.5 xl:gap-4 2xl:gap-5 ${isLogoCentered ? 'lg:order-1' : ''}`}
          >
            {primaryMenuItems.map((item) => {
              const isActive = currentPath === item.href || (item.href !== '/' && currentPath.startsWith(item.href));
              const isSale = item.label.toUpperCase() === 'SALE' || item.href.includes('/sale');
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => openMega(item.id, item.groups.length > 0)}
                  onClick={() => {
                    setActiveMegaId(null);
                    navigate(item.href);
                  }}
                  style={{ fontSize: `${navFontSize}px` }}
                  className={`relative py-5 font-semibold tracking-wider whitespace-nowrap shrink-0 transition-opacity ${
                    isSale
                      ? 'underline decoration-[#C9BBA8] decoration-2 underline-offset-4 hover:opacity-75'
                      : isActive
                        ? 'opacity-100'
                        : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {item.label}
                  <span
                    className={`absolute bottom-0 left-0 h-0.5 w-full bg-current transition-transform duration-150 ${
                      activeMegaId === item.id || isActive ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Right: Search + Profile + Wishlist + Bag */}
          <div className={`flex items-center gap-2 sm:gap-4 shrink-0 ${isLogoCentered ? 'lg:order-3' : ''}`}>
            {showSearch && (
              <div ref={searchContainerRef} className="relative hidden md:block w-40 lg:w-44 xl:w-56 2xl:w-64">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitSearch(searchQuery);
                  }}
                  style={{ height: `${searchHeight}px` }}
                  className="flex items-center rounded-md border border-[#E8E8E8] bg-[#F5F2EC]/60 px-3 focus-within:border-[#111111] focus-within:bg-white transition-colors"
                >
                  <Search className="h-4 w-4 shrink-0 text-zinc-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="ml-2 w-full bg-transparent text-xs text-[#111111] placeholder:text-zinc-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="text-zinc-400 hover:text-[#111111]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </form>

                {searchFocused && (
                  <div className="absolute right-0 top-full mt-2 w-96 rounded-lg border border-[#E8E8E8] bg-white p-4 text-[#111111] shadow-xl z-50">
                    {searchQuery.trim() && suggestions ? (
                      <div className="space-y-4">
                        {suggestions.products.length > 0 && (
                          <div>
                            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                              Matching Styles
                            </p>
                            <div className="divide-y divide-[#E8E8E8]">
                              {suggestions.products.map((p) => (
                                <button
                                  key={p.id}
                                  onClick={() => {
                                    recordSearchTerm(p.name);
                                    setSearchFocused(false);
                                    navigate(`/product/${p.slug}`);
                                  }}
                                  className="flex w-full items-center justify-between py-2 text-left hover:bg-[#F5F2EC]/60 px-1.5 rounded"
                                >
                                  <div className="min-w-0 pr-3">
                                    <p className="truncate text-xs font-semibold text-[#111111]">{p.name}</p>
                                    <p className="text-[11px] text-zinc-500">
                                      {p.brand_name} · {p.category_name}
                                    </p>
                                  </div>
                                  <span className="text-xs font-semibold tabular-nums text-[#111111]">
                                    {formatINR(p.selling_price)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {(suggestions.brands.length > 0 ||
                          suggestions.categories.length > 0 ||
                          (suggestions.collections?.length || 0) > 0) && (
                          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E8E8E8]">
                            {suggestions.brands.map((b) => (
                              <button
                                key={b.id}
                                onClick={() => {
                                  setSearchFocused(false);
                                  navigate(`/shop?brand=${b.slug}`);
                                }}
                                className="rounded border border-[#E8E8E8] px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-[#111111]"
                              >
                                Brand: {b.name}
                              </button>
                            ))}
                            {suggestions.categories.map((c) => (
                              <button
                                key={c.id}
                                onClick={() => {
                                  setSearchFocused(false);
                                  navigate(`/shop/${c.slug}`);
                                }}
                                className="rounded border border-[#E8E8E8] px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-[#111111]"
                              >
                                In {c.name}
                              </button>
                            ))}
                            {suggestions.collections?.map((col) => (
                              <button
                                key={col.id}
                                onClick={() => {
                                  setSearchFocused(false);
                                  navigate(`/collection/${col.slug}`);
                                }}
                                className="rounded border border-[#C9BBA8] bg-[#F5F2EC]/60 px-2.5 py-1 text-xs font-medium text-[#111111] hover:border-[#111111]"
                              >
                                Edit: {col.name}
                              </button>
                            ))}
                          </div>
                        )}

                        {suggestions.products.length === 0 &&
                          suggestions.brands.length === 0 &&
                          suggestions.categories.length === 0 &&
                          (suggestions.collections?.length || 0) === 0 && (
                            <p className="text-xs text-zinc-500">
                              No exact match for “{searchQuery}”. Press Enter to view recommended styles.
                            </p>
                          )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {recentSearches.length > 0 && (
                          <div>
                            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                              <Clock className="h-3 w-3" /> Recent Searches
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {recentSearches.map((term) => (
                                <button
                                  key={term}
                                  onClick={() => submitSearch(term)}
                                  className="rounded border border-[#E8E8E8] bg-[#F5F2EC]/60 px-2.5 py-1 text-xs text-zinc-700 hover:border-[#111111]"
                                >
                                  {term}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        <div>
                          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                            <TrendingUp className="h-3 w-3" /> Popular Searches
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {popularSearches.map((term) => (
                              <button
                                key={term}
                                onClick={() => submitSearch(term)}
                                className="rounded border border-[#E8E8E8] px-2.5 py-1 text-xs text-zinc-700 hover:border-[#111111] hover:text-[#111111]"
                              >
                                {term}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {showSearch && (
              <button
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label="Search products"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md hover:bg-[#F5F2EC] md:hidden"
              >
                <Search style={{ width: iconSize, height: iconSize, color: iconColor }} />
              </button>
            )}

            {showProfileIcon && (
              <button
                onClick={() => (user ? navigate('/account') : setAuthModalOpen(true))}
                className="flex flex-col items-center justify-center rounded-md px-2 py-1 hover:bg-[#F5F2EC]/80 transition-colors"
              >
                <User style={{ width: iconSize, height: iconSize, color: iconColor }} />
                <span className="hidden sm:block text-[10px] font-semibold tracking-wide mt-0.5">
                  {user ? (user.fullName || user.full_name || 'Profile').split(' ')[0] : 'Profile'}
                </span>
              </button>
            )}

            <NotificationBell iconColor={iconColor} iconSize={iconSize} />

            {showWishlistIcon && (
              <button
                onClick={() => navigate('/wishlist')}
                className="relative flex flex-col items-center justify-center rounded-md px-2 py-1 hover:bg-[#F5F2EC]/80 transition-colors"
              >
                <Heart style={{ width: iconSize, height: iconSize, color: iconColor }} />
                {wishlist.length > 0 && (
                  <span className="absolute right-1 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#111111] px-1 text-[10px] font-bold text-white tabular-nums">
                    {wishlist.length}
                  </span>
                )}
                <span className="hidden sm:block text-[10px] font-semibold tracking-wide mt-0.5">Wishlist</span>
              </button>
            )}

            {showBagIcon && (
              <button
                onClick={() => navigate('/bag')}
                className="relative flex flex-col items-center justify-center rounded-md px-2 py-1 hover:bg-[#F5F2EC]/80 transition-colors"
              >
                <ShoppingBag style={{ width: iconSize, height: iconSize, color: iconColor }} />
                {cart.totalItems > 0 && (
                  <span className="absolute right-1 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#111111] px-1 text-[10px] font-bold text-[#F5F2EC] tabular-nums">
                    {cart.totalItems}
                  </span>
                )}
                <span className="hidden sm:block text-[10px] font-semibold tracking-wide mt-0.5">Bag</span>
              </button>
            )}
          </div>

          {/* Dynamic Mega Menu Panel */}
          {activeMegaItem && (
            <div
              onMouseEnter={() => openMega(activeMegaItem.id, true)}
              onMouseLeave={scheduleCloseMega}
              className="absolute left-0 top-full hidden w-full border-b border-[#E8E8E8] bg-white text-[#111111] shadow-xl lg:block z-50"
            >
              <div className="mx-auto grid max-w-[1440px] grid-cols-12 gap-8 px-8 py-8">
                <div className="col-span-8 grid grid-cols-3 gap-8">
                  {activeMegaItem.groups.map((grp) => (
                    <div key={grp.title}>
                      <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#111111] border-b border-[#E8E8E8] pb-1.5">
                        {grp.title}
                      </h4>
                      <ul className="space-y-2">
                        {grp.items.map((sub) => (
                          <li key={sub.id}>
                            <button
                              onClick={() => {
                                setActiveMegaId(null);
                                navigate(sub.href);
                              }}
                              className="text-sm text-zinc-600 transition-colors hover:font-semibold hover:text-[#111111]"
                            >
                              {sub.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className="col-span-4 flex flex-col justify-between overflow-hidden rounded-lg border border-[#E8E8E8] bg-[#F5F2EC] p-6">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">FEXO Edit</p>
                    <h3 className="mt-2 font-serif text-2xl font-semibold text-[#111111]">
                      {activeMegaItem.promoTitle || activeMegaItem.label}
                    </h3>
                    {activeMegaItem.promoCaption && (
                      <p className="mt-2 text-xs leading-relaxed text-zinc-600">{activeMegaItem.promoCaption}</p>
                    )}
                    {activeMegaItem.promoImage && (
                      <img
                        src={activeMegaItem.promoImage}
                        alt={activeMegaItem.promoTitle || activeMegaItem.label}
                        referrerPolicy="no-referrer"
                        className="mt-4 h-32 w-full rounded object-cover"
                      />
                    )}
                  </div>
                  <button
                    onClick={() => {
                      const href = activeMegaItem.promoHref || activeMegaItem.href;
                      setActiveMegaId(null);
                      navigate(href);
                    }}
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#111111] hover:underline"
                  >
                    Explore Collection <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Mobile Search Bar */}
        {mobileSearchOpen && showSearch && (
          <div className="border-t border-[#E8E8E8] bg-white px-4 py-3 md:hidden">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitSearch(searchQuery);
              }}
              className="flex items-center rounded-md border border-[#E8E8E8] bg-[#F5F2EC]/60 px-3 py-2"
            >
              <Search className="h-4 w-4 text-zinc-500" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="ml-2 w-full bg-transparent text-sm text-[#111111] focus:outline-none"
              />
              <button type="submit" className="text-xs font-semibold uppercase tracking-wider text-[#111111]">
                Go
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col bg-white text-[#111111] shadow-2xl overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#E8E8E8] px-5 py-4">
              <FexoLogo variant="dark" size="sm" />
              <button onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation menu" className="p-1 text-zinc-500 hover:text-[#111111]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="divide-y divide-[#E8E8E8] p-4">
              {primaryMenuItems.map((item) => (
                <div key={item.id} className="py-3">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate(item.href);
                    }}
                    className="flex w-full items-center justify-between text-sm font-bold tracking-wide text-[#111111]"
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  </button>
                  {item.groups.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5 pl-1">
                      {item.groups.flatMap((g) => g.items).slice(0, 8).map((sub) => (
                        <button
                          key={sub.id}
                          onClick={() => {
                            setMobileMenuOpen(false);
                            navigate(sub.href);
                          }}
                          className="text-xs text-zinc-600 hover:text-[#111111]"
                        >
                          {sub.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div className="pt-4 space-y-2">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (user) navigate('/account');
                    else setAuthModalOpen(true);
                  }}
                  className="block w-full rounded-md bg-[#111111] px-4 py-2.5 text-center text-xs font-semibold uppercase tracking-wider text-white"
                >
                  {user ? 'My Account & Orders' : 'Sign In / Register'}
                </button>
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate('/admin');
                  }}
                  className="block w-full rounded-md border border-[#E8E8E8] px-4 py-2 text-center text-xs font-semibold text-zinc-700 hover:border-[#111111]"
                >
                  Admin Control Panel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
