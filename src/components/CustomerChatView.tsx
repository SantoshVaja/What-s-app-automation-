import { CheckCircle2, ExternalLink, Package, Send, ShoppingBag } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Order, Product } from '../../shared/types';
import { publicApi, type PublicCatalogResponse } from '../lib/api';

interface CustomerChatViewProps {
  initialProductId: string | null;
  onOpenSellerPortal: () => void;
}

interface LocalChatBubble {
  id: string;
  sender: 'customer' | 'assistant';
  text: string;
  createdAt: string;
}

export function CustomerChatView({
  initialProductId,
  onOpenSellerPortal,
}: CustomerChatViewProps) {
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId || '');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [chatStarted, setChatStarted] = useState(false);

  const [messages, setMessages] = useState<LocalChatBubble[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [collectedAttributes, setCollectedAttributes] = useState<Record<string, string | number>>({});
  const [submittedOrder, setSubmittedOrder] = useState<Order | null>(null);

  useEffect(() => {
    publicApi
      .getCatalog()
      .then((res) => {
        setCatalog(res);
        if (initialProductId && res.products.some((p) => p.id === initialProductId)) {
          setSelectedProductId(initialProductId);
        } else if (res.products.length > 0 && !initialProductId) {
          setSelectedProductId(res.products[0].id);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load store catalog.');
      })
      .finally(() => setLoading(false));
  }, [initialProductId]);

  const activeProduct: Product | null =
    catalog?.products.find((p) => p.id === selectedProductId) ?? null;

  async function sendTurn(text: string, productHint?: string) {
    if (!text.trim() || !customerPhone.trim()) return;
    setSending(true);
    setError(null);

    const customerBubble: LocalChatBubble = {
      id: `c-${Date.now()}`,
      sender: 'customer',
      text: text.trim(),
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, customerBubble]);

    try {
      const res = await publicApi.sendChat({
        customerPhone: customerPhone.trim(),
        customerName: customerName.trim() || 'Customer',
        messageText: text.trim(),
        productHintId: productHint || undefined,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: res.replyText,
          createdAt: new Date().toISOString(),
        },
      ]);
      if (res.selectedProductId) {
        setSelectedProductId(res.selectedProductId);
      }
      setAwaitingConfirmation(res.awaitingConfirmation);
      setCollectedAttributes(res.collectedAttributes);
      if (res.submittedOrder) {
        setSubmittedOrder(res.submittedOrder);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleStartOrderChat(e: FormEvent) {
    e.preventDefault();
    if (!customerPhone.trim() || !customerName.trim()) return;
    setChatStarted(true);
    const intro = activeProduct
      ? `Hi, I saw ${activeProduct.name} (${activeProduct.sku}) on your WhatsApp Status and want to buy it.`
      : 'Hi, I would like to place an order.';
    await sendTurn(intro, activeProduct?.id);
  }

  async function handleSubmitMessage(e: FormEvent) {
    e.preventDefault();
    const txt = inputText.trim();
    if (!txt || sending) return;
    setInputText('');
    await sendTurn(txt);
  }

  // Determine next unanswered choice options to show as quick-tap chips
  const nextUnansweredQuestion = activeProduct?.questionSchema.find(
    (q) => q.required && (collectedAttributes[q.key] === undefined || collectedAttributes[q.key] === ''),
  );

  function buildSellerWhatsAppOrderUrl(order: Order): string {
    const sellerDigits = (catalog?.sellerWhatsAppNumber || '').replace(/[^\d]/g, '');
    const details = Object.entries(order.collectedAttributes)
      .filter(([k]) => k !== 'quantity')
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    const text = `Hi! I just submitted order ${order.orderCode} for ${order.quantity}x ${order.productName}${details ? ` (${details})` : ''} — Total: ${order.currency} ${order.totalAmount.toFixed(2)}. Please confirm when approved.`;
    return sellerDigits
      ? `https://wa.me/${sellerDigits}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-500">
        Loading store...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-emerald-700" />
            <span className="font-display text-lg font-bold text-slate-900">
              {catalog?.storeName || 'StatusDesk Store'}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSellerPortal}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap"
          >
            Seller Login
          </button>
        </div>

        {error && (
          <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Product Selector / Highlight Card */}
        {catalog && catalog.products.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            {!chatStarted && catalog.products.length > 1 && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Select Product from WhatsApp Status
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {catalog.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {p.currency} {p.basePrice.toFixed(2)} ({p.stockQuantity} in stock)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {activeProduct && (
              <div className="flex items-start gap-4">
                <div className="w-20 h-20 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                  {activeProduct.imageUrl ? (
                    <img
                      src={activeProduct.imageUrl}
                      alt={activeProduct.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Package className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">
                    <span className="font-mono">{activeProduct.sku}</span> · {activeProduct.category}
                  </p>
                  <h1 className="text-base font-semibold text-slate-900 mt-0.5">
                    {activeProduct.name}
                  </h1>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                    {activeProduct.description}
                  </p>
                  <p className="text-sm font-mono font-semibold text-emerald-700 mt-1.5 tabular-nums">
                    {activeProduct.currency} {activeProduct.basePrice.toFixed(2)} · {activeProduct.stockQuantity} in stock
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 1: Enter WhatsApp Number & Name or Step 2: Interactive AI Chat */}
        {!chatStarted ? (
          <form
            onSubmit={handleStartOrderChat}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Start Automated Order Chat
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your name and WhatsApp number so the seller can send your order approval update.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Your WhatsApp Number
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="e.g. +919876543210"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={!activeProduct}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors"
            >
              Continue to Order Questions
            </button>
          </form>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span>
                Ordering as <strong className="text-slate-900">{customerName}</strong> ·{' '}
                <span className="font-mono">{customerPhone}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setChatStarted(false);
                  setMessages([]);
                  setSubmittedOrder(null);
                  setAwaitingConfirmation(false);
                  setCollectedAttributes({});
                }}
                className="text-slate-500 hover:text-slate-900 underline"
              >
                New Order
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[420px] overflow-y-auto bg-slate-50/60">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.sender === 'customer' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                      m.sender === 'customer'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-white border border-slate-200 text-slate-900'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
            </div>

            {/* Quick-Tap Option Chips */}
            {!submittedOrder && (
              <div className="px-4 py-3 border-t border-slate-100 bg-white space-y-2">
                {awaitingConfirmation ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => sendTurn('Yes')}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      Yes, Confirm Order
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => sendTurn('No')}
                      className="px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-300 hover:bg-red-50 rounded-lg"
                    >
                      No, Cancel
                    </button>
                  </div>
                ) : nextUnansweredQuestion?.type === 'choice' &&
                  nextUnansweredQuestion.options &&
                  nextUnansweredQuestion.options.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {nextUnansweredQuestion.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        disabled={sending}
                        onClick={() => sendTurn(opt)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 rounded-lg transition-colors"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                ) : null}

                <form onSubmit={handleSubmitMessage} className="flex gap-2">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Type your answer..."
                    className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <button
                    type="submit"
                    disabled={sending || !inputText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                </form>
              </div>
            )}

            {submittedOrder && (
              <div className="p-5 bg-emerald-50 border-t border-emerald-200 space-y-3">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Order {submittedOrder.orderCode} Submitted for Seller Approval
                </div>
                <p className="text-xs text-emerald-800">
                  Your order has been sent to the seller. Tap below to notify the seller directly on WhatsApp as well.
                </p>
                <a
                  href={buildSellerWhatsAppOrderUrl(submittedOrder)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Notify Seller on WhatsApp
                </a>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
