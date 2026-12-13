import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { Order, OrderStatus } from '../../shared/types';
import { api } from '../lib/api';

interface OrdersViewProps {
  orders: Order[];
  onDataChanged: () => Promise<void>;
  onOpenApprovalToken: (url: string) => void;
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Orders' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'draft', label: 'Drafts' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function OrdersView({
  orders,
  onDataChanged,
  onOpenApprovalToken,
}: OrdersViewProps) {
  const [filter, setFilter] = useState<string>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    orders[0]?.id ?? null,
  );
  const [sellerNote, setSellerNote] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filtered = orders.filter((o) => (filter === 'all' ? true : o.status === filter));
  const selectedOrder =
    filtered.find((o) => o.id === selectedOrderId) ?? filtered[0] ?? null;

  async function handleDecide(orderId: string, action: 'approve' | 'reject') {
    setProcessingId(orderId);
    setError(null);
    try {
      await api.decideOrder(orderId, action, sellerNote);
      setSellerNote('');
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision failed.');
    } finally {
      setProcessingId(null);
    }
  }

  async function handleGenerateLink(orderId: string) {
    setError(null);
    try {
      const res = await api.createApprovalLink(orderId);
      setGeneratedLink(res.reviewPageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate approval link.');
    }
  }

  async function handleMarkNotified(orderId: string) {
    try {
      await api.markOrderNotified(orderId);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update notification status.');
    }
  }

  async function copyText(key: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  function renderStatusLabel(status: OrderStatus) {
    switch (status) {
      case 'approved':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" /> Approved
          </span>
        );
      case 'pending_approval':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <Clock className="w-3.5 h-3.5" /> Pending Approval
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
            <XCircle className="w-3.5 h-3.5" /> Rejected
          </span>
        );
      case 'draft':
        return <span className="text-xs font-medium text-slate-500">Draft</span>;
      case 'cancelled':
        return <span className="text-xs font-medium text-slate-400">Cancelled</span>;
    }
  }

  function buildWhatsAppUrl(phone: string, text: string): string {
    const digits = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  const pendingCount = orders.filter((o) => o.status === 'pending_approval').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Order Approvals & History
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Stock is re-checked and deducted atomically only when you approve an order.
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-slate-600 tabular-nums">
            Pending Review: <strong className="font-mono text-slate-900">{pendingCount}</strong>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="text-slate-600 tabular-nums">
            Total Orders: <strong className="font-mono text-slate-900">{orders.length}</strong>
          </span>
        </div>
      </div>

      {/* Segmented Filter Control */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {STATUS_FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              filter === item.value
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Orders Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No orders match the selected filter. Confirmed chats from the Sales Desk appear here for approval.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Order</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((order) => {
                    const active = selectedOrder?.id === order.id;
                    return (
                      <tr
                        key={order.id}
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setGeneratedLink(null);
                          setError(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {order.orderCode}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{order.customerName}</div>
                          <div className="text-xs font-mono text-slate-500">{order.customerPhone}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 max-w-[180px] truncate">
                          {order.productName}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {order.quantity}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {order.currency} {order.totalAmount.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {renderStatusLabel(order.status)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Order Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          {!selectedOrder ? (
            <p className="text-sm text-slate-500 text-center py-8">
              Select an order to inspect details, approve, or notify the customer.
            </p>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <p className="text-xs font-mono text-slate-500">{selectedOrder.orderCode}</p>
                  <h2 className="text-base font-semibold text-slate-900 mt-0.5">
                    {selectedOrder.productName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedOrder.customerName} · <span className="font-mono">{selectedOrder.customerPhone}</span>
                  </p>
                </div>
                {renderStatusLabel(selectedOrder.status)}
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">SKU</span>
                  <span className="font-mono text-slate-900">{selectedOrder.productSku}</span>
                </div>
                {Object.entries(selectedOrder.collectedAttributes)
                  .filter(([k]) => k !== 'quantity')
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500 capitalize">{k.replace(/_/g, ' ')}</span>
                      <span className="font-medium text-slate-900">{String(v)}</span>
                    </div>
                  ))}
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Quantity</span>
                  <span className="font-mono tabular-nums text-slate-900">{selectedOrder.quantity}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Unit Price</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedOrder.currency} {selectedOrder.unitPrice.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 text-base font-semibold">
                  <span className="text-slate-900">Total Amount</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedOrder.currency} {selectedOrder.totalAmount.toFixed(2)}
                  </span>
                </div>
              </div>

              {selectedOrder.status === 'pending_approval' && (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Seller Note (Optional, shared with customer)
                    </label>
                    <input
                      type="text"
                      value={sellerNote}
                      onChange={(e) => setSellerNote(e.target.value)}
                      placeholder="e.g. Ready for dispatch tomorrow morning"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={processingId === selectedOrder.id}
                      onClick={() => handleDecide(selectedOrder.id, 'reject')}
                      className="py-2 px-4 text-sm font-semibold text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg whitespace-nowrap"
                    >
                      Reject Order
                    </button>
                    <button
                      type="button"
                      disabled={processingId === selectedOrder.id}
                      onClick={() => handleDecide(selectedOrder.id, 'approve')}
                      className="py-2 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                    >
                      Approve & Deduct
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleGenerateLink(selectedOrder.id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Generate One-Time Approval Link (48h)
                  </button>

                  {generatedLink && (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <p className="text-xs font-mono text-slate-700 break-all">{generatedLink}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => copyText('link', generatedLink)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded"
                        >
                          {copiedKey === 'link' ? 'Copied' : 'Copy Link'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenApprovalToken(generatedLink)}
                          className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded"
                        >
                          Preview Link
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedOrder.customerNotificationText && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      Customer Decision Message
                    </span>
                    <span className="text-xs text-slate-500">
                      {selectedOrder.customerNotified ? 'Notified' : 'Ready to send'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 bg-white p-3 border border-slate-200 rounded-lg whitespace-pre-wrap">
                    {selectedOrder.customerNotificationText}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => copyText('notify', selectedOrder.customerNotificationText!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedKey === 'notify' ? 'Copied' : 'Copy'}
                    </button>
                    <a
                      href={buildWhatsAppUrl(
                        selectedOrder.customerPhone,
                        selectedOrder.customerNotificationText,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      <ExternalLink className="w-3 h-3" /> Send in WhatsApp
                    </a>
                    {!selectedOrder.customerNotified && (
                      <button
                        type="button"
                        onClick={() => handleMarkNotified(selectedOrder.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                      >
                        Mark Sent
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
