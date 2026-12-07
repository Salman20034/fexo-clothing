import React, { useState } from 'react';
import { X, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { UserProfile } from '../types/store';
import { FexoLogo } from './FexoLogo';

export const AuthModal: React.FC = () => {
  const { authModalOpen, setAuthModalOpen, loginCustomer, navigate } = useStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        await loginCustomer(res.token, res.user);
      } else {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, phone, password, marketingConsent }),
        });
        await loginCustomer(res.token, res.user);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="relative w-full max-w-md rounded-lg border border-[#E8E8E8] bg-white p-6 sm:p-8 shadow-2xl">
        <button
          onClick={() => setAuthModalOpen(false)}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 rounded p-1 text-zinc-400 hover:text-[#111111]"
        >
          <X className="h-5 w-5" />
        </button>

        <FexoLogo variant="dark" size="md" />
        <h2 className="mt-3 text-lg font-semibold text-[#111111]">
          {mode === 'login' ? 'Sign in to your account' : 'Create your FEXO account'}
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          {mode === 'login'
            ? 'Access your saved addresses, wishlist, and real-time order tracking.'
            : 'Join FEXO for streamlined checkout and order updates.'}
        </p>

        <div className="mt-5 flex border-b border-[#E8E8E8]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 pb-2.5 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors ${
              mode === 'login' ? 'border-[#111111] text-[#111111]' : 'border-transparent text-zinc-400'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`flex-1 pb-2.5 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors ${
              mode === 'register' ? 'border-[#111111] text-[#111111]' : 'border-transparent text-zinc-400'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-semibold text-zinc-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Arjun Mehta"
                  className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700">Mobile Number</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9820112233"
                  className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-700">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2 text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <label className="flex items-start gap-2.5 rounded border border-[#E8E8E8] bg-[#FAFAFA] p-3 text-xs text-zinc-600 cursor-pointer">
              <input
                type="checkbox"
                checked={marketingConsent}
                onChange={(e) => setMarketingConsent(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#111111]"
              />
              <span>
                Send me FEXO New Arrivals, curated men’s edits, and shopping bag reminders. You can unsubscribe anytime.
              </span>
            </label>
          )}

          {error && <p className="rounded bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded bg-[#111111] py-2.5 text-sm font-semibold uppercase tracking-wider text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-4 rounded border border-[#E8E8E8] bg-[#F5F2EC] p-3 text-xs text-zinc-600">
            <p className="font-semibold text-[#111111]">Demo Customer Account</p>
            <p className="mt-0.5">Email: arjun.mehta@example.com · Pass: FexoDemo@2026</p>
            <button
              type="button"
              onClick={() => {
                setEmail('arjun.mehta@example.com');
                setPassword('FexoDemo@2026');
              }}
              className="mt-1.5 font-semibold text-[#111111] underline underline-offset-4 hover:text-zinc-600"
            >
              Fill demo credentials
            </button>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-[#E8E8E8] pt-4 text-xs text-zinc-500">
          <span className="flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" /> Encrypted authentication
          </span>
          <button
            type="button"
            onClick={() => {
              setAuthModalOpen(false);
              navigate('/admin');
            }}
            className="font-semibold text-zinc-700 hover:text-[#111111]"
          >
            Admin Portal →
          </button>
        </div>
      </div>
    </div>
  );
};
