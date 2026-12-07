import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, Truck } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { useStore } from '../context/StoreContext';
import type { Address } from '../types/store';
import { FexoLogo } from '../components/FexoLogo';

interface ConfirmedOrder {
  id: number;
  order_number: string;
  tracking_code: string;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  order_status: string;
}

export const CheckoutPage: React.FC = () => {
  const { cart, user, cms, navigate, refreshCart, setAuthModalOpen, showToast } = useStore();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(user ? 2 : 1);
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);

  const paymentCfg = (cms?.settings?.payment_config || {}) as {
    upiEnabled?: boolean;
    cardsEnabled?: boolean;
    netBankingEnabled?: boolean;
    codEnabled?: boolean;
  };
  const enabledMethods = (
    [
      paymentCfg.upiEnabled !== false ? 'UPI' : null,
      paymentCfg.cardsEnabled !== false ? 'Credit Card' : null,
      paymentCfg.cardsEnabled !== false ? 'Debit Card' : null,
      paymentCfg.netBankingEnabled !== false ? 'Net Banking' : null,
      paymentCfg.codEnabled !== false ? 'Cash on Delivery' : null,
    ] as const
  ).filter((m): m is 'UPI' | 'Credit Card' | 'Debit Card' | 'Net Banking' | 'Cash on Delivery' => m !== null);

  const [address, setAddress] = useState({
    fullName: user?.fullName || user?.full_name || '',
    mobile: user?.phone || '',
    email: user?.email || '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
  });

  const [paymentMethod, setPaymentMethod] = useState<
    'UPI' | 'Credit Card' | 'Debit Card' | 'Net Banking' | 'Cash on Delivery'
  >(enabledMethods[0] || 'Cash on Delivery');
  const [upiId, setUpiId] = useState('');
  const [cardNumberInput, setCardNumberInput] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [bankName, setBankName] = useState('HDFC Bank');
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<ConfirmedOrder | null>(null);

  useEffect(() => {
    if (enabledMethods.length > 0 && !enabledMethods.includes(paymentMethod)) {
      setPaymentMethod(enabledMethods[0]);
    }
  }, [enabledMethods.join(','), paymentMethod]);

  useEffect(() => {
    if (user) {
      setStep((s) => (s === 1 ? 2 : s));
      setAddress((prev) => ({
        ...prev,
        fullName: prev.fullName || user.fullName || user.full_name || '',
        email: prev.email || user.email || '',
        mobile: prev.mobile || user.phone || '',
      }));
      apiFetch<{ addresses: Address[] }>('/api/auth/addresses')
        .then((res) => {
          setSavedAddresses(res.addresses);
          const def = res.addresses.find((a) => a.is_default === 1) || res.addresses[0];
          if (def) {
            setAddress({
              fullName: def.full_name,
              mobile: def.mobile,
              email: def.email,
              line1: def.line1,
              line2: def.line2,
              city: def.city,
              state: def.state,
              pincode: def.pincode,
            });
          }
        })
        .catch(() => {});
    }
  }, [user]);

  if (cart.items.length === 0 && step !== 5) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="mb-6 flex justify-center">
          <FexoLogo variant="dark" size="sm" />
        </div>
        <h1 className="font-serif text-3xl font-semibold text-[#111111]">No items in checkout</h1>
        <button
          onClick={() => navigate('/shop')}
          className="mt-6 rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
        >
          Return to Catalog
        </button>
      </main>
    );
  }

  const validateAddressAndProceed = () => {
    setError('');
    if (
      !address.fullName.trim() ||
      !/^[6-9][0-9]{9}$/.test(address.mobile.trim()) ||
      !address.email.includes('@') ||
      !address.line1.trim() ||
      !address.city.trim() ||
      !address.state.trim() ||
      !/^[1-9][0-9]{5}$/.test(address.pincode.trim())
    ) {
      setError('Please enter a valid full name, 10-digit Indian mobile, email, full address, and 6-digit PIN code.');
      return;
    }
    setStep(3);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (enabledMethods.length === 0) {
      setError('No payment methods are currently enabled. Please contact Client Concierge.');
      return;
    }
    if (paymentMethod === 'UPI' && !/^[\w.-]+@[\w.-]+$/.test(upiId.trim())) {
      setError('Enter a valid UPI ID (e.g. arjun@okhdfcbank).');
      return;
    }
    if (
      (paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') &&
      (cardNumberInput.replace(/\D/g, '').length < 12 || !cardExpiry.trim() || cardCvv.replace(/\D/g, '').length < 3)
    ) {
      setError('Enter valid card digits, expiry date, and 3-4 digit CVV (card details are never stored).');
      return;
    }

    setPlacing(true);
    try {
      let razorpayOrderId = `cod_${Date.now()}`;
      if (paymentMethod !== 'Cash on Delivery') {
        const intent = await apiFetch<{ orderId: string }>('/api/checkout/razorpay-order', {
          method: 'POST',
          body: JSON.stringify({}),
        });
        razorpayOrderId = intent.orderId;
      }

      const last4 = cardNumberInput.replace(/\D/g, '').slice(-4);
      const res = await apiFetch<{ order: ConfirmedOrder }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          address,
          paymentMethod,
          paymentDetails: {
            upiId: upiId.trim(),
            last4,
            bankName,
            razorpayOrderId,
          },
        }),
      });
      setCardCvv('');
      setConfirmed(res.order);
      setStep(5);
      await refreshCart();
      showToast(`Order ${res.order.order_number} confirmed`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete order.');
    } finally {
      setPlacing(false);
    }
  };

  const stepsLabels = ['1. Account', '2. Address', '3. Summary', '4. Payment', '5. Confirmed'];

  return (
    <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="border-b border-[#E8E8E8] pb-4">
        <div className="flex items-center gap-4">
          <FexoLogo variant="dark" size="sm" />
          <h1 className="font-serif text-3xl font-semibold text-[#111111]">Secure Checkout</h1>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 sm:gap-4 text-xs">
          {stepsLabels.map((lbl, idx) => {
            const num = idx + 1;
            const active = step === num;
            const done = step > num;
            return (
              <span
                key={lbl}
                className={`font-semibold ${
                  active ? 'text-[#111111] underline decoration-[#C9BBA8] decoration-2 underline-offset-4' : done ? 'text-emerald-700' : 'text-zinc-400'
                }`}
              >
                {lbl}
              </span>
            );
          })}
        </div>
      </div>

      {step === 5 && confirmed ? (
        <div className="mx-auto mt-10 max-w-xl rounded-lg border border-[#E8E8E8] bg-white p-8 text-center shadow-sm">
          <div className="mb-4 flex justify-center">
            <FexoLogo variant="dark" size="md" />
          </div>
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <p className="mt-4 text-xs font-bold uppercase tracking-widest text-emerald-700">Order Confirmed</p>
          <h2 className="mt-1 font-serif text-3xl font-semibold text-[#111111]">
            Thank you, {address.fullName}
          </h2>
          <p className="mt-2 text-xs text-zinc-600">
            Your FEXO order <span className="font-mono font-bold text-[#111111]">{confirmed.order_number}</span> is confirmed and preparing for dispatch.
          </p>
          <div className="mt-6 rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-left text-xs space-y-2 tabular-nums">
            <div className="flex justify-between">
              <span className="text-zinc-500">Order ID</span>
              <span className="font-mono font-bold text-[#111111]">{confirmed.order_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Tracking Number</span>
              <span className="font-mono font-semibold text-[#111111]">{confirmed.tracking_code}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Payment Method</span>
              <span className="font-semibold text-[#111111]">{confirmed.payment_method}</span>
            </div>
            <div className="flex justify-between border-t border-[#C9BBA8]/40 pt-2 text-sm font-bold text-[#111111]">
              <span>Amount {confirmed.payment_status === 'paid' ? 'Paid' : 'Due on Delivery'}</span>
              <span>{formatINR(confirmed.total_amount)}</span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {user && (
              <button
                onClick={() => navigate('/account')}
                className="rounded bg-[#111111] px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                Track in My Orders
              </button>
            )}
            <button
              onClick={() => navigate('/shop')}
              className="rounded border border-[#E8E8E8] px-5 py-2.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            {/* Step 1: Customer Login / Guest */}
            {step === 1 && (
              <div className="rounded border border-[#E8E8E8] bg-white p-6 space-y-4">
                <h2 className="text-base font-bold text-[#111111]">Step 1 · Account or Guest Checkout</h2>
                <p className="text-xs text-zinc-600">
                  Sign in to use saved delivery addresses and track orders easily, or continue directly as a guest.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    onClick={() => setAuthModalOpen(true)}
                    className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
                  >
                    Sign In / Create Account
                  </button>
                  <button
                    onClick={() => {
                      setError('');
                      setStep(2);
                    }}
                    className="rounded border border-[#E8E8E8] px-6 py-2.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                  >
                    Continue as Guest →
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: Delivery Address */}
            {step === 2 && (
              <div className="rounded border border-[#E8E8E8] bg-white p-6 space-y-5">
                <h2 className="text-base font-bold text-[#111111]">Step 2 · Delivery Address</h2>

                {savedAddresses.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-zinc-500">Saved Addresses</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {savedAddresses.map((addr) => (
                        <button
                          key={addr.id}
                          type="button"
                          onClick={() =>
                            setAddress({
                              fullName: addr.full_name,
                              mobile: addr.mobile,
                              email: addr.email,
                              line1: addr.line1,
                              line2: addr.line2,
                              city: addr.city,
                              state: addr.state,
                              pincode: addr.pincode,
                            })
                          }
                          className="rounded border border-[#E8E8E8] p-3 text-left text-xs hover:border-[#111111]"
                        >
                          <p className="font-bold text-[#111111]">
                            {addr.full_name} · {addr.label}
                          </p>
                          <p className="mt-1 text-zinc-600">
                            {addr.line1}, {addr.city} - {addr.pincode}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                  <div>
                    <label className="block font-semibold text-zinc-700">Full Name *</label>
                    <input
                      type="text"
                      value={address.fullName}
                      onChange={(e) => setAddress({ ...address, fullName: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700">Mobile Number (10 digits) *</label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={address.mobile}
                      onChange={(e) => setAddress({ ...address, mobile: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-zinc-700">Email Address *</label>
                    <input
                      type="email"
                      value={address.email}
                      onChange={(e) => setAddress({ ...address, email: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-zinc-700">Street Address / House No. *</label>
                    <input
                      type="text"
                      value={address.line1}
                      onChange={(e) => setAddress({ ...address, line1: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700">City *</label>
                    <input
                      type="text"
                      value={address.city}
                      onChange={(e) => setAddress({ ...address, city: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700">State *</label>
                    <input
                      type="text"
                      value={address.state}
                      onChange={(e) => setAddress({ ...address, state: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-zinc-700">PIN Code (6 digits) *</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={address.pincode}
                      onChange={(e) => setAddress({ ...address, pincode: e.target.value })}
                      className="mt-1 w-full rounded border border-[#E8E8E8] px-3 py-2"
                    />
                  </div>
                </div>

                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

                <button
                  type="button"
                  onClick={validateAddressAndProceed}
                  className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
                >
                  Continue to Order Summary →
                </button>
              </div>
            )}

            {/* Step 3: Order Summary */}
            {step === 3 && (
              <div className="rounded border border-[#E8E8E8] bg-white p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#111111]">Step 3 · Review Order Summary</h2>
                  <button
                    onClick={() => {
                      setError('');
                      setStep(2);
                    }}
                    className="text-xs font-semibold text-[#111111] underline"
                  >
                    Edit Address
                  </button>
                </div>

                <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs">
                  <p className="font-bold text-[#111111]">
                    Deliver to: {address.fullName} ({address.mobile})
                  </p>
                  <p className="mt-1 text-zinc-600">
                    {address.line1}, {address.city}, {address.state} - {address.pincode}
                  </p>
                </div>

                <div className="divide-y divide-[#E8E8E8]">
                  {cart.items.map((item) => (
                    <div key={item.item_id} className="flex items-center justify-between py-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#111111]">
                          {item.brand_name} · {item.product_name}
                        </p>
                        <p className="text-zinc-500">
                          Size {item.size_label} · {item.colour_name} · Qty {item.quantity}
                        </p>
                      </div>
                      <span className="font-bold tabular-nums">{formatINR(item.unit_price * item.quantity)}</span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep(4);
                  }}
                  className="rounded bg-[#111111] px-6 py-2.5 text-xs font-semibold uppercase tracking-wider text-white hover:bg-zinc-800"
                >
                  Proceed to Payment →
                </button>
              </div>
            )}

            {/* Step 4: Payment Method */}
            {step === 4 && (
              <form onSubmit={handlePlaceOrder} className="rounded border border-[#E8E8E8] bg-white p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#111111]">Step 4 · Choose Payment Method</h2>
                  <span className="flex items-center gap-1 text-[11px] text-zinc-500">
                    <Lock className="h-3.5 w-3.5" /> Tokenised Checkout
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  {enabledMethods.map(
                    (method) => (
                      <button
                        type="button"
                        key={method}
                        onClick={() => {
                          setPaymentMethod(method);
                          setError('');
                        }}
                        className={`flex items-center justify-between rounded border px-4 py-3 text-left font-semibold transition-colors ${
                          paymentMethod === method
                            ? 'border-[#111111] bg-[#F5F2EC] text-[#111111]'
                            : 'border-[#E8E8E8] text-zinc-700 hover:border-[#111111]'
                        }`}
                      >
                        <span>{method}</span>
                        {paymentMethod === method && <span className="text-[#111111] underline decoration-[#C9BBA8] decoration-2">Selected</span>}
                      </button>
                    )
                  )}
                </div>

                {paymentMethod === 'UPI' && (
                  <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs">
                    <label className="block font-semibold text-zinc-700">Enter UPI ID (GPay, PhonePe, Paytm)</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="username@okaxis"
                      className="mt-1.5 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                    />
                  </div>
                )}

                {(paymentMethod === 'Credit Card' || paymentMethod === 'Debit Card') && (
                  <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs space-y-3">
                    <p className="text-[11px] text-zinc-500">
                      Card verification is tokenised in transit; raw card numbers are never stored in our database.
                    </p>
                    <div>
                      <label className="block font-semibold text-zinc-700">Card Number</label>
                      <input
                        type="text"
                        maxLength={19}
                        value={cardNumberInput}
                        onChange={(e) => setCardNumberInput(e.target.value)}
                        placeholder="4242 •••• •••• 4242"
                        className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-zinc-700">Expiry (MM/YY)</label>
                        <input
                          type="text"
                          maxLength={5}
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="08/28"
                          className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-zinc-700">CVV</label>
                        <input
                          type="password"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                          placeholder="•••"
                          className="mt-1 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {paymentMethod === 'Net Banking' && (
                  <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs">
                    <label className="block font-semibold text-zinc-700">Select Bank</label>
                    <select
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="mt-1.5 w-full rounded border border-[#E8E8E8] bg-white px-3 py-2"
                    >
                      <option>HDFC Bank</option>
                      <option>ICICI Bank</option>
                      <option>State Bank of India</option>
                      <option>Axis Bank</option>
                      <option>Kotak Mahindra Bank</option>
                    </select>
                  </div>
                )}

                {paymentMethod === 'Cash on Delivery' && (
                  <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-4 text-xs text-zinc-700 flex items-center gap-2">
                    <Truck className="h-4 w-4 text-[#111111]" />
                    <span>Pay {formatINR(cart.totalPayable)} via cash or UPI QR at the time of delivery.</span>
                  </div>
                )}

                {error && <p className="text-xs font-semibold text-red-600">{error}</p>}

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setStep(3);
                    }}
                    className="rounded border border-[#E8E8E8] px-5 py-3 text-xs font-semibold text-zinc-700 hover:border-[#111111]"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={placing}
                    className="flex-1 rounded bg-[#111111] py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {placing
                      ? 'Verifying & Placing Order...'
                      : paymentMethod === 'Cash on Delivery'
                        ? `Confirm COD Order (${formatINR(cart.totalPayable)})`
                        : `Pay & Place Order (${formatINR(cart.totalPayable)})`}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right Order Totals */}
          <aside className="lg:col-span-4">
            <div className="rounded border border-[#E8E8E8] bg-[#F5F2EC] p-5 space-y-3 text-xs tabular-nums">
              <h3 className="font-bold uppercase tracking-wider text-[#111111]">Order Summary</h3>
              <div className="space-y-2 border-b border-[#C9BBA8]/40 pb-3">
                <div className="flex justify-between">
                  <span className="text-zinc-600">Items ({cart.totalItems})</span>
                  <span>{formatINR(cart.subtotal)}</span>
                </div>
                {cart.couponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Coupon ({cart.couponCode})</span>
                    <span>−{formatINR(cart.couponDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-zinc-600">Shipping</span>
                  <span>{cart.deliveryFee === 0 ? 'FREE' : formatINR(cart.deliveryFee)}</span>
                </div>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#111111]">
                <span>Total Payable</span>
                <span>{formatINR(cart.totalPayable)}</span>
              </div>
              <p className="flex items-center gap-1.5 pt-2 text-[11px] text-zinc-500">
                <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" /> 100% Authentic · Easy 14-day returns
              </p>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
};
