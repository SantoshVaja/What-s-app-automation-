import { AlertTriangle, CheckCircle2, Clock, Copy, ExternalLink, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Order } from '../../shared/types';
import { api } from '../lib/api';

interface ApprovalTokenViewProps {
  token: string;
  onBackToDashboard: () => void;
}

export function ApprovalTokenView({ token, onBackToDashboard }: ApprovalTokenViewProps) {
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<Order | null>(null);
  const [tokenStatus, setTokenStatus] = useState<'valid' | 'used' | 'expired'>('valid');
  const [availableStock, setAvailableStock] = useState(0);
  const [sellerNote, setSellerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getApprovalByToken(token)
      .then((res) => {
        if (!active) return;
        setOrder(res.order);
        setTokenStatus(res.tokenStatus);
        setAvailableStock(res.availableStock);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load approval link.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleDecision(action: 'approve' | 'reject') {
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.decideByToken(token, action, sellerNote);
      setOrder(res.order);
      setTokenStatus('used');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit decision.');
    } finally {
      setSubmitting(false);
    }
  }

  function buildWhatsAppUrl(phone: string, text: string): string {
    const digits = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  async function copyNotification(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6">
      <div className="max-w-xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <span className="font-display text-lg font-bold text-slate-900">StatusDesk</span>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
          >
            Open Seller Dashboard
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {loading ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-6 bg-slate-100 rounded w-1/2" />
              <div className="h-24 bg-slate-100 rounded" />
              <div className="h-10 bg-slate-100 rounded" />
            </div>
          ) : error && !order ? (
            <div className="text-center py-6">
              <AlertTriangle className="w-10 h-10 text-red-600 mx-auto mb-3" />
              <h1 className="text-lg font-semibold text-slate-900 mb-1">Approval Link Unavailable</h1>
              <p className="text-sm text-slate-600">{error}</p>
            </div>
          ) : order ? (
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-5">
                <div>
                  <p className="text-xs font-mono text-slate-500 mb-1">{order.orderCode}</p>
                  <h1 className="text-xl font-semibold text-slate-900">Seller Order Review</h1>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {order.customerName} · <span className="font-mono">{order.customerPhone}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-sm font-medium shrink-0">
                  {order.status === 'approved' ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" /> Approved
                    </span>
                  ) : order.status === 'rejected' ? (
                    <span className="inline-flex items-center gap-1.5 text-red-700">
                      <XCircle className="w-4 h-4" /> Rejected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-amber-700">
                      <Clock className="w-4 h-4" /> Pending Approval
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Product</span>
                  <span className="font-medium text-slate-900">
                    {order.productName} ({order.productSku})
                  </span>
                </div>
                {Object.entries(order.collectedAttributes)
                  .filter(([k]) => k !== 'quantity')
                  .map(([key, value]) => (
                    <div key={key} className="flex justify-between py-1.5 border-b border-slate-100">
                      <span className="text-slate-500 capitalize">{key.replace(/_/g, ' ')}</span>
                      <span className="font-medium text-slate-900">{String(value)}</span>
                    </div>
                  ))}
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Quantity Requested</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{order.quantity}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Live Stock Available</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      availableStock < order.quantity && order.status === 'pending_approval'
                        ? 'text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {availableStock} units
                  </span>
                </div>
                <div className="flex justify-between pt-2 text-base font-semibold">
                  <span className="text-slate-900">Order Total</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {order.currency} {order.totalAmount.toFixed(2)}
                  </span>
                </div>
              </div>

              {error && (
                <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              {tokenStatus === 'valid' && order.status === 'pending_approval' ? (
                <div className="space-y-4 pt-2">
                  <div>
                    <label htmlFor="seller-note" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Optional Note to Customer
                    </label>
                    <input
                      id="seller-note"
                      type="text"
                      value={sellerNote}
                      onChange={(e) => setSellerNote(e.target.value)}
                      placeholder="e.g., Ready for pickup today, or reason if rejected"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleDecision('reject')}
                      className="py-2.5 px-4 text-sm font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Reject Order
                    </button>
                    <button
                      type="button"
                      disabled={submitting || availableStock < order.quantity}
                      onClick={() => handleDecision('approve')}
                      className="py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Approve & Deduct Stock
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <p className="text-sm font-medium text-slate-900">
                    {tokenStatus === 'expired'
                      ? 'This one-time approval link has expired.'
                      : `Decision recorded: ${order.status.toUpperCase()}`}
                  </p>
                  {order.customerNotificationText && (
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-500">Customer Decision Message:</p>
                      <p className="text-sm text-slate-700 bg-white p-3 border border-slate-200 rounded-lg whitespace-pre-wrap">
                        {order.customerNotificationText}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => copyNotification(order.customerNotificationText!)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copied ? 'Copied' : 'Copy Message'}
                        </button>
                        <a
                          href={buildWhatsAppUrl(order.customerPhone, order.customerNotificationText)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Send on WhatsApp
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
