import React, { useState } from 'react';
import { Check, ExternalLink, Mail, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { FexoLogo } from './FexoLogo';

export const Footer: React.FC = () => {
  const { cms, navigate, showToast } = useStore();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [country, setCountry] = useState(cms?.footer?.default_country || 'India');
  const [currency, setCurrency] = useState(cms?.footer?.default_currency || 'INR (₹)');

  const f = cms?.footer;
  const generalCfg = (cms?.settings?.general_config || {}) as { supportEmail?: string; supportPhone?: string };
  const contactEmail = (f?.contact_email !== undefined ? f.contact_email : (generalCfg.supportEmail ?? 'concierge@fexo.com')).trim();
  const contactPhone = (f?.contact_phone !== undefined ? f.contact_phone : (generalCfg.supportPhone ?? '+91 22 4890 1122')).trim();
  const telHref = contactPhone.replace(/[^+\d]/g, '');

  const bgColor = f?.bg_color || '#111111';
  const textColor = f?.text_color || '#FFFFFF';
  const accentColor = f?.accent_color || '#C9BBA8';
  const fontFamily = f?.font_family || 'Plus Jakarta Sans';
  const logoUrl = f?.logo_url || '/assets/fexo-logo-white.png';
  const logoWidth = f?.logo_width || 136;

  const columns = f?.columns || [];
  const socialLinks = (f?.socialLinks || []).filter((s) => s.enabled !== false);
  const paymentMethods = f?.paymentMethods || [];
  const bottomLinks = f?.bottomLinks || [];

  const handleLinkClick = (href: string) => {
    if (href.startsWith('http://') || href.startsWith('https://')) {
      showToast(`External link: ${href}`, 'info');
      return;
    }
    navigate(href);
  };

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !email.includes('@')) return;
    setSubscribed(true);
    setEmail('');
    showToast('Subscribed to FEXO updates');
  };

  return (
    <footer
      style={{
        backgroundColor: bgColor,
        color: textColor,
        fontFamily: `"${fontFamily}", system-ui, sans-serif`,
      }}
      className="border-t border-[#E8E8E8]"
    >
      <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-8">
        {/* Optional Footer Newsletter */}
        {f?.newsletter_enabled !== 0 && (
          <div className="mb-12 flex flex-col items-start justify-between gap-6 border-b border-white/10 pb-10 md:flex-row md:items-center">
            <div>
              <h3 className="font-serif text-2xl font-semibold">
                {f?.newsletter_heading || 'Receive Seasonal Lookbooks'}
              </h3>
              <p className="mt-1 text-xs opacity-75">
                {f?.newsletter_description || 'Early access to new capsule drops, private previews, and member offers.'}
              </p>
            </div>
            {subscribed ? (
              <div className="flex items-center gap-2 rounded border border-emerald-400/40 bg-emerald-950/50 px-4 py-2.5 text-xs font-semibold text-emerald-200">
                <Check className="h-4 w-4" /> Subscribed successfully.
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="flex w-full max-w-md gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={f?.newsletter_placeholder || 'Enter your email address'}
                  className="flex-1 rounded border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs text-white placeholder:text-white/50 focus:border-white focus:outline-none"
                />
                <button
                  type="submit"
                  style={{ backgroundColor: accentColor, color: '#111111' }}
                  className="rounded px-5 py-2.5 text-xs font-bold uppercase tracking-wider transition-opacity hover:opacity-90 shrink-0"
                >
                  {f?.newsletter_button_text || 'Subscribe'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Dynamic Columns Grid */}
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4 lg:grid-cols-6">
          <div className="col-span-2 md:col-span-4 lg:col-span-2">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt="FEXO"
                referrerPolicy="no-referrer"
                style={{ width: `${logoWidth}px` }}
                className="h-auto object-contain"
              />
            ) : (
              <FexoLogo variant="white" size="lg" />
            )}
            <p style={{ color: accentColor }} className="mt-4 text-xs font-medium tracking-wide">
              {f?.brand_tagline || "FEXO – Redefining Modern Men's Style."}
            </p>
            <p className="mt-2 max-w-xs text-xs leading-relaxed opacity-70">
              {f?.brand_description || "Exclusively curated men's clothing, footwear, watches, accessories, grooming, and performance essentials."}
            </p>

            {(contactEmail || contactPhone) && (
              <div className="mt-4 flex flex-col items-start gap-2">
                {contactEmail && (
                  <a
                    href={`mailto:${contactEmail}`}
                    className="group inline-flex items-center gap-2 text-xs text-white/90 transition-colors duration-200 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9BBA8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111111]"
                  >
                    <Mail className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:scale-105" style={{ color: accentColor }} aria-hidden="true" />
                    <span>{contactEmail}</span>
                  </a>
                )}
                {contactPhone && telHref && (
                  <a
                    href={`tel:${telHref}`}
                    className="group inline-flex items-center gap-2 text-xs tabular-nums text-white/90 transition-colors duration-200 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9BBA8] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111111]"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-hover:scale-105" style={{ color: accentColor }} aria-hidden="true" />
                    <span>{contactPhone}</span>
                  </a>
                )}
              </div>
            )}

            {socialLinks.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-3">
                {socialLinks.map((soc) => (
                  <a
                    key={soc.platform}
                    href={soc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-white/15 px-2.5 py-1 text-[11px] opacity-80 hover:border-white/50 hover:opacity-100"
                  >
                    <span>{soc.platform}</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {columns.map((col) => (
            <div key={col.id}>
              <h4 style={{ color: accentColor }} className="text-xs font-bold uppercase tracking-wider">
                {col.title}
              </h4>
              <ul className="mt-3 space-y-2 text-xs opacity-75">
                {col.links.map((link) => (
                  <li key={link.id}>
                    <button onClick={() => handleLinkClick(link.href)} className="text-left hover:underline hover:opacity-100">
                      {link.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom Copyright, Selectors & Payment Badges */}
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-white/15 pt-6 text-xs opacity-70 lg:flex-row">
          <div className="flex flex-wrap items-center gap-4">
            <p>
              © {f?.copyright_year || new Date().getFullYear()} {f?.copyright_text || 'FEXO. All rights reserved.'}
            </p>
            {bottomLinks.map((bl) => (
              <button key={bl.label} onClick={() => handleLinkClick(bl.href)} className="hover:underline">
                {bl.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {f?.show_country_selector !== 0 && (
              <select
                aria-label="Country selector"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="rounded border border-white/20 bg-transparent px-2 py-1 text-[11px] focus:outline-none"
              >
                <option value="India" className="text-[#111111]">India</option>
                <option value="United Kingdom" className="text-[#111111]">United Kingdom</option>
                <option value="UAE" className="text-[#111111]">UAE</option>
                <option value="Singapore" className="text-[#111111]">Singapore</option>
              </select>
            )}
            {f?.show_currency_selector !== 0 && (
              <select
                aria-label="Currency selector"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="rounded border border-white/20 bg-transparent px-2 py-1 text-[11px] focus:outline-none"
              >
                <option value="INR (₹)" className="text-[#111111]">INR (₹)</option>
                <option value="USD ($)" className="text-[#111111]">USD ($)</option>
                <option value="GBP (£)" className="text-[#111111]">GBP (£)</option>
                <option value="AED" className="text-[#111111]">AED</option>
              </select>
            )}
            {f?.show_payment_icons !== 0 && paymentMethods.length > 0 && (
              <span className="text-[11px]">Payments: {paymentMethods.join(' · ')}</span>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
