import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Check } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { CmsHomepageSection, ProductCardItem } from '../types/store';
import { ProductCard } from '../components/ProductCard';

export const HomePage: React.FC = () => {
  const { banners, brands, cms, loadingBootstrap, refreshBootstrap, recentlyViewed, navigate, showToast } = useStore();
  const [slideIdx, setSlideIdx] = useState(0);
  const [newArrivals, setNewArrivals] = useState<ProductCardItem[]>([]);
  const [bestSellers, setBestSellers] = useState<ProductCardItem[]>([]);
  const [trendingTab, setTrendingTab] = useState<'trending' | 'popularity' | 'newest'>('trending');
  const [featuredProducts, setFeaturedProducts] = useState<ProductCardItem[]>([]);
  const [showcaseProducts, setShowcaseProducts] = useState<Record<string, ProductCardItem[]>>({});
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const heroSlides = banners.filter((b) => b.slot_type === 'hero' && b.active === 1);
  const sections: CmsHomepageSection[] = cms?.homepageSections || [];

  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [heroSlides.length]);

  useEffect(() => {
    let active = true;
    setLoadingProducts(true);
    Promise.all([
      apiFetch<{ products: ProductCardItem[] }>('/api/products?newArrival=1&limit=8'),
      apiFetch<{ products: ProductCardItem[] }>('/api/products?bestSeller=1&sort=popularity&limit=8'),
    ])
      .then(([na, bs]) => {
        if (!active) return;
        setNewArrivals(na.products);
        setBestSellers(bs.products);
      })
      .catch(() => {
        // handled gracefully via empty state
      })
      .finally(() => {
        if (active) setLoadingProducts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const showcases = sections.filter((s) => s.section_type === 'category_showcase');
    if (showcases.length === 0) return;
    let active = true;

    const tasks = showcases
      .map((s) => ({
        slug: String(s.config?.categorySlug || '').trim(),
        limit: Math.max(4, Number(s.config?.productCount || 4)),
      }))
      .filter((t) => t.slug);

    Promise.all(
      tasks.map((t) =>
        apiFetch<{ products: ProductCardItem[] }>(
          `/api/products?category=${encodeURIComponent(t.slug)}&limit=${t.limit}`
        ).then((res) => [t.slug, res.products] as const)
      )
    )
      .then((entries) => {
        if (!active) return;
        const next: Record<string, ProductCardItem[]> = {};
        for (const [slug, items] of entries) {
          next[slug] = items;
        }
        setShowcaseProducts(next);
      })
      .catch(() => {
        // ignore transient showcase fetch error
      });

    return () => {
      active = false;
    };
  }, [cms?.homepageSections]);

  useEffect(() => {
    let active = true;
    const query =
      trendingTab === 'trending'
        ? '/api/products?trending=1&limit=8'
        : trendingTab === 'popularity'
          ? '/api/products?sort=popularity&limit=8'
          : '/api/products?newArrival=1&limit=8';

    apiFetch<{ products: ProductCardItem[] }>(query)
      .then((res) => {
        if (active) setFeaturedProducts(res.products);
      })
      .catch(() => {
        // ignore transient fetch error
      });
    return () => {
      active = false;
    };
  }, [trendingTab]);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim() || !newsletterEmail.includes('@')) return;
    setSubscribed(true);
    setNewsletterEmail('');
    showToast('Subscribed to FEXO seasonal dispatches');
  };

  const renderSection = (sec: CmsHomepageSection) => {
    const cfg = sec.config || {};

    switch (sec.section_type) {
      case 'announcement': {
        return (
          <section
            key={sec.id}
            style={{ backgroundColor: String(cfg.bgColor || '#111111'), color: String(cfg.textColor || '#F5F2EC') }}
            className="px-4 py-3 text-center text-xs font-medium tracking-wider"
          >
            <button onClick={() => navigate(String(cfg.href || '/shop'))} className="hover:underline">
              {String(cfg.text || sec.title)}
            </button>
          </section>
        );
      }

      case 'hero_banner': {
        const useSlides = cfg.useHeroSlides !== false && heroSlides.length > 0;
        const slides = useSlides
          ? heroSlides
          : [
              {
                id: sec.id,
                title: String(cfg.heading || 'DRESS BEYOND ORDINARY.'),
                subtitle: String(
                  cfg.subheading ||
                    "FEXO – Redefining Modern Men's Style. Tailored essentials, heritage craftsmanship, and contemporary silhouettes."
                ),
                image_url: String(cfg.desktopImage || '/src/assets/images/hero_menswear_formal_1796562232143.jpg'),
                cta_label: String(cfg.primaryCtaText || 'SHOP MEN'),
                cta_href: String(cfg.primaryCtaHref || '/shop/clothing'),
              },
            ];
        const alignClass =
          cfg.textAlign === 'center' ? 'items-center text-center' : cfg.textAlign === 'right' ? 'items-end text-right' : 'items-start text-left';
        const overlayPct = Math.min(90, Math.max(15, Number(cfg.overlayOpacity ?? 60)));

        return (
          <section key={sec.id} className="relative overflow-hidden bg-[#111111]">
            <div className="relative w-full" style={{ height: String(cfg.bannerHeight || '640px') }}>
              {slides.map((slide, idx) => {
                const isPrimary = idx === 0;
                const secondaryLabel =
                  cfg.secondaryCtaText === '' ? '' : String(cfg.secondaryCtaText || 'EXPLORE COLLECTION');
                return (
                  <div
                    key={slide.id}
                    className={`absolute inset-0 transition-opacity duration-700 ${
                      idx === slideIdx % slides.length ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none z-0'
                    }`}
                  >
                    <img
                      src={slide.image_url}
                      alt={slide.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center"
                    />
                    <div
                      className="absolute inset-0"
                      style={{ background: `linear-gradient(to top, rgba(17,17,17,${overlayPct / 100 + 0.2}), rgba(17,17,17,${overlayPct / 200}), transparent)` }}
                    />
                    <div className={`absolute inset-0 mx-auto flex max-w-[1440px] flex-col justify-end px-6 pb-12 sm:px-10 sm:pb-16 lg:px-14 ${alignClass}`}>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#C9BBA8]">
                        {String(cfg.eyebrow || 'FEXO — NEW SEASON 2026')}
                      </p>
                      {isPrimary ? (
                        <h1 className="mt-3 max-w-3xl font-serif text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
                          {String(cfg.heading || slide.title)}
                        </h1>
                      ) : (
                        <h2 className="mt-3 max-w-3xl font-serif text-4xl font-semibold tracking-tight text-white sm:text-5xl lg:text-6xl">
                          {slide.title}
                        </h2>
                      )}
                      <p className="mt-3 max-w-xl text-sm text-[#F5F2EC]/90 sm:text-base">
                        {isPrimary ? String(cfg.subheading || slide.subtitle) : slide.subtitle}
                      </p>
                      <div className="mt-7 flex flex-wrap items-center gap-3 sm:gap-4">
                        <button
                          onClick={() => navigate(isPrimary ? String(cfg.primaryCtaHref || slide.cta_href) : slide.cta_href)}
                          className="inline-flex items-center gap-2 rounded bg-white px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#111111] transition-colors hover:bg-[#C9BBA8]"
                        >
                          {isPrimary ? String(cfg.primaryCtaText || 'SHOP MEN') : slide.cta_label}
                          <ArrowRight className="h-4 w-4" />
                        </button>
                        {secondaryLabel && (
                          <button
                            onClick={() => navigate(String(cfg.secondaryCtaHref || '/shop/collections'))}
                            className="inline-flex items-center gap-2 rounded border border-white/80 bg-[#111111]/50 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-xs transition-colors hover:bg-white hover:text-[#111111]"
                          >
                            {secondaryLabel}
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {slides.length > 1 && (
                <>
                  <button
                    onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                    aria-label="Previous campaign slide"
                    className="absolute left-4 top-1/2 z-20 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/85 text-[#111111] shadow hover:bg-white"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                    aria-label="Next campaign slide"
                    className="absolute right-4 top-1/2 z-20 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-white/85 text-[#111111] shadow hover:bg-white"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>
          </section>
        );
      }

      case 'new_arrivals': {
        const count = Number(cfg.productCount || 4);
        return (
          <section key={sec.id} className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between border-b border-[#E8E8E8] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  {String(cfg.eyebrow || 'Latest Drop')}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                  {String(cfg.heading || 'New Arrivals')}
                </h2>
              </div>
              <button
                onClick={() => navigate(String(cfg.viewAllHref || '/shop/new-arrivals'))}
                className="text-xs font-semibold uppercase tracking-wider text-[#111111] underline underline-offset-4 hover:text-zinc-600"
              >
                {String(cfg.viewAllLabel || 'View All New Arrivals')}
              </button>
            </div>
            {loadingProducts ? (
              <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-6">
                {Array.from({ length: count }).map((_, idx) => (
                  <div key={idx} className="aspect-[3/4] animate-pulse bg-[#F5F2EC]" />
                ))}
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-6">
                {newArrivals.slice(0, count).map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </section>
        );
      }

      case 'promo_banner': {
        if (cfg.layout === 'single-banner') {
          return (
            <section key={sec.id} className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
              <div className="relative overflow-hidden rounded-lg border border-[#E8E8E8] bg-[#111111] text-white">
                {Boolean(cfg.desktopImage) && (
                  <img
                    src={String(cfg.desktopImage)}
                    alt={String(cfg.heading || sec.title)}
                    referrerPolicy="no-referrer"
                    className="h-72 w-full object-cover opacity-75 sm:h-96"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-r from-[#111111]/85 via-[#111111]/45 to-transparent flex flex-col justify-center p-8 sm:p-12">
                  <h2 className="max-w-xl font-serif text-3xl font-semibold sm:text-4xl">
                    {String(cfg.heading || sec.title)}
                  </h2>
                  {Boolean(cfg.subheading) && <p className="mt-2 max-w-md text-xs text-[#F5F2EC]/90 sm:text-sm">{String(cfg.subheading)}</p>}
                  <button
                    onClick={() => navigate(String(cfg.ctaHref || '/shop'))}
                    className="mt-5 inline-flex w-fit items-center gap-2 rounded bg-white px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#111111] hover:bg-[#C9BBA8]"
                  >
                    {String(cfg.ctaText || 'Shop Now')} <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </section>
          );
        }

        return (
          <section key={sec.id} className="mx-auto max-w-[1440px] px-4 pb-12 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[
                {
                  title: String(cfg.leftTitle || 'Tailored Menswear'),
                  eyebrow: String(cfg.leftEyebrow || 'Clothing Edit'),
                  sub: String(cfg.leftSubtitle || ''),
                  cta: String(cfg.leftCta || 'EXPLORE CLOTHING'),
                  href: String(cfg.leftHref || '/shop/clothing'),
                  img: String(cfg.leftImage || '/src/assets/images/cat_menswear_studio_1796490703099.jpg'),
                },
                {
                  title: String(cfg.rightTitle || 'Precision Timepieces'),
                  eyebrow: String(cfg.rightEyebrow || 'Watches Edit'),
                  sub: String(cfg.rightSubtitle || ''),
                  cta: String(cfg.rightCta || 'EXPLORE WATCHES'),
                  href: String(cfg.rightHref || '/shop/watches'),
                  img: String(cfg.rightImage || '/src/assets/images/cat_watches_studio_1796562231433.jpg'),
                },
              ].map((card) => (
                <div
                  key={card.title}
                  onClick={() => navigate(card.href)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(card.href)}
                  className="group relative aspect-[4/5] sm:aspect-[16/11] cursor-pointer overflow-hidden border border-[#E8E8E8] bg-[#F5F2EC]"
                >
                  <img
                    src={card.img}
                    alt={card.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top transition-transform duration-700 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#111111]/80 via-[#111111]/20 to-transparent" />
                  <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-8">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#C9BBA8]">{card.eyebrow}</p>
                    <h2 className="mt-1 font-serif text-3xl font-semibold text-white">{card.title}</h2>
                    <p className="mt-1.5 max-w-sm text-xs text-[#F5F2EC]/90">{card.sub}</p>
                    <span className="mt-4 inline-flex w-fit items-center gap-2 border-b border-white pb-1 text-xs font-bold uppercase tracking-wider text-white">
                      {card.cta} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      }

      case 'shop_by_category': {
        const items = (cfg.items as Array<{ title: string; subtitle: string; href: string; image: string }>) || [];
        const cols = Number(cfg.columns || 6);
        const gridCols =
          cols <= 3
            ? 'lg:grid-cols-3'
            : cols === 4
              ? 'lg:grid-cols-4'
              : cols === 5
                ? 'lg:grid-cols-5'
                : 'lg:grid-cols-6';

        return (
          <section key={sec.id} className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between border-b border-[#E8E8E8] pb-4">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                  {String(cfg.heading || 'Shop by Category')}
                </h2>
                <p className="mt-1 text-xs text-zinc-500">{String(cfg.subheading || '')}</p>
              </div>
              <button
                onClick={() => navigate('/shop')}
                className="text-xs font-semibold uppercase tracking-wider text-[#111111] underline underline-offset-4 hover:text-zinc-600"
              >
                View Full Catalog
              </button>
            </div>
            <div className={`mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 ${gridCols} lg:gap-6`}>
              {items.map((cat) => (
                <button key={cat.title} onClick={() => navigate(cat.href)} className="group text-left">
                  <div className="aspect-[3/4] overflow-hidden border border-[#E8E8E8] bg-[#F5F2EC]">
                    <img
                      src={cat.image}
                      alt={cat.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-3">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[#111111] group-hover:underline">
                      {cat.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-zinc-500">{cat.subtitle}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        );
      }

      case 'featured_products':
      case 'trending_products':
      case 'best_sellers': {
        const count = Number(cfg.productCount || 8);
        const isTabbed = sec.section_type === 'featured_products' && cfg.mode === 'tabbed';
        const list =
          sec.section_type === 'best_sellers' || cfg.mode === 'best_sellers'
            ? bestSellers
            : sec.section_type === 'trending_products'
              ? featuredProducts
              : featuredProducts;

        return (
          <section
            key={sec.id}
            style={{ backgroundColor: String(cfg.backgroundColor || '#F5F2EC') }}
            className="mt-6 border-y border-[#E8E8E8]"
          >
            <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
              <div className="flex flex-col gap-4 border-b border-[#C9BBA8]/50 pb-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                    {String(cfg.eyebrow || 'Curated Selection')}
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                    {String(cfg.heading || sec.title)}
                  </h2>
                </div>

                {isTabbed && (
                  <div className="flex items-center gap-1 rounded-md border border-[#E8E8E8] bg-white p-1 self-start">
                    {(
                      [
                        { id: 'trending', label: 'Trending Collections' },
                        { id: 'popularity', label: 'Best Sellers' },
                        { id: 'newest', label: 'New Arrivals' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setTrendingTab(tab.id)}
                        className={`rounded px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                          trendingTab === tab.id ? 'bg-[#111111] text-white' : 'text-zinc-600 hover:text-[#111111]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
                {list.slice(0, count).map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'category_showcase': {
        const catSlug = String(cfg.categorySlug || 'clothing');
        const count = Number(cfg.productCount || 4);
        const list = showcaseProducts[catSlug] || [];
        const hasLoaded = Boolean(showcaseProducts[catSlug]);

        return (
          <section
            key={sec.id}
            style={cfg.backgroundColor ? { backgroundColor: String(cfg.backgroundColor) } : undefined}
            className="border-t border-[#E8E8E8]"
          >
            <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
              <div className="flex flex-col gap-3 border-b border-[#E8E8E8] pb-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                    {String(cfg.eyebrow || 'Curated Edit')}
                  </p>
                  <h2 className="mt-1 font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                    {String(cfg.heading || sec.title)}
                  </h2>
                  {Boolean(cfg.subheading) && (
                    <p className="mt-1 text-xs text-zinc-500">{String(cfg.subheading)}</p>
                  )}
                </div>
                <button
                  onClick={() => navigate(String(cfg.viewAllHref || `/shop/${catSlug.split(',')[0]}`))}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#111111] underline underline-offset-4 hover:text-zinc-600 self-start sm:self-auto"
                >
                  {String(cfg.viewAllLabel || 'View All')} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {!hasLoaded ? (
                <div className={`mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 ${count === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} lg:gap-6`}>
                  {Array.from({ length: count }).map((_, idx) => (
                    <div key={idx} className="aspect-[3/4] animate-pulse bg-[#F5F2EC]" />
                  ))}
                </div>
              ) : (
                <div className={`mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 ${count === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} lg:gap-6`}>
                  {list.slice(0, count).map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              )}
            </div>
          </section>
        );
      }

      case 'brand_collections': {
        const cards = (cfg.cards as Array<{ title: string; description: string; cta: string; href: string; image: string }>) || [];
        return (
          <section key={sec.id} className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between border-b border-[#E8E8E8] pb-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  {String(cfg.eyebrow || 'Signature Focus')}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                  {String(cfg.heading || sec.title)}
                </h2>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
              {cards.map((card) => (
                <button
                  key={card.title}
                  onClick={() => navigate(card.href)}
                  className="group overflow-hidden rounded-lg border border-[#E8E8E8] bg-[#F5F2EC] text-left transition-colors hover:border-[#111111]"
                >
                  <div className="aspect-[4/3] overflow-hidden">
                    <img
                      src={card.image}
                      alt={card.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>
                  <div className="p-6">
                    <h3 className="font-serif text-2xl font-semibold text-[#111111]">{card.title}</h3>
                    <p className="mt-1.5 text-xs text-zinc-600">{card.description}</p>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#111111] group-hover:underline">
                      {card.cta} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        );
      }

      case 'promotional_offers': {
        const occasions = (cfg.occasions as Array<{ name: string; label: string; desc: string; href?: string }>) || [];
        const exclusives = (cfg.exclusives as Array<{ title: string; subtitle: string; href: string }>) || [];
        return (
          <section key={sec.id} className="border-y border-[#E8E8E8] bg-[#F5F2EC]">
            <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <h2 className="font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                    {String(cfg.leftHeading || 'Shop by Occasion')}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600">{String(cfg.leftSubheading || '')}</p>
                  <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {occasions.map((occ, idx) => (
                      <button
                        key={occ.name}
                        onClick={() => navigate(occ.href || `/shop?occasion=${encodeURIComponent(occ.name)}`)}
                        className="flex items-center justify-between rounded border border-[#E8E8E8] bg-white px-5 py-4 text-left transition-colors hover:border-[#111111]"
                      >
                        <div>
                          <p className="text-[11px] font-semibold text-[#C9BBA8]">0{idx + 1}</p>
                          <h3 className="mt-0.5 text-sm font-bold text-[#111111]">{occ.label}</h3>
                          <p className="mt-0.5 text-xs text-zinc-500">{occ.desc}</p>
                        </div>
                        <ArrowRight className="h-4 w-4 text-zinc-400" />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="lg:col-span-5">
                  <h2 className="font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                    {String(cfg.rightHeading || 'Exclusive Collections')}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-600">{String(cfg.rightSubheading || '')}</p>
                  <div className="mt-5 grid grid-cols-1 gap-3">
                    {exclusives.map((col) => (
                      <button
                        key={col.title}
                        onClick={() => navigate(col.href)}
                        className="flex items-center justify-between rounded border border-[#E8E8E8] bg-white px-5 py-4 text-left transition-colors hover:border-[#111111]"
                      >
                        <div>
                          <h3 className="text-sm font-bold text-[#111111]">{col.title}</h3>
                          <p className="mt-0.5 text-xs text-zinc-500">{col.subtitle}</p>
                        </div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[#111111]">Shop →</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      }

      case 'brand_directory': {
        return (
          <section key={sec.id} className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between border-b border-[#E8E8E8] pb-4">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#111111] sm:text-3xl">
                  {String(cfg.heading || 'Featured Labels')}
                </h2>
                <p className="mt-1 text-xs text-zinc-500">{String(cfg.subheading || '')}</p>
              </div>
              <div className="hidden sm:flex items-center gap-3 text-xs">
                <span className="text-zinc-500">Shop by Value:</span>
                <button onClick={() => navigate('/shop?maxPrice=1999')} className="font-semibold text-[#111111] hover:underline">
                  Under ₹1,999
                </button>
                <span className="text-zinc-300">·</span>
                <button onClick={() => navigate('/shop?maxPrice=2999')} className="font-semibold text-[#111111] hover:underline">
                  Under ₹2,999
                </button>
                <span className="text-zinc-300">·</span>
                <button onClick={() => navigate('/shop?minDiscount=30')} className="font-semibold text-[#111111] underline decoration-[#C9BBA8] decoration-2 underline-offset-4">
                  30%+ Off
                </button>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {brands.map((brand) => (
                <button
                  key={brand.id}
                  onClick={() => navigate(`/shop?brand=${brand.slug}`)}
                  className="group flex flex-col justify-between rounded border border-[#E8E8E8] bg-white p-5 text-left transition-colors hover:border-[#111111] hover:bg-[#F5F2EC]/40"
                >
                  <span className="font-serif text-lg font-bold tracking-wider text-[#111111]">{brand.name}</span>
                  <span className="mt-2 text-xs text-zinc-500">{brand.tagline}</span>
                </button>
              ))}
            </div>
          </section>
        );
      }

      case 'newsletter': {
        return (
          <section key={sec.id} className="border-t border-[#E8E8E8] bg-[#F5F2EC]">
            <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center lg:px-8">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
                  {String(cfg.eyebrow || "FEXO — Redefining Modern Men's Style.")}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-semibold text-[#111111]">
                  {String(cfg.heading || 'Receive Seasonal Lookbooks')}
                </h2>
                <p className="mt-1 text-xs text-zinc-600">{String(cfg.description || '')}</p>
              </div>
              {subscribed ? (
                <div className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
                  <Check className="h-4 w-4" /> You are subscribed to FEXO seasonal dispatches.
                </div>
              ) : (
                <form onSubmit={handleSubscribe} className="flex w-full max-w-md gap-2">
                  <input
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder={String(cfg.placeholder || 'Enter your email address')}
                    className="flex-1 rounded border border-[#E8E8E8] bg-white px-3.5 py-2.5 text-xs text-[#111111] focus:border-[#111111] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white transition-colors hover:bg-zinc-800 shrink-0"
                  >
                    {String(cfg.buttonText || 'Subscribe')}
                  </button>
                </form>
              )}
            </div>
          </section>
        );
      }

      case 'custom_html': {
        return (
          <section key={sec.id} className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-8">
            <div
              className="rounded-lg border border-[#E8E8E8] bg-white p-8 text-sm leading-relaxed text-[#111111]"
              dangerouslySetInnerHTML={{ __html: String(cfg.html || '') }}
            />
          </section>
        );
      }

      default:
        return null;
    }
  };

  return (
    <main className="bg-white text-[#111111]">
      {loadingBootstrap && sections.length === 0 ? (
        <div className="mx-auto max-w-[1440px] px-4 py-16 sm:px-6 lg:px-8">
          <div className="h-[460px] animate-pulse rounded-md bg-[#F5F2EC]" />
        </div>
      ) : sections.length === 0 ? (
        <section className="mx-auto max-w-2xl px-4 py-24 text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8A7356]">FEXO Storefront</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold text-[#111111]">Unable to load storefront catalog</h1>
          <p className="mt-3 text-xs leading-relaxed text-[#52525B]">
            The backend API (<code className="rounded bg-[#F5F2EC] px-1.5 py-0.5">/api/bootstrap</code>) did not respond.
            If you deployed on Vercel, ensure <code className="rounded bg-[#F5F2EC] px-1.5 py-0.5">api/index.ts</code>,{' '}
            <code className="rounded bg-[#F5F2EC] px-1.5 py-0.5">vercel.json</code>, and Node.js <code className="rounded bg-[#F5F2EC] px-1.5 py-0.5">22.x</code> are enabled.
          </p>
          <button
            type="button"
            onClick={() => refreshBootstrap()}
            className="mt-6 rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
          >
            Retry Loading Store
          </button>
        </section>
      ) : (
        sections.map(renderSection)
      )}

      {recentlyViewed.length > 0 && (
        <section className="mx-auto max-w-[1440px] border-t border-[#E8E8E8] px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between pb-4">
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Recently Viewed</h2>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
            {recentlyViewed.slice(0, 4).map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
};
