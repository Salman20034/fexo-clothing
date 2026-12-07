import React, { useEffect, useState } from 'react';
import { Save, Send, Download, Plus, Trash2, ShieldCheck, FileCode, Edit3, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import { ADMIN_MODULES } from './adminTypes';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

interface Props {
  mode: 'seo' | 'emails' | 'shipping' | 'payments' | 'tax' | 'users' | 'reports' | 'settings' | 'activity';
  onDraftUpdated?: () => void;
}

interface SeoPayload {
  site_title: string;
  site_description: string;
  favicon_url: string;
  default_og_image: string;
  canonical_url: string;
  robots_txt: string;
  structuredData: Record<string, unknown>;
  redirects: Array<{ from: string; to: string }>;
}

interface EmailTemplateRow {
  id: number;
  template_key: string;
  name: string;
  subject: string;
  heading: string;
  body_html: string;
  logo_url: string;
  accent_color: string;
  bg_color: string;
  footer_note: string;
  active: number;
}

interface RoleRow {
  id: number;
  name: string;
  description: string;
  is_system: number;
  permissions: Array<{
    module_key: string;
    can_view: number;
    can_create: number;
    can_edit: number;
    can_delete: number;
    can_publish: number;
  }>;
}

interface AdminUserRow {
  id: number;
  email: string;
  full_name: string;
  role_id: number;
  role_name: string;
  active: number;
  last_login_at: string | null;
}

export const AdminPlatformConfig: React.FC<Props> = ({ mode, onDraftUpdated }) => {
  const { showToast, refreshBootstrap } = useStore();
  const [loading, setLoading] = useState(true);

  const [seo, setSeo] = useState<SeoPayload | null>(null);
  const [sitemapXml, setSitemapXml] = useState('');

  const [templates, setTemplates] = useState<EmailTemplateRow[]>([]);
  const [selectedTpl, setSelectedTpl] = useState<EmailTemplateRow | null>(null);
  const [testEmail, setTestEmail] = useState('');

  const [settingsMap, setSettingsMap] = useState<Record<string, Record<string, unknown>>>({});

  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number>(2);
  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [newStaff, setNewStaff] = useState({ fullName: '', email: '', password: '', roleId: 3 });
  const [editingUser, setEditingUser] = useState<(AdminUserRow & { password?: string }) | null>(null);
  const userSel = useMultiSelect(adminUsers.map((u) => u.id));

  const [reportType, setReportType] = useState<'sales' | 'products' | 'customers' | 'inventory'>('sales');
  const [reportRows, setReportRows] = useState<Array<Record<string, unknown>>>([]);

  const [logs, setLogs] = useState<Array<{ id: number; actor_email: string; actor_role: string; action: string; module: string; summary: string; created_at: string }>>([]);

  const load = async () => {
    setLoading(true);
    try {
      if (mode === 'seo') {
        const [seoRes, xmlRes] = await Promise.all([
          apiFetch<{ seo: SeoPayload }>('/api/admin/seo', { useAdminToken: true }),
          apiFetch<string>('/api/sitemap.xml'),
        ]);
        setSeo(seoRes.seo);
        setSitemapXml(typeof xmlRes === 'string' ? xmlRes : '');
      } else if (mode === 'emails') {
        const res = await apiFetch<{ templates: EmailTemplateRow[] }>('/api/admin/emails', { useAdminToken: true });
        setTemplates(res.templates);
        if (res.templates.length > 0 && !selectedTpl) setSelectedTpl(res.templates[0]);
      } else if (mode === 'shipping' || mode === 'payments' || mode === 'tax' || mode === 'settings') {
        const res = await apiFetch<{ settings: Record<string, Record<string, unknown>> }>('/api/admin/settings', { useAdminToken: true });
        setSettingsMap(res.settings);
      } else if (mode === 'users') {
        const res = await apiFetch<{ roles: RoleRow[]; users: AdminUserRow[] }>('/api/admin/roles', { useAdminToken: true });
        setRoles(res.roles);
        setAdminUsers(res.users);
      } else if (mode === 'reports') {
        const res = await apiFetch<{ rows: Array<Record<string, unknown>> }>(`/api/admin/reports?type=${reportType}`, { useAdminToken: true });
        setReportRows(res.rows);
      } else if (mode === 'activity') {
        const res = await apiFetch<{ logs: typeof logs }>('/api/admin/activity-logs', { useAdminToken: true });
        setLogs(res.logs);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [mode, reportType]);

  if (loading) return <div className="h-96 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />;

  // ---------------------------------------------------------------------------
  // 1. SEO MANAGEMENT
  // ---------------------------------------------------------------------------
  if (mode === 'seo' && seo) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Global SEO, Redirects & Sitemap</h2>
            <p className="text-xs text-[#52525B]">Manage default meta tags, OpenGraph image, canonical URL, robots.txt, JSON-LD schema, and 301 redirects.</p>
          </div>
          <button
            onClick={async () => {
              await apiFetch('/api/admin/seo', { method: 'PUT', useAdminToken: true, body: JSON.stringify(seo) });
              onDraftUpdated?.();
              showToast('Saved draft SEO configuration');
            }}
            className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white"
          >
            <Save className="h-3.5 w-3.5" /> Save SEO Draft
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-2 text-xs">
          <div className="space-y-3 rounded-md border border-[#E8E8E8] bg-white p-5">
            <label className="block font-semibold uppercase text-[#52525B]">Default Site Title</label>
            <input value={seo.site_title} onChange={(e) => setSeo({ ...seo, site_title: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
            <label className="block font-semibold uppercase text-[#52525B]">Meta Description</label>
            <textarea rows={3} value={seo.site_description} onChange={(e) => setSeo({ ...seo, site_description: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-2.5" />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">Canonical URL</label>
                <input value={seo.canonical_url} onChange={(e) => setSeo({ ...seo, canonical_url: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
              </div>
              <div>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">OG Share Image URL</label>
                <input value={seo.default_og_image} onChange={(e) => setSeo({ ...seo, default_og_image: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
              </div>
            </div>
            <label className="block font-semibold uppercase text-[#52525B]">robots.txt</label>
            <textarea rows={4} value={seo.robots_txt} onChange={(e) => setSeo({ ...seo, robots_txt: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-2.5 font-mono text-[11px]" />
          </div>

          <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#111111]">URL Redirect Rules</span>
              <button
                onClick={() => setSeo({ ...seo, redirects: [...seo.redirects, { from: '/old-slug', to: '/shop' }] })}
                className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2.5 py-1 font-semibold"
              >
                <Plus className="h-3 w-3" /> Add Redirect
              </button>
            </div>
            <div className="space-y-2">
              {seo.redirects.map((r, idx) => (
                <div key={idx} className="flex gap-2">
                  <input
                    value={r.from}
                    onChange={(e) => {
                      const next = [...seo.redirects];
                      next[idx] = { ...next[idx], from: e.target.value };
                      setSeo({ ...seo, redirects: next });
                    }}
                    className="h-8 flex-1 rounded border border-[#E8E8E8] px-2 font-mono"
                  />
                  <input
                    value={r.to}
                    onChange={(e) => {
                      const next = [...seo.redirects];
                      next[idx] = { ...next[idx], to: e.target.value };
                      setSeo({ ...seo, redirects: next });
                    }}
                    className="h-8 flex-1 rounded border border-[#E8E8E8] px-2 font-mono"
                  />
                  <button onClick={() => setSeo({ ...seo, redirects: seo.redirects.filter((_, i) => i !== idx) })} className="rounded p-1.5 text-red-600">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div>
              <p className="mb-1 flex items-center gap-1 font-bold text-[#111111]"><FileCode className="h-3.5 w-3.5" /> Live Sitemap XML Preview</p>
              <pre className="max-h-48 overflow-auto rounded border border-[#E8E8E8] bg-[#FAFAFA] p-3 font-mono text-[10px] text-[#52525B]">{sitemapXml}</pre>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. EMAIL TEMPLATES & NOTIFICATIONS
  // ---------------------------------------------------------------------------
  if (mode === 'emails') {
    return (
      <div className="space-y-6">
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">Transactional Email Templates</h2>
          <p className="text-xs text-[#52525B]">Customize all 9 FEXO customer lifecycle emails with brand logo, colours, subject lines, HTML body, and preview.</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            {templates.map((t) => (
              <button
                key={t.id}
                onClick={() => setSelectedTpl(t)}
                className={`w-full rounded-md border p-3.5 text-left text-xs ${
                  selectedTpl?.id === t.id ? 'border-[#111111] bg-[#F5F2EC]/60' : 'border-[#E8E8E8] bg-white'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#111111]">{t.name}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${t.active ? 'bg-emerald-100 text-emerald-800' : 'bg-[#F5F2EC] text-[#52525B]'}`}>
                    {t.active ? 'Active' : 'Paused'}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-[#52525B]">{t.subject}</p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8">
            {selectedTpl && (
              <div className="space-y-4 rounded-md border border-[#E8E8E8] bg-white p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3">
                  <h3 className="font-serif text-xl font-semibold">{selectedTpl.name}</h3>
                  <div className="flex items-center gap-2">
                    <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="test@fexo.com" className="h-8 rounded border border-[#E8E8E8] px-2.5" />
                    <button
                      onClick={async () => {
                        const res = await apiFetch<{ message: string }>(`/api/admin/emails/${selectedTpl.id}/test`, {
                          method: 'POST',
                          useAdminToken: true,
                          body: JSON.stringify({ toEmail: testEmail || undefined }),
                        });
                        showToast(res.message);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded border border-[#111111] px-3 font-semibold"
                    >
                      <Send className="h-3 w-3" /> Send Test
                    </button>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/admin/emails/${selectedTpl.id}`, {
                          method: 'PUT',
                          useAdminToken: true,
                          body: JSON.stringify(selectedTpl),
                        });
                        await load();
                        showToast(`Saved "${selectedTpl.name}"`);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded bg-[#111111] px-3 font-semibold text-white"
                    >
                      <Save className="h-3 w-3" /> Save
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Email Subject</label>
                    <input value={selectedTpl.subject} onChange={(e) => setSelectedTpl({ ...selectedTpl, subject: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold uppercase text-[#52525B]">Headline</label>
                    <input value={selectedTpl.heading} onChange={(e) => setSelectedTpl({ ...selectedTpl, heading: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                  </div>
                </div>
                <textarea rows={5} value={selectedTpl.body_html} onChange={(e) => setSelectedTpl({ ...selectedTpl, body_html: e.target.value })} className="w-full rounded border border-[#E8E8E8] p-2.5 font-mono text-[11px]" />

                {/* Rendered Preview */}
                <div style={{ backgroundColor: selectedTpl.bg_color }} className="rounded border border-[#E8E8E8] p-5">
                  <div className="mx-auto max-w-md rounded bg-white p-6 shadow-xs space-y-3">
                    <img src={selectedTpl.logo_url} alt="FEXO" className="h-6 w-auto" />
                    <h4 style={{ color: selectedTpl.accent_color }} className="font-serif text-xl font-semibold">{selectedTpl.heading}</h4>
                    <div className="text-xs text-[#52525B]" dangerouslySetInnerHTML={{ __html: selectedTpl.body_html }} />
                    <p className="border-t border-[#E8E8E8] pt-3 text-[10px] text-[#A1A1AA]">{selectedTpl.footer_note}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. SHIPPING / PAYMENTS / TAX / GENERAL SETTINGS
  // ---------------------------------------------------------------------------
  if (mode === 'shipping' || mode === 'payments' || mode === 'tax' || mode === 'settings') {
    const keyMap = {
      shipping: 'shipping_config',
      payments: 'payment_config',
      tax: 'tax_config',
      settings: 'general_config',
    };
    const settingKey = keyMap[mode];
    const currentObj = settingsMap[settingKey] || {};
    const gatewaySecrets = (settingsMap.gatewaySecrets || {}) as { razorpayKeyIdConfigured?: boolean; razorpaySecretConfigured?: boolean };

    const updateField = (k: string, val: unknown) => {
      setSettingsMap({ ...settingsMap, [settingKey]: { ...currentObj, [k]: val } });
    };

    const generalLabels: Record<string, string> = {
      storeName: 'Store Name',
      supportEmail: 'Support & Footer Contact Email',
      supportPhone: 'Support & Footer Contact Phone',
      supportHours: 'Concierge Support Hours',
      currencyCode: 'Currency Code',
      currencySymbol: 'Currency Symbol',
      orderPrefix: 'Order Number Prefix',
      maintenanceMode: 'Maintenance Mode',
    };

    const handleSaveSettings = async () => {
      if (mode === 'settings') {
        const emailVal = String(currentObj.supportEmail ?? '').trim();
        const phoneVal = String(currentObj.supportPhone ?? '').trim();
        if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
          showToast('Please enter a valid Support Email address.', 'error');
          return;
        }
        if (phoneVal && (!/^[+\d][\d\s().-]{4,24}$/.test(phoneVal) || phoneVal.replace(/\D/g, '').length < 5)) {
          showToast('Please enter a valid Support Phone number (at least 5 digits).', 'error');
          return;
        }
      }
      try {
        await apiFetch(`/api/admin/settings/${settingKey}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(currentObj),
        });
        await refreshBootstrap();
        onDraftUpdated?.();
        showToast(mode === 'settings' ? 'Saved settings & synced live Footer and Contact page' : `Saved ${mode} configuration`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to save settings', 'error');
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold capitalize text-[#111111]">{mode} Configuration</h2>
            <p className="text-xs text-[#52525B]">Persist live storefront operational rules directly to the FEXO configuration store.</p>
          </div>
          <button
            onClick={handleSaveSettings}
            className="inline-flex items-center gap-1.5 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Save className="h-3.5 w-3.5" /> Save Settings
          </button>
        </div>

        {mode === 'settings' && (
          <div className="rounded-md border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs text-[#111111]">
            <strong>Live Contact Synchronization:</strong> Updating Support Email or Support Phone here immediately updates both the live storefront Footer brand column and the Contact Us page, and keeps the Visual Footer Builder in sync.
          </div>
        )}

        {mode === 'payments' && (
          <div className="rounded-md border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs">
            <p className="font-bold text-[#111111]">Server Payment Credential Status (Secrets Managed Server-Side)</p>
            <p className="mt-1 text-[#52525B]">
              Gateway Key ID: {gatewaySecrets.razorpayKeyIdConfigured ? 'Configured (Masked)' : 'Not configured (Verified Checkout active)'} · Gateway Secret:{' '}
              {gatewaySecrets.razorpaySecretConfigured ? 'Configured (Masked)' : 'Server-side env only'}
            </p>
          </div>
        )}

        <div className="grid gap-4 rounded-md border border-[#E8E8E8] bg-white p-5 sm:grid-cols-2 text-xs">
          {Object.entries(currentObj).map(([k, val]) => {
            const fieldLabel = mode === 'settings' ? (generalLabels[k] || k) : k;
            const inputType = typeof val === 'number' ? 'number' : k === 'supportEmail' ? 'email' : k === 'supportPhone' ? 'tel' : 'text';
            if (Array.isArray(val)) {
              return (
                <div key={k} className="sm:col-span-2">
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">{fieldLabel} (comma-separated)</label>
                  <input
                    value={val.join(', ')}
                    onChange={(e) => updateField(k, e.target.value.split(',').map((s) => s.trim()).filter(Boolean))}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  />
                </div>
              );
            }
            if (typeof val === 'boolean') {
              return (
                <label key={k} className="flex items-center gap-2 rounded border border-[#E8E8E8] p-3">
                  <input type="checkbox" checked={val} onChange={(e) => updateField(k, e.target.checked)} />
                  <span className="font-semibold uppercase text-[#111111]">{fieldLabel}</span>
                </label>
              );
            }
            return (
              <div key={k}>
                <label className="mb-1 block font-semibold uppercase text-[#52525B]">{fieldLabel}</label>
                <input
                  type={inputType}
                  value={String(val ?? '')}
                  onChange={(e) => updateField(k, typeof val === 'number' ? Number(e.target.value) : e.target.value)}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. USER & ROLE MANAGEMENT (RBAC)
  // ---------------------------------------------------------------------------
  if (mode === 'users') {
    const activeRole = roles.find((r) => r.id === selectedRoleId) || roles[0];

    const togglePerm = (moduleKey: string, field: 'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_publish') => {
      if (!activeRole || activeRole.id === 1) return;
      setRoles((prev) =>
        prev.map((r) => {
          if (r.id !== activeRole.id) return r;
          const exists = r.permissions.find((p) => p.module_key === moduleKey);
          const nextPerms = exists
            ? r.permissions.map((p) => (p.module_key === moduleKey ? { ...p, [field]: p[field] ? 0 : 1 } : p))
            : [...r.permissions, { module_key: moduleKey, can_view: 0, can_create: 0, can_edit: 0, can_delete: 0, can_publish: 0, [field]: 1 }];
          return { ...r, permissions: nextPerms };
        })
      );
    };

    return (
      <div className="space-y-6">
        <div className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#111111]">User Accounts & RBAC Permission Matrix</h2>
              <p className="text-xs text-[#52525B]">Manage FEXO admin staff accounts and fine-grained module permissions across 7 operational roles.</p>
            </div>
          </div>

          <div className="grid gap-2.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-4 sm:grid-cols-5 text-xs">
            <input value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} placeholder="Full Name" className="h-9 rounded border border-[#E8E8E8] bg-white px-2.5" />
            <input value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} placeholder="staff@fexo.com" className="h-9 rounded border border-[#E8E8E8] bg-white px-2.5" />
            <input type="password" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} placeholder="Password (6+ chars)" className="h-9 rounded border border-[#E8E8E8] bg-white px-2.5" />
            <select value={newStaff.roleId} onChange={(e) => setNewStaff({ ...newStaff, roleId: Number(e.target.value) })} className="h-9 rounded border border-[#E8E8E8] bg-white px-2">
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button
              onClick={async () => {
                try {
                  await apiFetch('/api/admin/users', { method: 'POST', useAdminToken: true, body: JSON.stringify(newStaff) });
                  setNewStaff({ fullName: '', email: '', password: '', roleId: 3 });
                  await load();
                  showToast('Staff account created');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Creation failed', 'error');
                }
              }}
              className="h-9 rounded bg-[#111111] px-3 font-semibold text-white"
            >
              + Add Staff User
            </button>
          </div>

          <AdminSelectionBar
            totalCount={adminUsers.length}
            selectedCount={userSel.selectedIds.length}
            allSelected={userSel.allSelected}
            onToggleAll={userSel.toggleAll}
            onClear={userSel.clear}
          >
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/admin/users/bulk', {
                  method: 'POST',
                  useAdminToken: true,
                  body: JSON.stringify({ ids: userSel.selectedIds, action: 'activate' }),
                });
                userSel.clear();
                await load();
                showToast('Activated selected staff users');
              }}
              className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              Activate
            </button>
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/admin/users/bulk', {
                  method: 'POST',
                  useAdminToken: true,
                  body: JSON.stringify({ ids: userSel.selectedIds, action: 'disable' }),
                });
                userSel.clear();
                await load();
                showToast('Disabled selected staff users', 'info');
              }}
              className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
            >
              Disable
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm(`Delete ${userSel.selectedIds.length} selected staff account(s)?`)) return;
                await apiFetch('/api/admin/users/bulk', {
                  method: 'POST',
                  useAdminToken: true,
                  body: JSON.stringify({ ids: userSel.selectedIds, action: 'delete' }),
                });
                userSel.clear();
                await load();
                showToast('Deleted selected staff users', 'info');
              }}
              className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
            >
              Delete Selected
            </button>
          </AdminSelectionBar>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E8E8E8] text-[11px] font-semibold uppercase text-[#52525B]">
                  <th className="w-8 py-2">
                    <input type="checkbox" checked={userSel.allSelected} onChange={userSel.toggleAll} />
                  </th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Role</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Last Login</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {adminUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5">
                      <input type="checkbox" checked={userSel.selectedIds.includes(u.id)} onChange={() => userSel.toggleOne(u.id)} />
                    </td>
                    <td className="py-2.5 font-semibold">{u.full_name}</td>
                    <td className="py-2.5 font-mono">{u.email}</td>
                    <td className="py-2.5">
                      <select
                        value={u.role_id}
                        onChange={async (e) => {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ roleId: Number(e.target.value) }),
                          });
                          await load();
                          showToast('User role updated');
                        }}
                        className="h-7 rounded border border-[#E8E8E8] px-2 text-xs"
                      >
                        {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/users/${u.id}`, {
                            method: 'PATCH',
                            useAdminToken: true,
                            body: JSON.stringify({ active: !u.active }),
                          });
                          await load();
                        }}
                        className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${u.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}
                      >
                        {u.active ? 'Active' : 'Disabled'}
                      </button>
                    </td>
                    <td className="py-2.5 font-mono text-[#52525B]">{u.last_login_at || 'Never'}</td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => setEditingUser({ ...u, password: '' })}
                          title="Edit staff user"
                          className="rounded border border-[#E8E8E8] p-1.5 hover:bg-[#F5F2EC]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={async () => {
                            if (!window.confirm(`Delete staff user "${u.full_name}" (${u.email})?`)) return;
                            try {
                              await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE', useAdminToken: true });
                              await load();
                              showToast('Staff account deleted', 'info');
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
                            }
                          }}
                          title="Delete staff user"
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
        </div>

        {editingUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch(`/api/admin/users/${editingUser.id}`, {
                    method: 'PATCH',
                    useAdminToken: true,
                    body: JSON.stringify({
                      fullName: editingUser.full_name,
                      email: editingUser.email,
                      roleId: editingUser.role_id,
                      active: Boolean(editingUser.active),
                      password: editingUser.password || undefined,
                    }),
                  });
                  setEditingUser(null);
                  await load();
                  showToast('Staff user updated');
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Update failed', 'error');
                }
              }}
              className="w-full max-w-md rounded-md bg-white p-6 text-xs space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
                <h3 className="font-serif text-xl font-semibold">Edit Staff User</h3>
                <button type="button" onClick={() => setEditingUser(null)}><X className="h-4 w-4" /></button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Full Name</label>
                  <input value={editingUser.full_name} onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Email</label>
                  <input type="email" value={editingUser.email} onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })} className="h-9 w-full rounded border border-[#E8E8E8] px-3" required />
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">Role</label>
                  <select value={editingUser.role_id} onChange={(e) => setEditingUser({ ...editingUser, role_id: Number(e.target.value) })} className="h-9 w-full rounded border border-[#E8E8E8] px-2">
                    {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold uppercase text-[#52525B]">New Password (optional, 6+ chars)</label>
                  <input type="password" value={editingUser.password || ''} onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })} placeholder="Leave blank to keep existing" className="h-9 w-full rounded border border-[#E8E8E8] px-3" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingUser(null)} className="rounded border border-[#E8E8E8] px-4 py-2 font-semibold">Cancel</button>
                <button type="submit" className="rounded bg-[#111111] px-4 py-2 font-semibold text-white">Save Changes</button>
              </div>
            </form>
          </div>
        )}

        {/* Role Permission Matrix */}
        {activeRole && (
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#111111]" />
                <select value={activeRole.id} onChange={(e) => setSelectedRoleId(Number(e.target.value))} className="h-9 rounded border border-[#E8E8E8] px-3 text-xs font-bold">
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
                <span className="text-xs text-[#52525B]">{activeRole.description}</span>
              </div>
              {activeRole.id !== 1 && (
                <button
                  onClick={async () => {
                    await apiFetch(`/api/admin/roles/${activeRole.id}/permissions`, {
                      method: 'PUT',
                      useAdminToken: true,
                      body: JSON.stringify({
                        permissions: ADMIN_MODULES.map((m) => {
                          const p = activeRole.permissions.find((x) => x.module_key === m.key);
                          return {
                            module_key: m.key,
                            can_view: Boolean(p?.can_view),
                            can_create: Boolean(p?.can_create),
                            can_edit: Boolean(p?.can_edit),
                            can_delete: Boolean(p?.can_delete),
                            can_publish: Boolean(p?.can_publish),
                          };
                        }),
                      }),
                    });
                    showToast(`Saved permissions for ${activeRole.name}`);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-[#111111] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Save className="h-3.5 w-3.5" /> Save Role Matrix
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] uppercase text-[#52525B]">
                    <th className="p-2.5">Module</th>
                    <th className="p-2.5 text-center">View</th>
                    <th className="p-2.5 text-center">Create</th>
                    <th className="p-2.5 text-center">Edit</th>
                    <th className="p-2.5 text-center">Delete</th>
                    <th className="p-2.5 text-center">Publish</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {ADMIN_MODULES.map((m) => {
                    const p = activeRole.permissions.find((x) => x.module_key === m.key);
                    const locked = activeRole.id === 1;
                    return (
                      <tr key={m.key}>
                        <td className="p-2.5 font-medium text-[#111111]">{m.label}</td>
                        {(['can_view', 'can_create', 'can_edit', 'can_delete', 'can_publish'] as const).map((col) => (
                          <td key={col} className="p-2.5 text-center">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={locked ? true : Boolean(p?.[col])}
                              onChange={() => togglePerm(m.key, col)}
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 5. REPORTS & ANALYTICS
  // ---------------------------------------------------------------------------
  if (mode === 'reports') {
    const keys = reportRows[0] ? Object.keys(reportRows[0]) : [];
    const downloadCsv = () => {
      if (!keys.length) return;
      const lines = [keys.join(','), ...reportRows.map((r) => keys.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(','))];
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fexo-${reportType}-report.csv`;
      a.click();
      URL.revokeObjectURL(url);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E8E8E8] bg-white p-5">
          <div>
            <h2 className="font-serif text-2xl font-semibold text-[#111111]">Enterprise Reports & CSV Exports</h2>
            <p className="text-xs text-[#52525B]">Download audited revenue, product performance, customer spend, and inventory valuation reports.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {(['sales', 'products', 'customers', 'inventory'] as const).map((rt) => (
              <button
                key={rt}
                onClick={() => setReportType(rt)}
                className={`rounded px-3 py-1.5 font-semibold capitalize ${reportType === rt ? 'bg-[#111111] text-white' : 'border border-[#E8E8E8]'}`}
              >
                {rt}
              </button>
            ))}
            <button onClick={downloadCsv} className="inline-flex items-center gap-1 rounded bg-[#8A7356] px-3 py-1.5 font-semibold text-white">
              <Download className="h-3.5 w-3.5" /> Download CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-md border border-[#E8E8E8] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] uppercase text-[#52525B]">
                {keys.map((k) => <th key={k} className="p-3">{k.replace(/_/g, ' ')}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {reportRows.map((row, idx) => (
                <tr key={idx}>
                  {keys.map((k) => <td key={k} className="p-3 font-mono tabular-nums">{String(row[k] ?? '')}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 6. ACTIVITY LOGS
  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
        <h2 className="font-serif text-2xl font-semibold text-[#111111]">System Activity & Audit Logs</h2>
        <p className="text-xs text-[#52525B]">Immutable chronological audit trail of admin logins, content updates, publishes, and rollbacks.</p>
      </div>

      <div className="overflow-x-auto rounded-md border border-[#E8E8E8] bg-white">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E8E8E8] bg-[#FAFAFA] text-[11px] uppercase text-[#52525B]">
              <th className="p-3">Timestamp</th>
              <th className="p-3">Actor</th>
              <th className="p-3">Module</th>
              <th className="p-3">Action</th>
              <th className="p-3">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0F0F0]">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="p-3 font-mono text-[11px] text-[#52525B]">{l.created_at}</td>
                <td className="p-3 font-medium">{l.actor_email} <span className="text-[#52525B]">({l.actor_role})</span></td>
                <td className="p-3 font-mono uppercase text-[11px]">{l.module}</td>
                <td className="p-3"><span className="rounded bg-[#F5F2EC] px-2 py-0.5 font-mono text-[10px] font-bold uppercase">{l.action}</span></td>
                <td className="p-3 text-[#111111]">{l.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
