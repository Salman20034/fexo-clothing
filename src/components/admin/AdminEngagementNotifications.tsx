import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Edit3,
  Eye,
  Mail,
  Monitor,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiFetch, formatINR } from '../../lib/api';
import { useStore } from '../../context/StoreContext';
import { AdminSelectionBar, useMultiSelect } from './AdminSelectionBar';

type EngagementTab = 'campaigns' | 'templates' | 'rules' | 'segments' | 'reports';

interface OverviewResponse {
  killSwitchEnabled: boolean;
  kpis: {
    totalEligibleSubscribers: number;
    pushSubscribers: number;
    emailSubscribers: number;
    notificationsSent: number;
    deliveredCount: number;
    bouncedCount: number;
    failedCount: number;
    suppressedCount: number;
    clickedCount: number;
    deliveryRate: number;
    clickThroughRate: number;
    bagRecoveryRate: number;
    recoveredBags: number;
    totalAbandonedEvents: number;
    attributedRevenue: number;
    conversions: number;
    unsubscribes: number;
  };
}

interface CampaignItem {
  id: number;
  name: string;
  template_id: number | null;
  campaign_type: string;
  title: string;
  message: string;
  subject: string;
  image_url: string;
  cta_label: string;
  cta_href: string;
  channels_json: string;
  audience_config_json: string;
  status: string;
  scheduled_at: string;
  sent_at: string;
  created_by: string;
  stats: {
    recipients: number;
    sent: number;
    delivered: number;
    clicks: number;
    revenue: number;
  };
}

interface TemplateItem {
  id: number;
  template_key: string;
  name: string;
  category: string;
  subject: string;
  title: string;
  message: string;
  body_html: string;
  image_url: string;
  cta_label: string;
  cta_href: string;
  channels_json: string;
  active: number;
}

interface AutomationRuleItem {
  id: number;
  rule_key: string;
  name: string;
  description: string;
  enabled: number;
  frequency_hours: number;
  delay_hours: number;
  quiet_hours_start: number;
  quiet_hours_end: number;
  max_weekly_per_user: number;
  config_json: string;
  last_run_at: string;
}

interface SegmentItem {
  id: number;
  segment_key: string;
  name: string;
  description: string;
  rules_json: string;
  is_system: number;
  estimatedCount: number;
}

interface CustomerConsentRow {
  id: number;
  full_name: string;
  email: string;
  marketing_consent: number | null;
  unsubscribed_all: number | null;
  email_enabled: number | null;
  push_enabled: number | null;
  in_app_enabled: number | null;
  frequency: string | null;
}

interface ReportsResponse {
  deliveryLogs: Array<{
    id: number;
    delivery_uid: string;
    user_id: number | null;
    full_name: string | null;
    customer_email: string | null;
    channel: string;
    category: string;
    title: string;
    status: string;
    provider_message_id: string;
    error_message: string;
    clicked_at: string;
    created_at: string;
  }>;
  channelBreakdown: Array<{
    channel: string;
    total: number;
    sent: number;
    delivered: number;
    bounced: number;
    failed: number;
    suppressed: number;
    clicks: number;
  }>;
  abandonedCarts: Array<{
    id: number;
    user_id: number;
    full_name: string;
    email: string;
    status: string;
    bag_total: number;
    reminder_24h_sent_at: string;
    reminder_72h_sent_at: string;
    recovered_order_id: number | null;
    last_activity_at: string;
  }>;
}

interface AudiencePreviewPayload {
  count: number;
  sample: Array<{ id: number; full_name: string; email: string }>;
}

const CHANNELS = [
  { id: 'email', label: 'Email' },
  { id: 'web_push', label: 'Web Push' },
  { id: 'in_app', label: 'In-App' },
  { id: 'sms', label: 'SMS' },
  { id: 'whatsapp', label: 'WhatsApp' },
];

const CAMPAIGN_TYPES = [
  { id: 'promotional', label: 'Promotional Offer' },
  { id: 'new_arrivals', label: 'New Arrivals Drop' },
  { id: 'sale', label: 'Seasonal Sale' },
  { id: 'weekly_digest', label: 'Weekly Digest' },
  { id: 'restock', label: 'Back In Stock' },
  { id: 'reengagement', label: 'Win-Back / Re-engagement' },
];

const TEMPLATE_CATEGORIES = [
  'New Arrivals',
  'Offers',
  'Shopping Bag',
  'Wishlist',
  'Recommendations',
  'Order Updates',
  'General',
];

function safeParseArray(jsonStr: string | undefined, fallback: string[] = []): string[] {
  if (!jsonStr) return fallback;
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed.map(String) : fallback;
  } catch {
    return fallback;
  }
}

function safeParseAudience(jsonStr: string | undefined): {
  segmentKeys: string[];
  categorySlugs: string[];
  brandSlugs: string[];
  excludeUserIds: number[];
} {
  try {
    const parsed = JSON.parse(jsonStr || '{}') as Record<string, unknown>;
    return {
      segmentKeys: Array.isArray(parsed.segmentKeys) ? parsed.segmentKeys.map(String) : ['all_opted_in'],
      categorySlugs: Array.isArray(parsed.categorySlugs) ? parsed.categorySlugs.map(String) : [],
      brandSlugs: Array.isArray(parsed.brandSlugs) ? parsed.brandSlugs.map(String) : [],
      excludeUserIds: Array.isArray(parsed.excludeUserIds) ? parsed.excludeUserIds.map(Number).filter(Boolean) : [],
    };
  } catch {
    return { segmentKeys: ['all_opted_in'], categorySlugs: [], brandSlugs: [], excludeUserIds: [] };
  }
}

export const AdminEngagementNotifications: React.FC = () => {
  const { categories, brands, showToast } = useStore();
  const [activeTab, setActiveTab] = useState<EngagementTab>('campaigns');
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const campaignSel = useMultiSelect(campaigns.map((c) => c.id));
  const templateSel = useMultiSelect(templates.map((t) => t.id));
  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [segments, setSegments] = useState<SegmentItem[]>([]);
  const [customers, setCustomers] = useState<CustomerConsentRow[]>([]);
  const [reports, setReports] = useState<ReportsResponse | null>(null);

  const [togglingKillSwitch, setTogglingKillSwitch] = useState(false);

  // Campaign Builder State
  const [editingCampaignId, setEditingCampaignId] = useState<number | null>(null);
  const [cName, setCName] = useState('');
  const [cType, setCType] = useState('promotional');
  const [cTemplateId, setCTemplateId] = useState<string>('');
  const [cTitle, setCTitle] = useState('');
  const [cSubject, setCSubject] = useState('');
  const [cMessage, setCMessage] = useState('');
  const [cImageUrl, setCImageUrl] = useState('');
  const [cCtaLabel, setCCtaLabel] = useState('Explore Collection');
  const [cCtaHref, setCCtaHref] = useState('/shop');
  const [cChannels, setCChannels] = useState<string[]>(['email', 'in_app', 'web_push']);
  const [cStatus, setCStatus] = useState<'draft' | 'scheduled'>('draft');
  const [cScheduledAt, setCScheduledAt] = useState('');
  const [cSegKeys, setCSegKeys] = useState<string[]>(['all_opted_in']);
  const [cCatSlugs, setCCatSlugs] = useState<string[]>([]);
  const [cBrandSlugs, setCBrandSlugs] = useState<string[]>([]);
  const [cExcludeRaw, setCExcludeRaw] = useState('');
  const [campaignAudiencePreview, setCampaignAudiencePreview] = useState<AudiencePreviewPayload | null>(null);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [sendingCampaignId, setSendingCampaignId] = useState<number | null>(null);

  // Template Builder & Preview State
  const [editingTemplateId, setEditingTemplateId] = useState<number | null>(null);
  const [tName, setTName] = useState('');
  const [tCategory, setTCategory] = useState('New Arrivals');
  const [tSubject, setTSubject] = useState('');
  const [tTitle, setTTitle] = useState('');
  const [tMessage, setTMessage] = useState('');
  const [tBodyHtml, setTBodyHtml] = useState('');
  const [tImageUrl, setTImageUrl] = useState('');
  const [tCtaLabel, setTCtaLabel] = useState('Shop Now');
  const [tCtaHref, setTCtaHref] = useState('/shop');
  const [tChannels, setTChannels] = useState<string[]>(['email', 'in_app', 'web_push']);
  const [tActive, setTActive] = useState(true);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewHtml, setPreviewHtml] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Rules & Manual Scheduler State
  const [savingRuleId, setSavingRuleId] = useState<number | null>(null);
  const [runningScheduler, setRunningScheduler] = useState(false);
  const [simElapsedHours, setSimElapsedHours] = useState('');
  const [ignoreQuietHours, setIgnoreQuietHours] = useState(true);
  const [schedulerResult, setSchedulerResult] = useState<Record<string, unknown> | null>(null);

  // Segmentation Builder State
  const [segFilterKeys, setSegFilterKeys] = useState<string[]>(['all_opted_in']);
  const [segCatSlugs, setSegCatSlugs] = useState<string[]>([]);
  const [segBrandSlugs, setSegBrandSlugs] = useState<string[]>([]);
  const [segExcludeRaw, setSegExcludeRaw] = useState('');
  const [segPreview, setSegPreview] = useState<AudiencePreviewPayload | null>(null);
  const [loadingSegPreview, setLoadingSegPreview] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, cmp, tpl, rls, sgm, rep] = await Promise.all([
        apiFetch<OverviewResponse>('/api/admin/engagement/overview', { useAdminToken: true }),
        apiFetch<{ campaigns: CampaignItem[] }>('/api/admin/engagement/campaigns', { useAdminToken: true }),
        apiFetch<{ templates: TemplateItem[] }>('/api/admin/engagement/templates', { useAdminToken: true }),
        apiFetch<{ rules: AutomationRuleItem[] }>('/api/admin/engagement/rules', { useAdminToken: true }),
        apiFetch<{ segments: SegmentItem[]; customers: CustomerConsentRow[] }>('/api/admin/engagement/segments', {
          useAdminToken: true,
        }),
        apiFetch<ReportsResponse>('/api/admin/engagement/reports', { useAdminToken: true }),
      ]);
      setOverview(ov);
      setCampaigns(cmp.campaigns || []);
      setTemplates(tpl.templates || []);
      setRules(rls.rules || []);
      setSegments(sgm.segments || []);
      setCustomers(sgm.customers || []);
      setReports(rep);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load engagement data', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Select first template into editor automatically once templates load
  useEffect(() => {
    if (templates.length > 0 && editingTemplateId === null && !tName) {
      loadTemplateIntoEditor(templates[0]);
    }
  }, [templates]);

  const parseExcludeIds = (raw: string): number[] =>
    raw
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);

  const refreshCampaignAudiencePreview = useCallback(
    async (
      segKeys = cSegKeys,
      catSlugs = cCatSlugs,
      brandSlugs = cBrandSlugs,
      excl = cExcludeRaw
    ) => {
      try {
        const res = await apiFetch<AudiencePreviewPayload>('/api/admin/engagement/audience-preview', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify({
            segmentKeys: segKeys,
            categorySlugs: catSlugs,
            brandSlugs,
            excludeUserIds: parseExcludeIds(excl),
          }),
        });
        setCampaignAudiencePreview(res);
      } catch {
        // ignore transient preview error
      }
    },
    [cSegKeys, cCatSlugs, cBrandSlugs, cExcludeRaw]
  );

  useEffect(() => {
    if (activeTab === 'campaigns') {
      refreshCampaignAudiencePreview();
    }
  }, [activeTab, cSegKeys, cCatSlugs, cBrandSlugs, cExcludeRaw, refreshCampaignAudiencePreview]);

  const handleToggleKillSwitch = async () => {
    if (!overview) return;
    setTogglingKillSwitch(true);
    try {
      const next = !overview.killSwitchEnabled;
      const res = await apiFetch<{ killSwitchEnabled: boolean }>('/api/admin/engagement/kill-switch', {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({ enabled: next }),
      });
      setOverview((prev) => (prev ? { ...prev, killSwitchEnabled: res.killSwitchEnabled } : prev));
      showToast(
        res.killSwitchEnabled
          ? 'Marketing Kill Switch enabled — promotional automations halted.'
          : 'Marketing Kill Switch disabled — automated customer engagement resumed.',
        res.killSwitchEnabled ? 'info' : 'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to toggle kill switch', 'error');
    } finally {
      setTogglingKillSwitch(false);
    }
  };

  // Campaign Helpers
  const resetCampaignForm = () => {
    setEditingCampaignId(null);
    setCName('');
    setCType('promotional');
    setCTemplateId('');
    setCTitle('');
    setCSubject('');
    setCMessage('');
    setCImageUrl('');
    setCCtaLabel('Explore Collection');
    setCCtaHref('/shop');
    setCChannels(['email', 'in_app', 'web_push']);
    setCStatus('draft');
    setCScheduledAt('');
    setCSegKeys(['all_opted_in']);
    setCCatSlugs([]);
    setCBrandSlugs([]);
    setCExcludeRaw('');
  };

  const applyTemplateToCampaign = (tplIdStr: string) => {
    setCTemplateId(tplIdStr);
    const tpl = templates.find((t) => String(t.id) === tplIdStr);
    if (!tpl) return;
    setCTitle(tpl.title);
    setCSubject(tpl.subject);
    setCMessage(tpl.message);
    setCImageUrl(tpl.image_url);
    setCCtaLabel(tpl.cta_label || 'Shop Now');
    setCCtaHref(tpl.cta_href || '/shop');
    setCChannels(safeParseArray(tpl.channels_json, ['email', 'in_app', 'web_push']));
  };

  const editCampaign = (cmp: CampaignItem) => {
    setEditingCampaignId(cmp.id);
    setCName(cmp.name);
    setCType(cmp.campaign_type);
    setCTemplateId(cmp.template_id ? String(cmp.template_id) : '');
    setCTitle(cmp.title);
    setCSubject(cmp.subject);
    setCMessage(cmp.message);
    setCImageUrl(cmp.image_url);
    setCCtaLabel(cmp.cta_label);
    setCCtaHref(cmp.cta_href);
    setCChannels(safeParseArray(cmp.channels_json, ['email', 'in_app']));
    setCStatus(cmp.status === 'scheduled' ? 'scheduled' : 'draft');
    setCScheduledAt(cmp.scheduled_at ? cmp.scheduled_at.slice(0, 16) : '');
    const aud = safeParseAudience(cmp.audience_config_json);
    setCSegKeys(aud.segmentKeys);
    setCCatSlugs(aud.categorySlugs);
    setCBrandSlugs(aud.brandSlugs);
    setCExcludeRaw(aud.excludeUserIds.join(', '));
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cTitle.trim() || !cMessage.trim()) {
      showToast('Campaign name, title, and message are required.', 'error');
      return;
    }
    setSavingCampaign(true);
    try {
      const payload = {
        name: cName.trim(),
        template_id: cTemplateId ? Number(cTemplateId) : null,
        campaign_type: cType,
        title: cTitle.trim(),
        subject: cSubject.trim() || cTitle.trim(),
        message: cMessage.trim(),
        image_url: cImageUrl.trim(),
        cta_label: cCtaLabel.trim() || 'Shop Now',
        cta_href: cCtaHref.trim() || '/shop',
        channels: cChannels,
        status: cStatus,
        scheduled_at: cScheduledAt ? new Date(cScheduledAt).toISOString() : '',
        audience_config: {
          segmentKeys: cSegKeys,
          categorySlugs: cCatSlugs,
          brandSlugs: cBrandSlugs,
          excludeUserIds: parseExcludeIds(cExcludeRaw),
        },
      };

      if (editingCampaignId) {
        await apiFetch(`/api/admin/engagement/campaigns/${editingCampaignId}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        showToast('Campaign updated.');
      } else {
        await apiFetch('/api/admin/engagement/campaigns', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        showToast('Campaign saved.');
      }
      resetCampaignForm();
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save campaign', 'error');
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleSendCampaign = async (id: number) => {
    setSendingCampaignId(id);
    try {
      const res = await apiFetch<{ result: { recipientsCount: number; sentCount: number; suppressedCount: number } }>(
        `/api/admin/engagement/campaigns/${id}/send`,
        { method: 'POST', useAdminToken: true }
      );
      showToast(
        `Campaign dispatched to ${res.result.recipientsCount} customer(s) (${res.result.sentCount} deliveries, ${res.result.suppressedCount} suppressed).`
      );
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Campaign dispatch failed', 'error');
    } finally {
      setSendingCampaignId(null);
    }
  };

  const handleCampaignStatus = async (id: number, status: 'paused' | 'scheduled' | 'cancelled' | 'draft') => {
    try {
      await apiFetch(`/api/admin/engagement/campaigns/${id}/status`, {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({ status }),
      });
      showToast(`Campaign marked as ${status}.`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  };

  // Template Helpers
  const loadTemplateIntoEditor = async (tpl: TemplateItem) => {
    setEditingTemplateId(tpl.id);
    setTName(tpl.name);
    setTCategory(tpl.category);
    setTSubject(tpl.subject);
    setTTitle(tpl.title);
    setTMessage(tpl.message);
    setTBodyHtml(tpl.body_html || '');
    setTImageUrl(tpl.image_url || '');
    setTCtaLabel(tpl.cta_label || 'Shop Now');
    setTCtaHref(tpl.cta_href || '/shop');
    setTChannels(safeParseArray(tpl.channels_json, ['email', 'in_app', 'web_push']));
    setTActive(tpl.active === 1);
    await renderTemplatePreview({
      title: tpl.title,
      message: tpl.message,
      body_html: tpl.body_html,
      image_url: tpl.image_url,
      cta_label: tpl.cta_label,
    });
  };

  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setTName('');
    setTCategory('New Arrivals');
    setTSubject('');
    setTTitle('');
    setTMessage('');
    setTBodyHtml('');
    setTImageUrl('');
    setTCtaLabel('Shop Now');
    setTCtaHref('/shop');
    setTChannels(['email', 'in_app', 'web_push']);
    setTActive(true);
  };

  const renderTemplatePreview = async (overrides?: {
    title?: string;
    message?: string;
    body_html?: string;
    image_url?: string;
    cta_label?: string;
  }) => {
    setLoadingPreview(true);
    try {
      const res = await apiFetch<{ html: string }>('/api/admin/engagement/templates/preview', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          title: overrides?.title ?? tTitle,
          message: overrides?.message ?? tMessage,
          body_html: overrides?.body_html ?? tBodyHtml,
          image_url: overrides?.image_url ?? tImageUrl,
          cta_label: overrides?.cta_label ?? tCtaLabel,
        }),
      });
      setPreviewHtml(res.html);
    } catch {
      // ignore preview errors
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim() || !tTitle.trim()) {
      showToast('Template name and headline title are required.', 'error');
      return;
    }
    setSavingTemplate(true);
    try {
      const payload = {
        name: tName.trim(),
        category: tCategory,
        subject: tSubject.trim() || tTitle.trim(),
        title: tTitle.trim(),
        message: tMessage.trim(),
        body_html: tBodyHtml,
        image_url: tImageUrl.trim(),
        cta_label: tCtaLabel.trim() || 'Shop Now',
        cta_href: tCtaHref.trim() || '/shop',
        channels: tChannels,
        active: tActive,
      };
      if (editingTemplateId) {
        await apiFetch(`/api/admin/engagement/templates/${editingTemplateId}`, {
          method: 'PUT',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        showToast('Template updated.');
      } else {
        await apiFetch('/api/admin/engagement/templates', {
          method: 'POST',
          useAdminToken: true,
          body: JSON.stringify(payload),
        });
        showToast('Template created.');
      }
      await renderTemplatePreview();
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save template', 'error');
    } finally {
      setSavingTemplate(false);
    }
  };

  // Automation Rule Helpers
  const updateRuleField = <K extends keyof AutomationRuleItem>(
    id: number,
    field: K,
    value: AutomationRuleItem[K]
  ) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const handleSaveRule = async (rule: AutomationRuleItem) => {
    setSavingRuleId(rule.id);
    try {
      await apiFetch(`/api/admin/engagement/rules/${rule.id}`, {
        method: 'PUT',
        useAdminToken: true,
        body: JSON.stringify({
          enabled: rule.enabled === 1,
          frequency_hours: rule.frequency_hours,
          delay_hours: rule.delay_hours,
          quiet_hours_start: rule.quiet_hours_start,
          quiet_hours_end: rule.quiet_hours_end,
          max_weekly_per_user: rule.max_weekly_per_user,
          config_json: rule.config_json,
        }),
      });
      showToast(`Rule "${rule.name}" saved.`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update rule', 'error');
    } finally {
      setSavingRuleId(null);
    }
  };

  const handleRunScheduler = async () => {
    setRunningScheduler(true);
    try {
      const payload: { simulateElapsedHours?: number; ignoreQuietHours: boolean } = {
        ignoreQuietHours,
      };
      if (simElapsedHours.trim() && Number.isFinite(Number(simElapsedHours))) {
        payload.simulateElapsedHours = Number(simElapsedHours);
      }
      const res = await apiFetch<{ ok: boolean; result: Record<string, unknown> }>('/api/admin/engagement/run-scheduler', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify(payload),
      });
      setSchedulerResult(res.result);
      showToast('Automation scheduler cycle executed.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Scheduler run failed', 'error');
    } finally {
      setRunningScheduler(false);
    }
  };

  // Segment Builder Preview
  const handleRunSegmentPreview = async () => {
    setLoadingSegPreview(true);
    try {
      const res = await apiFetch<AudiencePreviewPayload>('/api/admin/engagement/audience-preview', {
        method: 'POST',
        useAdminToken: true,
        body: JSON.stringify({
          segmentKeys: segFilterKeys,
          categorySlugs: segCatSlugs,
          brandSlugs: segBrandSlugs,
          excludeUserIds: parseExcludeIds(segExcludeRaw),
        }),
      });
      setSegPreview(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Audience estimate failed', 'error');
    } finally {
      setLoadingSegPreview(false);
    }
  };

  const toggleItemInList = (list: string[], item: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <div className="h-16 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />
        <div className="grid grid-cols-3 gap-3 lg:grid-cols-9">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-md border border-[#E8E8E8] bg-white" />
      </div>
    );
  }

  const kpis = overview?.kpis;
  const kpiCards = kpis
    ? [
        { label: 'Eligible Subscribers', value: kpis.totalEligibleSubscribers.toLocaleString('en-IN') },
        { label: 'Push Subscribers', value: kpis.pushSubscribers.toLocaleString('en-IN') },
        { label: 'Email Subscribers', value: kpis.emailSubscribers.toLocaleString('en-IN') },
        { label: 'Notifications Sent', value: kpis.notificationsSent.toLocaleString('en-IN') },
        { label: 'Delivery Rate', value: `${kpis.deliveryRate}%` },
        { label: 'Click-Through Rate', value: `${kpis.clickThroughRate}%` },
        { label: 'Bag Recovery Rate', value: `${kpis.bagRecoveryRate}%` },
        { label: 'Attributed Revenue', value: formatINR(kpis.attributedRevenue) },
        { label: 'Unsubscribes', value: kpis.unsubscribes.toLocaleString('en-IN') },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header + Global Kill Switch */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E8E8] pb-5">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-[#111111]">
            Customer Engagement &amp; Notifications
          </h2>
          <p className="mt-1 text-xs text-[#52525B]">
            Consent-aware omnichannel automation across Web Push, Email, In-App, and optional SMS/WhatsApp. Transactional order updates remain always-on.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleKillSwitch}
            disabled={togglingKillSwitch}
            className={`inline-flex h-9 items-center gap-2 rounded border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              overview?.killSwitchEnabled
                ? 'border-red-700 bg-red-700 text-white hover:bg-red-800'
                : 'border-[#111111] bg-[#111111] text-white hover:bg-[#27272A]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {togglingKillSwitch
              ? 'Updating...'
              : overview?.killSwitchEnabled
                ? 'Kill Switch Active (Resume Marketing)'
                : 'Marketing Active (Activate Kill Switch)'}
          </button>

          <button
            type="button"
            onClick={loadAll}
            className="inline-flex h-9 items-center gap-1.5 rounded border border-[#E8E8E8] bg-white px-3 text-xs font-semibold text-[#111111] hover:bg-[#F5F2EC] whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {overview?.killSwitchEnabled && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 shrink-0 text-red-700" />
            <span>
              <strong>Global Marketing Kill Switch is active:</strong> All promotional campaigns, weekly digests, and abandoned bag reminders are paused. Transactional order confirmations continue unaffected.
            </span>
          </div>
          <button
            type="button"
            onClick={handleToggleKillSwitch}
            className="shrink-0 rounded border border-red-400 bg-white px-3 py-1 font-semibold text-red-800 hover:bg-red-100"
          >
            Resume Now
          </button>
        </div>
      )}

      {/* 9 Engagement KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
        {kpiCards.map((card) => (
          <div key={card.label} className="rounded-md border border-[#E8E8E8] bg-white p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#52525B]">{card.label}</p>
            <p className="mt-2 font-mono text-lg font-bold tabular-nums text-[#111111]">{card.value}</p>
          </div>
        ))}
      </div>

      {/* 5 Sub-Tab Navigation */}
      <div className="flex flex-wrap gap-1 border-b border-[#E8E8E8] bg-white px-2 pt-2 rounded-t-md">
        {(
          [
            { id: 'campaigns', label: 'Campaign Management', icon: Send },
            { id: 'templates', label: 'Notification Templates', icon: Mail },
            { id: 'rules', label: 'Automation Rules', icon: Zap },
            { id: 'segments', label: 'Customer Segmentation', icon: Users },
            { id: 'reports', label: 'Reports & Delivery Logs', icon: BellRing },
          ] as Array<{ id: EngagementTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#111111] text-[#111111]'
                  : 'border-transparent text-[#52525B] hover:text-[#111111]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: CAMPAIGN MANAGEMENT                                            */}
      {/* ===================================================================== */}
      {activeTab === 'campaigns' && (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* Left: Campaign Composer */}
          <form
            onSubmit={handleSaveCampaign}
            className="xl:col-span-5 rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-3">
              <h3 className="text-sm font-bold text-[#111111]">
                {editingCampaignId ? `Edit Campaign #${editingCampaignId}` : 'Create Marketing Campaign'}
              </h3>
              {editingCampaignId && (
                <button
                  type="button"
                  onClick={resetCampaignForm}
                  className="text-xs font-semibold text-[#52525B] underline hover:text-[#111111]"
                >
                  + New Campaign
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Campaign Name *</label>
                <input
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Autumn Tailoring VIP Drop"
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Campaign Type</label>
                <select
                  value={cType}
                  onChange={(e) => setCType(e.target.value)}
                  className="h-9 w-full rounded border border-[#E8E8E8] bg-white px-2.5"
                >
                  {CAMPAIGN_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#52525B]">Pre-fill from Template (Optional)</label>
              <select
                value={cTemplateId}
                onChange={(e) => applyTemplateToCampaign(e.target.value)}
                className="h-9 w-full rounded border border-[#E8E8E8] bg-white px-2.5"
              >
                <option value="">-- Custom Message --</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Notification Headline *</label>
                <input
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="Refined Wool Tailoring Is Here"
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Email Subject Line</label>
                <input
                  value={cSubject}
                  onChange={(e) => setCSubject(e.target.value)}
                  placeholder="FEXO Men: New Tailored Releases"
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#52525B]">Message Copy *</label>
              <textarea
                rows={3}
                value={cMessage}
                onChange={(e) => setCMessage(e.target.value)}
                placeholder="Write concise editorial copy highlighting this men's release..."
                className="w-full rounded border border-[#E8E8E8] p-3"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">CTA Label</label>
                <input
                  value={cCtaLabel}
                  onChange={(e) => setCCtaLabel(e.target.value)}
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">CTA Destination</label>
                <input
                  value={cCtaHref}
                  onChange={(e) => setCCtaHref(e.target.value)}
                  placeholder="/shop?sort=newest"
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Hero Image URL</label>
                <input
                  value={cImageUrl}
                  onChange={(e) => setCImageUrl(e.target.value)}
                  placeholder="/assets/..."
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block font-semibold text-[#52525B]">Delivery Channels</label>
              <div className="flex flex-wrap gap-2">
                {CHANNELS.map((ch) => {
                  const checked = cChannels.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleItemInList(cChannels, ch.id, setCChannels)}
                      className={`rounded border px-2.5 py-1 font-semibold transition-colors ${
                        checked
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-[#E8E8E8] bg-white text-[#52525B] hover:border-[#111111]'
                      }`}
                    >
                      {ch.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded border border-[#E8E8E8] bg-[#FAFAFA] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-[10px] text-[#52525B]">
                  Audience Targeting
                </span>
                <span className="font-mono text-xs font-bold text-[#111111]">
                  {campaignAudiencePreview ? `${campaignAudiencePreview.count} eligible customer(s)` : 'Calculating...'}
                </span>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-semibold text-[#52525B]">Segments</p>
                <div className="flex flex-wrap gap-1.5">
                  {segments.map((seg) => {
                    const active = cSegKeys.includes(seg.segment_key);
                    return (
                      <button
                        key={seg.segment_key}
                        type="button"
                        onClick={() => toggleItemInList(cSegKeys, seg.segment_key, setCSegKeys)}
                        className={`rounded border px-2 py-1 text-[11px] ${
                          active
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#E8E8E8] bg-white text-[#52525B]'
                        }`}
                      >
                        {seg.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {categories.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-[#52525B]">Filter by Category Interest</p>
                  <div className="flex flex-wrap gap-1.5">
                    {categories.slice(0, 10).map((cat) => {
                      const active = cCatSlugs.includes(cat.slug);
                      return (
                        <button
                          key={cat.slug}
                          type="button"
                          onClick={() => toggleItemInList(cCatSlugs, cat.slug, setCCatSlugs)}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            active
                              ? 'border-[#8A7356] bg-[#8A7356] text-white'
                              : 'border-[#E8E8E8] bg-white text-[#52525B]'
                          }`}
                        >
                          {cat.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {brands.length > 0 && (
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-[#52525B]">Filter by Brand Interest</p>
                  <div className="flex flex-wrap gap-1.5">
                    {brands.slice(0, 10).map((br) => {
                      const active = cBrandSlugs.includes(br.slug);
                      return (
                        <button
                          key={br.slug}
                          type="button"
                          onClick={() => toggleItemInList(cBrandSlugs, br.slug, setCBrandSlugs)}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            active
                              ? 'border-[#111111] bg-[#111111] text-white'
                              : 'border-[#E8E8E8] bg-white text-[#52525B]'
                          }`}
                        >
                          {br.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#52525B]">
                  Exclude User IDs (comma-separated)
                </label>
                <input
                  value={cExcludeRaw}
                  onChange={(e) => setCExcludeRaw(e.target.value)}
                  placeholder="e.g. 12, 18"
                  className="h-8 w-full rounded border border-[#E8E8E8] bg-white px-2.5"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Save Mode</label>
                <select
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value === 'scheduled' ? 'scheduled' : 'draft')}
                  className="h-9 w-full rounded border border-[#E8E8E8] bg-white px-2.5"
                >
                  <option value="draft">Save as Draft</option>
                  <option value="scheduled">Schedule for Later</option>
                </select>
              </div>
              {cStatus === 'scheduled' && (
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">Scheduled Date &amp; Time</label>
                  <input
                    type="datetime-local"
                    value={cScheduledAt}
                    onChange={(e) => setCScheduledAt(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-2.5"
                    required
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={savingCampaign}
              className="h-10 w-full rounded bg-[#111111] font-semibold uppercase tracking-wider text-white hover:bg-[#27272A] disabled:opacity-60"
            >
              {savingCampaign ? 'Saving...' : editingCampaignId ? 'Update Campaign' : 'Create Campaign'}
            </button>
          </form>

          {/* Right: Campaign History & Performance */}
          <div className="xl:col-span-7 rounded-md border border-[#E8E8E8] bg-white p-5">
              <div className="mb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#111111]">Campaign Directory &amp; Attribution</h3>
                    <p className="text-xs text-[#52525B]">
                      Edit, delete, send drafts immediately, pause scheduled drops, or bulk-manage campaigns.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[#52525B]">{campaigns.length} campaigns</span>
                </div>
                {campaigns.length > 0 && (
                  <AdminSelectionBar
                    totalCount={campaigns.length}
                    selectedCount={campaignSel.selectedIds.length}
                    allSelected={campaignSel.allSelected}
                    onToggleAll={campaignSel.toggleAll}
                    onClear={campaignSel.clear}
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/admin/engagement/campaigns/bulk', {
                          method: 'POST',
                          useAdminToken: true,
                          body: JSON.stringify({ ids: campaignSel.selectedIds, action: 'pause' }),
                        });
                        campaignSel.clear();
                        await loadAll();
                        showToast('Paused selected campaigns');
                      }}
                      className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-700"
                    >
                      Pause
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/admin/engagement/campaigns/bulk', {
                          method: 'POST',
                          useAdminToken: true,
                          body: JSON.stringify({ ids: campaignSel.selectedIds, action: 'resume' }),
                        });
                        campaignSel.clear();
                        await loadAll();
                        showToast('Resumed selected campaigns');
                      }}
                      className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                    >
                      Resume
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/admin/engagement/campaigns/bulk', {
                          method: 'POST',
                          useAdminToken: true,
                          body: JSON.stringify({ ids: campaignSel.selectedIds, action: 'cancel' }),
                        });
                        campaignSel.clear();
                        await loadAll();
                        showToast('Cancelled selected campaigns', 'info');
                      }}
                      className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Delete ${campaignSel.selectedIds.length} selected campaign(s)?`)) return;
                        await apiFetch('/api/admin/engagement/campaigns/bulk', {
                          method: 'POST',
                          useAdminToken: true,
                          body: JSON.stringify({ ids: campaignSel.selectedIds, action: 'delete' }),
                        });
                        campaignSel.clear();
                        await loadAll();
                        showToast('Deleted selected campaigns', 'info');
                      }}
                      className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                    >
                      Delete Selected
                    </button>
                  </AdminSelectionBar>
                )}
              </div>

            {campaigns.length === 0 ? (
              <div className="rounded border border-dashed border-[#E8E8E8] py-12 text-center text-xs text-[#52525B]">
                No campaigns created yet. Compose your first campaign on the left.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E8E8E8] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                      <th className="w-8 py-2.5 pr-2">
                        <input type="checkbox" checked={campaignSel.allSelected} onChange={campaignSel.toggleAll} />
                      </th>
                      <th className="py-2.5 pr-3">Campaign</th>
                      <th className="py-2.5 px-2">Channels</th>
                      <th className="py-2.5 px-2">Status</th>
                      <th className="py-2.5 px-2 text-right">Sent</th>
                      <th className="py-2.5 px-2 text-right">Clicks</th>
                      <th className="py-2.5 px-2 text-right">Revenue</th>
                      <th className="py-2.5 pl-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F0]">
                    {campaigns.map((c) => {
                      const chs = safeParseArray(c.channels_json);
                      return (
                        <tr key={c.id} className="align-top">
                          <td className="py-3 pr-2">
                            <input type="checkbox" checked={campaignSel.selectedIds.includes(c.id)} onChange={() => campaignSel.toggleOne(c.id)} />
                          </td>
                          <td className="py-3 pr-3">
                            <p className="font-semibold text-[#111111]">{c.name}</p>
                            <p className="text-[11px] text-[#52525B] line-clamp-1">{c.title}</p>
                            {c.scheduled_at && (
                              <p className="mt-0.5 font-mono text-[10px] text-[#8A7356]">
                                Scheduled: {c.scheduled_at.replace('T', ' ').slice(0, 16)}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-2 font-mono text-[11px] text-[#52525B]">
                            {chs.join(', ')}
                          </td>
                          <td className="py-3 px-2">
                            <span
                              className={`font-semibold uppercase text-[10px] tracking-wider ${
                                c.status === 'sent'
                                  ? 'text-emerald-700'
                                  : c.status === 'scheduled'
                                    ? 'text-[#8A7356]'
                                    : c.status === 'paused'
                                      ? 'text-amber-700'
                                      : c.status === 'cancelled'
                                        ? 'text-red-700'
                                        : 'text-[#52525B]'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums">
                            {c.stats?.sent || 0}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums">
                            {c.stats?.clicks || 0}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums font-semibold">
                            {formatINR(c.stats?.revenue || 0)}
                          </td>
                          <td className="py-3 pl-2">
                            <div className="flex justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => editCampaign(c)}
                                className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold hover:bg-[#F5F2EC]"
                                title="Edit Campaign"
                              >
                                <Edit3 className="h-3 w-3" /> Edit
                              </button>
                              {c.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  disabled={sendingCampaignId === c.id}
                                  onClick={() => handleSendCampaign(c.id)}
                                  className="inline-flex items-center gap-1 rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#27272A] disabled:opacity-60"
                                >
                                  <Send className="h-3 w-3" />
                                  {sendingCampaignId === c.id ? 'Sending...' : 'Send Now'}
                                </button>
                              )}
                              {c.status === 'scheduled' && (
                                <button
                                  type="button"
                                  onClick={() => handleCampaignStatus(c.id, 'paused')}
                                  className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
                                >
                                  <PauseCircle className="h-3 w-3" /> Pause
                                </button>
                              )}
                              {c.status === 'paused' && (
                                <button
                                  type="button"
                                  onClick={() => handleCampaignStatus(c.id, 'scheduled')}
                                  className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                                >
                                  <Play className="h-3 w-3" /> Resume
                                </button>
                              )}
                              {(c.status === 'draft' || c.status === 'scheduled' || c.status === 'paused') && (
                                <button
                                  type="button"
                                  onClick={() => handleCampaignStatus(c.id, 'cancelled')}
                                  className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                                >
                                  <XCircle className="h-3 w-3" /> Cancel
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm(`Delete campaign "${c.name}"?`)) return;
                                  await apiFetch(`/api/admin/engagement/campaigns/${c.id}`, {
                                    method: 'DELETE',
                                    useAdminToken: true,
                                  });
                                  await loadAll();
                                  showToast('Campaign deleted', 'info');
                                }}
                                title="Delete campaign"
                                className="inline-flex items-center rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: NOTIFICATION TEMPLATES & DESKTOP/MOBILE HTML PREVIEW           */}
      {/* ===================================================================== */}
      {activeTab === 'templates' && (
        <div className="grid gap-6 xl:grid-cols-12">
          {/* Left: Template Selector & Editor */}
          <div className="xl:col-span-6 space-y-4">
            <div className="rounded-md border border-[#E8E8E8] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#111111]">Saved Templates ({templates.length})</h3>
                <button
                  type="button"
                  onClick={resetTemplateForm}
                  className="inline-flex items-center gap-1 rounded border border-[#E8E8E8] px-2.5 py-1 text-xs font-semibold hover:bg-[#F5F2EC]"
                >
                  <Plus className="h-3.5 w-3.5" /> New Template
                </button>
              </div>
              {templates.length > 0 && (
                <AdminSelectionBar
                  totalCount={templates.length}
                  selectedCount={templateSel.selectedIds.length}
                  allSelected={templateSel.allSelected}
                  onToggleAll={templateSel.toggleAll}
                  onClear={templateSel.clear}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/admin/engagement/templates/bulk', {
                        method: 'POST',
                        useAdminToken: true,
                        body: JSON.stringify({ ids: templateSel.selectedIds, action: 'activate' }),
                      });
                      templateSel.clear();
                      await loadAll();
                      showToast('Activated selected templates');
                    }}
                    className="rounded bg-[#111111] px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Activate
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/admin/engagement/templates/bulk', {
                        method: 'POST',
                        useAdminToken: true,
                        body: JSON.stringify({ ids: templateSel.selectedIds, action: 'deactivate' }),
                      });
                      templateSel.clear();
                      await loadAll();
                      showToast('Deactivated selected templates', 'info');
                    }}
                    className="rounded border border-[#E8E8E8] bg-white px-2.5 py-1 text-[11px] font-semibold"
                  >
                    Disable
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Delete ${templateSel.selectedIds.length} selected template(s)?`)) return;
                      await apiFetch('/api/admin/engagement/templates/bulk', {
                        method: 'POST',
                        useAdminToken: true,
                        body: JSON.stringify({ ids: templateSel.selectedIds, action: 'delete' }),
                      });
                      templateSel.clear();
                      await loadAll();
                      showToast('Deleted selected templates', 'info');
                    }}
                    className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                  >
                    Delete Selected
                  </button>
                </AdminSelectionBar>
              )}
              <div className="grid gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
                {templates.map((tpl) => {
                  const selected = editingTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      onClick={() => loadTemplateIntoEditor(tpl)}
                      className={`flex cursor-pointer items-start gap-2 rounded border p-2.5 text-left text-xs transition-colors ${
                        selected
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-[#E8E8E8] bg-white text-[#111111] hover:bg-[#F5F2EC]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 shrink-0"
                        checked={templateSel.selectedIds.includes(tpl.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => templateSel.toggleOne(tpl.id)}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold truncate">{tpl.name}</p>
                        <p className={`text-[10px] mt-0.5 ${selected ? 'text-white/75' : 'text-[#52525B]'}`}>
                          {tpl.category} · {tpl.active ? 'Active' : 'Disabled'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={handleSaveTemplate}
              className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-3.5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-[#E8E8E8] pb-2.5">
                <h3 className="text-sm font-bold text-[#111111]">
                  {editingTemplateId ? `Edit Template #${editingTemplateId}` : 'Create New Template'}
                </h3>
                <label className="inline-flex items-center gap-2 font-semibold text-[#111111]">
                  <input
                    type="checkbox"
                    checked={tActive}
                    onChange={(e) => setTActive(e.target.checked)}
                    className="h-4 w-4 accent-[#111111]"
                  />
                  Active
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">Template Name *</label>
                  <input
                    value={tName}
                    onChange={(e) => setTName(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">Category</label>
                  <select
                    value={tCategory}
                    onChange={(e) => setTCategory(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] bg-white px-2.5"
                  >
                    {TEMPLATE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">Headline Title *</label>
                  <input
                    value={tTitle}
                    onChange={(e) => setTTitle(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">Email Subject</label>
                  <input
                    value={tSubject}
                    onChange={(e) => setTSubject(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Short Push / In-App Copy</label>
                <textarea
                  rows={2}
                  value={tMessage}
                  onChange={(e) => setTMessage(e.target.value)}
                  className="w-full rounded border border-[#E8E8E8] p-2.5"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Rich Email HTML Body (Optional)</label>
                <textarea
                  rows={3}
                  value={tBodyHtml}
                  onChange={(e) => setTBodyHtml(e.target.value)}
                  placeholder="<p>Crafted exclusively for modern men...</p>"
                  className="w-full rounded border border-[#E8E8E8] p-2.5 font-mono text-[11px]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">CTA Button Text</label>
                  <input
                    value={tCtaLabel}
                    onChange={(e) => setTCtaLabel(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">CTA Route</label>
                  <input
                    value={tCtaHref}
                    onChange={(e) => setTCtaHref(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#52525B]">Banner Image URL</label>
                  <input
                    value={tImageUrl}
                    onChange={(e) => setTImageUrl(e.target.value)}
                    className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-[#52525B]">Enabled Channels</label>
                <div className="flex flex-wrap gap-2">
                  {CHANNELS.map((ch) => {
                    const checked = tChannels.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleItemInList(tChannels, ch.id, setTChannels)}
                        className={`rounded border px-2.5 py-1 font-semibold ${
                          checked
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#E8E8E8] bg-white text-[#52525B]'
                        }`}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => renderTemplatePreview()}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-[#E8E8E8] bg-white px-4 font-semibold text-[#111111] hover:bg-[#F5F2EC]"
                >
                  <Eye className="h-3.5 w-3.5" /> Refresh HTML Preview
                </button>
                <button
                  type="submit"
                  disabled={savingTemplate}
                  className="inline-flex h-9 flex-1 items-center justify-center rounded bg-[#111111] px-4 font-semibold uppercase tracking-wider text-white hover:bg-[#27272A] disabled:opacity-60"
                >
                  {savingTemplate ? 'Saving...' : editingTemplateId ? 'Save Template Changes' : 'Create Template'}
                </button>
                {editingTemplateId && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Delete this notification template?')) return;
                      await apiFetch(`/api/admin/engagement/templates/${editingTemplateId}`, {
                        method: 'DELETE',
                        useAdminToken: true,
                      });
                      resetTemplateForm();
                      await loadAll();
                      showToast('Template deleted', 'info');
                    }}
                    className="inline-flex h-9 items-center gap-1 rounded border border-red-200 px-3 font-semibold text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Right: Desktop / Mobile Email HTML Preview */}
          <div className="xl:col-span-6 rounded-md border border-[#E8E8E8] bg-white p-5 flex flex-col">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E8E8] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#111111]">Responsive Email &amp; Card Preview</h3>
                <p className="text-xs text-[#52525B]">Live rendered with sample FEXO men&apos;s products and unsubscribe footer.</p>
              </div>
              <div className="inline-flex rounded border border-[#E8E8E8] bg-[#FAFAFA] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                    previewViewport === 'desktop' ? 'bg-[#111111] text-white' : 'text-[#52525B]'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" /> Desktop (600px)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1 ${
                    previewViewport === 'mobile' ? 'bg-[#111111] text-white' : 'text-[#52525B]'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" /> Mobile (360px)
                </button>
              </div>
            </div>

            <div className="flex flex-1 justify-center overflow-auto rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 min-h-[540px]">
              {loadingPreview ? (
                <div className="flex items-center justify-center text-xs text-[#52525B]">Rendering preview...</div>
              ) : (
                <iframe
                  title="FEXO Email Template Preview"
                  srcDoc={previewHtml}
                  sandbox=""
                  className={`bg-white border border-[#E8E8E8] shadow-sm transition-all ${
                    previewViewport === 'mobile' ? 'w-[360px] h-[620px]' : 'w-full max-w-[620px] h-[620px]'
                  }`}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: AUTOMATION RULES & SCHEDULER                                   */}
      {/* ===================================================================== */}
      {activeTab === 'rules' && (
        <div className="space-y-5">
          {/* Manual Scheduler Execution Panel */}
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#111111]">Automated Engagement Scheduler</h3>
                <p className="text-xs text-[#52525B]">
                  Runs continuously every 60 seconds for weekly digests, 24h/72h abandoned bags, grouped new arrivals, back-in-stock, price drops, and scheduled campaigns.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 font-medium text-[#52525B]">
                  <span>Simulate Elapsed Hours:</span>
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={simElapsedHours}
                    onChange={(e) => setSimElapsedHours(e.target.value)}
                    placeholder="Real-time"
                    className="h-8 w-24 rounded border border-[#E8E8E8] px-2 font-mono"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 font-medium text-[#52525B]">
                  <input
                    type="checkbox"
                    checked={ignoreQuietHours}
                    onChange={(e) => setIgnoreQuietHours(e.target.checked)}
                    className="h-4 w-4 accent-[#111111]"
                  />
                  Override Quiet Hours
                </label>
                <button
                  type="button"
                  onClick={handleRunScheduler}
                  disabled={runningScheduler}
                  className="inline-flex h-9 items-center gap-2 rounded bg-[#111111] px-4 font-semibold text-white hover:bg-[#27272A] disabled:opacity-60 whitespace-nowrap"
                >
                  <Zap className="h-3.5 w-3.5" />
                  {runningScheduler ? 'Running Cycle...' : 'Run Scheduler Cycle Now'}
                </button>
              </div>
            </div>

            {schedulerResult && (
              <div className="mt-4 rounded border border-[#E8E8E8] bg-[#F5F2EC] p-3 text-xs">
                <p className="font-semibold text-[#111111] mb-1">Latest Manual Cycle Output:</p>
                <pre className="overflow-x-auto font-mono text-[11px] text-[#52525B]">
                  {JSON.stringify(schedulerResult, null, 2)}
                </pre>
              </div>
            )}
          </div>

          {/* 7 Rules Table */}
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#111111]">Configured Automation Rules ({rules.length})</h3>
            <div className="divide-y divide-[#E8E8E8]">
              {rules.map((rule) => (
                <div key={rule.id} className="py-4 first:pt-0 last:pb-0 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <label className="inline-flex items-center gap-2 font-bold text-sm text-[#111111] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.enabled === 1}
                            onChange={(e) => updateRuleField(rule.id, 'enabled', e.target.checked ? 1 : 0)}
                            className="h-4 w-4 accent-[#111111]"
                          />
                          {rule.name}
                        </label>
                        <span className="font-mono text-[11px] text-[#52525B]">({rule.rule_key})</span>
                      </div>
                      <p className="mt-1 text-xs text-[#52525B]">{rule.description}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {rule.last_run_at && (
                        <span className="font-mono text-[11px] text-[#52525B]">
                          Last run: {rule.last_run_at.slice(0, 16).replace('T', ' ')}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={savingRuleId === rule.id}
                        onClick={() => handleSaveRule(rule)}
                        className="inline-flex h-8 items-center gap-1.5 rounded bg-[#111111] px-3 font-semibold text-white hover:bg-[#27272A] disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {savingRuleId === rule.id ? 'Saving...' : 'Save Rule'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#52525B]">Frequency (hrs)</label>
                      <input
                        type="number"
                        min={1}
                        value={rule.frequency_hours}
                        onChange={(e) => updateRuleField(rule.id, 'frequency_hours', Number(e.target.value))}
                        className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#52525B]">Delay / Trigger (hrs)</label>
                      <input
                        type="number"
                        min={0}
                        value={rule.delay_hours}
                        onChange={(e) => updateRuleField(rule.id, 'delay_hours', Number(e.target.value))}
                        className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#52525B]">Quiet Start (0–23h)</label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={rule.quiet_hours_start}
                        onChange={(e) => updateRuleField(rule.id, 'quiet_hours_start', Number(e.target.value))}
                        className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#52525B]">Quiet End (0–23h)</label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        value={rule.quiet_hours_end}
                        onChange={(e) => updateRuleField(rule.id, 'quiet_hours_end', Number(e.target.value))}
                        className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#52525B]">Max Weekly / User</label>
                      <input
                        type="number"
                        min={1}
                        max={14}
                        value={rule.max_weekly_per_user}
                        onChange={(e) => updateRuleField(rule.id, 'max_weekly_per_user', Number(e.target.value))}
                        className="h-8 w-full rounded border border-[#E8E8E8] px-2.5 font-mono"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: CUSTOMER SEGMENTATION & CONSENT REGISTRY                       */}
      {/* ===================================================================== */}
      {activeTab === 'segments' && (
        <div className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-12">
            {/* Built-in Segments */}
            <div className="xl:col-span-7 rounded-md border border-[#E8E8E8] bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#111111]">Smart Customer Segments ({segments.length})</h3>
                  <p className="text-xs text-[#52525B]">Real-time counts calculated against consent, orders, carts, and interests.</p>
                </div>
              </div>
              <div className="divide-y divide-[#F0F0F0]">
                {segments.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-2.5 text-xs gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#111111]">{s.name}</p>
                      <p className="text-[11px] text-[#52525B]">{s.description}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold tabular-nums text-[#111111]">{s.estimatedCount}</p>
                      <p className="text-[10px] uppercase tracking-wider text-[#52525B]">Customers</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Audience Estimator */}
            <div className="xl:col-span-5 rounded-md border border-[#E8E8E8] bg-white p-5 space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-bold text-[#111111]">Interactive Audience Estimator</h3>
                <p className="text-xs text-[#52525B]">Combine segments, category/brand interests, and manual exclusions.</p>
              </div>

              <div>
                <p className="mb-1.5 font-semibold text-[#52525B]">Include Segments</p>
                <div className="flex flex-wrap gap-1.5">
                  {segments.map((s) => {
                    const active = segFilterKeys.includes(s.segment_key);
                    return (
                      <button
                        key={s.segment_key}
                        type="button"
                        onClick={() => toggleItemInList(segFilterKeys, s.segment_key, setSegFilterKeys)}
                        className={`rounded border px-2 py-1 text-[11px] ${
                          active
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#E8E8E8] bg-white text-[#52525B]'
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {categories.length > 0 && (
                <div>
                  <p className="mb-1.5 font-semibold text-[#52525B]">Category Interest Filter</p>
                  <div className="flex flex-wrap gap-1.5">
                    {categories.slice(0, 10).map((c) => {
                      const active = segCatSlugs.includes(c.slug);
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          onClick={() => toggleItemInList(segCatSlugs, c.slug, setSegCatSlugs)}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            active
                              ? 'border-[#8A7356] bg-[#8A7356] text-white'
                              : 'border-[#E8E8E8] bg-white text-[#52525B]'
                          }`}
                        >
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {brands.length > 0 && (
                <div>
                  <p className="mb-1.5 font-semibold text-[#52525B]">Brand Interest Filter</p>
                  <div className="flex flex-wrap gap-1.5">
                    {brands.slice(0, 10).map((b) => {
                      const active = segBrandSlugs.includes(b.slug);
                      return (
                        <button
                          key={b.slug}
                          type="button"
                          onClick={() => toggleItemInList(segBrandSlugs, b.slug, setSegBrandSlugs)}
                          className={`rounded border px-2 py-0.5 text-[11px] ${
                            active
                              ? 'border-[#111111] bg-[#111111] text-white'
                              : 'border-[#E8E8E8] bg-white text-[#52525B]'
                          }`}
                        >
                          {b.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-[#52525B]">Exclude Customer IDs</label>
                <input
                  value={segExcludeRaw}
                  onChange={(e) => setSegExcludeRaw(e.target.value)}
                  placeholder="e.g. 4, 9"
                  className="h-9 w-full rounded border border-[#E8E8E8] px-3"
                />
              </div>

              <button
                type="button"
                onClick={handleRunSegmentPreview}
                disabled={loadingSegPreview}
                className="h-9 w-full rounded bg-[#111111] font-semibold uppercase tracking-wider text-white hover:bg-[#27272A]"
              >
                {loadingSegPreview ? 'Calculating Reach...' : 'Estimate Reach'}
              </button>

              {segPreview && (
                <div className="rounded border border-[#E8E8E8] bg-[#FAFAFA] p-3 space-y-2">
                  <p className="font-mono text-sm font-bold text-[#111111]">
                    Estimated Eligible Audience: {segPreview.count}
                  </p>
                  {segPreview.sample.length > 0 ? (
                    <div className="divide-y divide-[#E8E8E8]">
                      {segPreview.sample.map((u) => (
                        <div key={u.id} className="flex justify-between py-1.5 text-[11px]">
                          <span className="font-semibold text-[#111111]">
                            #{u.id} {u.full_name}
                          </span>
                          <span className="text-[#52525B]">{u.email}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#52525B]">No opted-in customers match this combination.</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Customer Consent Registry */}
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111111]">Customer Consent &amp; Channel Registry</h3>
              <span className="font-mono text-xs text-[#52525B]">{customers.length} customers</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 px-2">Customer</th>
                    <th className="py-2 px-2">Marketing Consent</th>
                    <th className="py-2 px-2">Email</th>
                    <th className="py-2 px-2">Push</th>
                    <th className="py-2 px-2">In-App</th>
                    <th className="py-2 pl-2">Cadence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3 font-mono text-[#52525B]">#{c.id}</td>
                      <td className="py-2.5 px-2">
                        <p className="font-semibold text-[#111111]">{c.full_name}</p>
                        <p className="text-[11px] text-[#52525B]">{c.email}</p>
                      </td>
                      <td className="py-2.5 px-2 font-semibold">
                        {c.unsubscribed_all === 1 ? (
                          <span className="text-red-700">Unsubscribed</span>
                        ) : c.marketing_consent === 1 ? (
                          <span className="text-emerald-700">Opted In</span>
                        ) : (
                          <span className="text-[#52525B]">Not Opted In</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 font-mono">{c.email_enabled === 1 ? 'On' : 'Off'}</td>
                      <td className="py-2.5 px-2 font-mono">{c.push_enabled === 1 ? 'On' : 'Off'}</td>
                      <td className="py-2.5 px-2 font-mono">{c.in_app_enabled === 1 ? 'On' : 'Off'}</td>
                      <td className="py-2.5 pl-2 capitalize text-[#52525B]">{c.frequency || 'weekly'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: REPORTS, RECOVERY & DELIVERY AUDIT LOGS                        */}
      {/* ===================================================================== */}
      {activeTab === 'reports' && reports && (
        <div className="space-y-6">
          {/* Channel Breakdown */}
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111111]">Channel Delivery Breakdown</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    <th className="py-2 pr-3">Channel</th>
                    <th className="py-2 px-2 text-right">Attempts</th>
                    <th className="py-2 px-2 text-right">Sent</th>
                    <th className="py-2 px-2 text-right">Delivered</th>
                    <th className="py-2 px-2 text-right">Bounced</th>
                    <th className="py-2 px-2 text-right">Failed</th>
                    <th className="py-2 px-2 text-right">Suppressed</th>
                    <th className="py-2 pl-2 text-right">Clicks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {reports.channelBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-[#52525B]">
                        No marketing channel deliveries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    reports.channelBreakdown.map((ch) => (
                      <tr key={ch.channel}>
                        <td className="py-2.5 pr-3 font-mono font-semibold uppercase text-[#111111]">{ch.channel}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{ch.total}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">{ch.sent}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-700">{ch.delivered}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-amber-700">{ch.bounced}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-red-700">{ch.failed}</td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#52525B]">{ch.suppressed}</td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-bold">{ch.clicks}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Abandoned Bag Recovery Table */}
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111111]">Abandoned Shopping Bag Tracking</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">Bag Value</th>
                    <th className="py-2 px-2">24h Reminder</th>
                    <th className="py-2 px-2">72h Reminder</th>
                    <th className="py-2 pl-2">Last Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {reports.abandonedCarts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#52525B]">
                        No tracked abandoned shopping bags yet.
                      </td>
                    </tr>
                  ) : (
                    reports.abandonedCarts.map((ac) => (
                      <tr key={ac.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-[#111111]">{ac.full_name}</p>
                          <p className="text-[11px] text-[#52525B]">{ac.email}</p>
                        </td>
                        <td className="py-2.5 px-2 font-semibold uppercase text-[10px]">
                          <span
                            className={
                              ac.status === 'recovered'
                                ? 'text-emerald-700'
                                : ac.status === 'open'
                                  ? 'text-[#8A7356]'
                                  : 'text-[#52525B]'
                            }
                          >
                            {ac.status} {ac.recovered_order_id ? `(#${ac.recovered_order_id})` : ''}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold">
                          {formatINR(ac.bag_total)}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-[#52525B]">
                          {ac.reminder_24h_sent_at ? ac.reminder_24h_sent_at.slice(0, 16) : 'Pending'}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-[#52525B]">
                          {ac.reminder_72h_sent_at ? ac.reminder_72h_sent_at.slice(0, 16) : 'Pending'}
                        </td>
                        <td className="py-2.5 pl-2 font-mono text-[11px] text-[#52525B]">
                          {ac.last_activity_at.slice(0, 16)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Delivery Audit Log */}
          <div className="rounded-md border border-[#E8E8E8] bg-white p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111111]">Notification Delivery Audit Log (Latest 100)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E8E8E8] text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 px-2">Customer</th>
                    <th className="py-2 px-2">Channel</th>
                    <th className="py-2 px-2">Category</th>
                    <th className="py-2 px-2">Title</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 pl-2">Details / Click</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {reports.deliveryLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-[#52525B]">
                        No delivery logs recorded yet.
                      </td>
                    </tr>
                  ) : (
                    reports.deliveryLogs.map((log) => (
                      <tr key={log.id} className="align-top">
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#52525B] whitespace-nowrap">
                          {log.created_at.slice(0, 16)}
                        </td>
                        <td className="py-2.5 px-2">
                          <p className="font-semibold text-[#111111]">{log.full_name || `User #${log.user_id}`}</p>
                          <p className="text-[11px] text-[#52525B]">{log.customer_email || ''}</p>
                        </td>
                        <td className="py-2.5 px-2 font-mono uppercase text-[11px]">{log.channel}</td>
                        <td className="py-2.5 px-2 text-[#52525B]">{log.category}</td>
                        <td className="py-2.5 px-2 max-w-[220px] truncate font-medium text-[#111111]">
                          {log.title}
                        </td>
                        <td className="py-2.5 px-2">
                          <span
                            className={`font-semibold uppercase text-[10px] ${
                              log.status === 'delivered' || log.status === 'sent'
                                ? 'text-emerald-700'
                                : log.status === 'suppressed'
                                  ? 'text-[#52525B]'
                                  : 'text-red-700'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-[11px] text-[#52525B]">
                          {log.clicked_at && <span className="block font-mono text-emerald-700">Clicked: {log.clicked_at.slice(0, 16)}</span>}
                          {log.error_message && <span className="block text-red-700">{log.error_message}</span>}
                          {!log.clicked_at && !log.error_message && log.provider_message_id && (
                            <span className="font-mono text-[10px]">{log.provider_message_id}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
