import React, { useEffect, useState } from 'react';
import { CheckCircle2, MailX, RotateCcw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useStore } from '../context/StoreContext';
import { FexoLogo } from '../components/FexoLogo';

export const UnsubscribePage: React.FC = () => {
  const { navigate, showToast } = useStore();
  const [token] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('token') || '';
  });
  const [loading, setLoading] = useState(true);
  const [valid, setValid] = useState(false);
  const [unsubscribedAll, setUnsubscribedAll] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<{ valid: boolean; unsubscribedAll: boolean }>(`/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`)
      .then((res) => {
        setValid(res.valid);
        setUnsubscribedAll(res.unsubscribedAll);
      })
      .catch(() => setValid(false))
      .finally(() => setLoading(false));
  }, [token]);

  const handleAction = async (action: 'unsubscribe_all' | 'resubscribe') => {
    setBusy(true);
    try {
      const res = await apiFetch<{ unsubscribedAll: boolean }>('/api/notifications/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ token, action }),
      });
      setUnsubscribedAll(res.unsubscribedAll);
      showToast(res.unsubscribedAll ? 'Unsubscribed from all marketing updates' : 'Marketing updates re-enabled');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update subscription', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-20">
      <div className="rounded-lg border border-[#E8E8E8] bg-white p-8 text-center shadow-sm space-y-5">
        <div className="flex justify-center">
          <FexoLogo variant="dark" size="md" />
        </div>

        {loading ? (
          <p className="text-xs text-zinc-500">Verifying your subscription preferences...</p>
        ) : !valid ? (
          <>
            <h1 className="font-serif text-2xl font-semibold text-[#111111]">Invalid Unsubscribe Link</h1>
            <p className="text-xs text-zinc-600 leading-relaxed">
              This unsubscribe link is missing or invalid. You can manage all communication settings directly from your FEXO account.
            </p>
            <button
              onClick={() => navigate('/account?tab=preferences')}
              className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white"
            >
              Manage Account Preferences
            </button>
          </>
        ) : unsubscribedAll ? (
          <>
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700" />
            <h1 className="font-serif text-2xl font-semibold text-[#111111]">You Are Unsubscribed</h1>
            <p className="text-xs text-zinc-600 leading-relaxed">
              You have been opted out of all FEXO marketing notifications, weekly edits, and bag reminders. Order confirmations and shipping updates will still be sent when you place an order.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                disabled={busy}
                onClick={() => handleAction('resubscribe')}
                className="inline-flex items-center gap-1.5 rounded border border-[#E8E8E8] px-5 py-2.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Re-Subscribe
              </button>
              <button
                onClick={() => navigate('/')}
                className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white"
              >
                Return to FEXO
              </button>
            </div>
          </>
        ) : (
          <>
            <MailX className="mx-auto h-10 w-10 text-[#111111]" />
            <h1 className="font-serif text-2xl font-semibold text-[#111111]">Manage Your FEXO Updates</h1>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Confirm below if you would like to unsubscribe from FEXO marketing emails, push notifications, and promotional updates. Transactional order updates remain unaffected.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                disabled={busy}
                onClick={() => handleAction('unsubscribe_all')}
                className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
              >
                {busy ? 'Updating...' : 'Unsubscribe From All Marketing'}
              </button>
              <button
                onClick={() => navigate('/account?tab=preferences')}
                className="rounded border border-[#E8E8E8] px-5 py-2.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
              >
                Customize Channels
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
};
