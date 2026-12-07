import React, { useEffect, useState } from 'react';
import { ArrowRight, Clock, Mail, Phone } from 'lucide-react';
import { apiFetch, getAdminToken } from '../lib/api';
import { useStore } from '../context/StoreContext';

interface PageRecord {
  id: number;
  title: string;
  slug: string;
  hero_subtitle: string;
  hero_image: string;
  content_html: string;
  cta_label: string;
  cta_href: string;
  seo_title: string;
  seo_description: string;
  status: string;
}

export const CmsPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { navigate, cmsPreviewMode, cms } = useStore();
  const [page, setPage] = useState<PageRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const generalCfg = (cms?.settings?.general_config || {}) as {
    supportEmail?: string;
    supportPhone?: string;
    supportHours?: string;
  };
  const footerCfg = cms?.footer;
  const contactEmail = (footerCfg?.contact_email !== undefined ? footerCfg.contact_email : (generalCfg.supportEmail ?? 'concierge@fexo.com')).trim();
  const contactPhone = (footerCfg?.contact_phone !== undefined ? footerCfg.contact_phone : (generalCfg.supportPhone ?? '+91 22 4890 1122')).trim();
  const supportHours = (generalCfg.supportHours || 'Monday to Saturday, 10:00 AM – 7:00 PM IST').trim();
  const telHref = contactPhone.replace(/[^+\d]/g, '');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const previewQuery = cmsPreviewMode && getAdminToken() ? '?preview=draft' : '';
    apiFetch<{ page: PageRecord }>(`/api/pages/${encodeURIComponent(slug)}${previewQuery}`, {
      useAdminToken: Boolean(previewQuery),
    })
      .then((res) => {
        if (active) {
          setPage(res.page);
          if (res.page.seo_title) document.title = res.page.seo_title;
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Page not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, cmsPreviewMode]);

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
        <div className="h-8 w-64 animate-pulse bg-[#F5F2EC]" />
        <div className="mt-4 h-4 w-96 animate-pulse bg-[#F5F2EC]" />
        <div className="mt-8 h-48 animate-pulse bg-[#F5F2EC]" />
      </main>
    );
  }

  if (error || !page) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#111111]">Page Unavailable</h1>
        <p className="mt-2 text-sm text-zinc-600">{error || 'The requested page could not be found.'}</p>
        <button
          onClick={() => navigate('/')}
          className="mt-6 rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white"
        >
          Return Home
        </button>
      </main>
    );
  }

  return (
    <main className="bg-white text-[#111111]">
      <section className="border-b border-[#E8E8E8] bg-[#F5F2EC]">
        <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">FEXO</p>
          <h1 className="mt-2 font-serif text-4xl font-semibold text-[#111111] sm:text-5xl">{page.title}</h1>
          {page.hero_subtitle && <p className="mt-3 text-sm text-zinc-600 sm:text-base">{page.hero_subtitle}</p>}
        </div>
      </section>

      {page.hero_image && (
        <div className="mx-auto max-w-4xl px-4 pt-10 sm:px-6 lg:px-8">
          <img
            src={page.hero_image}
            alt={page.title}
            referrerPolicy="no-referrer"
            className="h-72 w-full rounded-lg border border-[#E8E8E8] object-cover"
          />
        </div>
      )}

      <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        {slug === 'contact-us' && (contactEmail || contactPhone || supportHours) && (
          <div className="mb-10 rounded-md border border-[#E8E8E8] bg-[#F5F2EC] p-6 sm:p-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Direct Channels</p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-[#111111]">Client Concierge</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {contactEmail && (
                <a
                  href={`mailto:${contactEmail}`}
                  className="group flex items-start gap-3.5 rounded border border-[#E8E8E8] bg-white p-4 transition-colors duration-200 hover:border-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                >
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Concierge Email</p>
                    <p className="mt-1 text-sm font-medium text-[#111111] group-hover:underline">{contactEmail}</p>
                  </div>
                </a>
              )}
              {contactPhone && telHref && (
                <a
                  href={`tel:${telHref}`}
                  className="group flex items-start gap-3.5 rounded border border-[#E8E8E8] bg-white p-4 transition-colors duration-200 hover:border-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
                >
                  <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Concierge Telephone</p>
                    <p className="mt-1 text-sm font-medium tabular-nums text-[#111111] group-hover:underline">{contactPhone}</p>
                  </div>
                </a>
              )}
            </div>
            {supportHours && (
              <div className="mt-4 flex items-center gap-2 border-t border-[#E8E8E8] pt-4 text-xs text-zinc-600">
                <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
                <span>
                  <strong className="font-semibold text-[#111111]">Support Hours:</strong> {supportHours}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Sanitized server-side HTML authored in FEXO Admin Content & Pages */}
        <div
          className="prose prose-zinc max-w-none space-y-4 text-sm leading-relaxed text-zinc-700 [&_h2]:font-serif [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:text-[#111111] [&_h3]:text-lg [&_h3]:font-semibold [&_a]:underline [&_strong]:text-[#111111]"
          dangerouslySetInnerHTML={{ __html: page.content_html }}
        />

        {page.cta_label && page.cta_href && (
          <div className="mt-10 border-t border-[#E8E8E8] pt-8">
            <button
              onClick={() => navigate(page.cta_href)}
              className="inline-flex items-center gap-2 rounded bg-[#111111] px-6 py-3 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
            >
              {page.cta_label} <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </article>
    </main>
  );
};
