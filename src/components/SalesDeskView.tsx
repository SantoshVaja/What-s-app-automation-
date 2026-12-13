import {
  Check,
  Copy,
  ExternalLink,
  MessageSquarePlus,
  RotateCcw,
  Send,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { Order, Product } from '../../shared/types';
import { api, type ConversationWithMessages } from '../lib/api';

interface SalesDeskViewProps {
  products: Product[];
  conversations: ConversationWithMessages[];
  onDataChanged: () => Promise<void>;
  onNavigateToOrders: () => void;
  onOpenApprovalToken: (tokenUrl: string) => void;
}

export function SalesDeskView({
  products,
  conversations,
  onDataChanged,
  onNavigateToOrders,
  onOpenApprovalToken,
}: SalesDeskViewProps) {
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    conversations[0]?.id ?? null,
  );
  const [customerPhone, setCustomerPhone] = useState('+15550101');
  const [customerName, setCustomerName] = useState('Maya Lin');
  const [channel, setChannel] = useState<'manual_assisted' | 'simulator'>('manual_assisted');
  const [messageText, setMessageText] = useState('');
  const [productHintId, setProductHintId] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [latestDraftOrder, setLatestDraftOrder] = useState<Order | null>(null);
  const [latestApprovalUrl, setLatestApprovalUrl] = useState<string | null>(null);
  const [lastAiProvider, setLastAiProvider] = useState<string | null>(null);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);

  const selectedConv =
    conversations.find((c) => c.id === selectedConvId) ?? conversations[0] ?? null;

  useEffect(() => {
    if (selectedConv && selectedConv.id !== selectedConvId) {
      setSelectedConvId(selectedConv.id);
    }
  }, [conversations, selectedConv, selectedConvId]);

  function selectThread(conv: ConversationWithMessages) {
    setSelectedConvId(conv.id);
    setCustomerPhone(conv.customerPhone);
    setCustomerName(conv.customerName);
    setChannel(conv.channel === 'simulator' ? 'simulator' : 'manual_assisted');
    setProductHintId('');
    setError(null);
  }

  function startPresetCustomer(phone: string, name: string, hintProductId?: string) {
    setCustomerPhone(phone);
    setCustomerName(name);
    setChannel('simulator');
    setProductHintId(hintProductId || '');
    const existing = conversations.find((c) => c.customerPhone === phone);
    if (existing) {
      setSelectedConvId(existing.id);
    } else {
      setSelectedConvId(null);
    }
    setMessageText('Hi, I saw this on your WhatsApp Status and want to buy it.');
    setError(null);
  }

  async function handleSendTurn(e?: FormEvent) {
    e?.preventDefault();
    const trimmed = messageText.trim();
    if (!trimmed || !customerPhone.trim()) return;

    setSending(true);
    setError(null);
    try {
      const res = await api.simulateTurn({
        customerPhone: customerPhone.trim(),
        customerName: customerName.trim() || 'Customer',
        messageText: trimmed,
        channel,
        productHintId: productHintId || undefined,
      });
      setMessageText('');
      setProductHintId('');
      setSelectedConvId(res.conversation.id);
      setLatestDraftOrder(res.draftOrder);
      setLatestApprovalUrl(res.reviewPageUrl);
      setLastAiProvider(res.aiProviderUsed);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process message.');
    } finally {
      setSending(false);
    }
  }

  async function handleResetThread(id: string) {
    setError(null);
    try {
      await api.resetConversation(id);
      setLatestDraftOrder(null);
      setLatestApprovalUrl(null);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset conversation.');
    }
  }

  async function handleCopyReply(msgId: string, body: string) {
    await navigator.clipboard.writeText(body);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 2000);
  }

  async function handleMarkSent(msgId: string) {
    try {
      await api.markMessageSent(msgId);
      await onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark reply sent.');
    }
  }

  function handleCreateCustomThread(e: FormEvent) {
    e.preventDefault();
    if (!customerPhone.trim()) return;
    setSelectedConvId(null);
    setShowNewCustomerForm(false);
  }

  function buildWhatsAppLink(phone: string, text: string): string {
    const digits = phone.replace(/[^\d]/g, '');
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  }

  const activeProducts = products.filter((p) => p.active);

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            Sales Desk & Multi-Customer Simulator
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Paste customer messages from your personal WhatsApp for instant AI replies, or test concurrent buyers side by side.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => startPresetCustomer('+15550101', 'Maya Lin', activeProducts[0]?.id)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            Test Buyer 1 (Maya)
          </button>
          <button
            type="button"
            onClick={() => startPresetCustomer('+15550202', 'Daniel Cho', activeProducts[1]?.id)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            Test Buyer 2 (Daniel)
          </button>
          <button
            type="button"
            onClick={() => setShowNewCustomerForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            New Customer
          </button>
        </div>
      </div>

      {showNewCustomerForm && (
        <form
          onSubmit={handleCreateCustomThread}
          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-end gap-3"
        >
          <div className="w-full sm:w-56">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Customer WhatsApp Number
            </label>
            <input
              type="text"
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+15550303"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div className="w-full sm:w-56">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Customer Name
            </label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Alex Rivera"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="w-full sm:w-48">
            <label className="block text-xs font-medium text-slate-600 mb-1">Mode</label>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value as 'manual_assisted' | 'simulator')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="manual_assisted">Manual-Assisted</option>
              <option value="simulator">Simulator Test</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
          >
            Start Thread
          </button>
        </form>
      )}

      {/* Main 3-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Customer Threads List */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[540px]">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">Active Conversations</span>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {conversations.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">
                <MessageSquarePlus className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                No customer chats yet. Click a test buyer above or send a customer message.
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = selectedConv?.id === conv.id;
                const lastMsg = conv.messages[conv.messages.length - 1];
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => selectThread(conv)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {conv.customerName}
                      </span>
                      <span className="text-xs text-slate-500 shrink-0">
                        {conv.channel === 'manual_assisted' ? 'Manual' : conv.channel === 'whatsapp_cloud' ? 'Cloud API' : 'Sim'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                      {conv.customerPhone}
                    </p>
                    <p className="text-xs text-slate-600 mt-1.5 line-clamp-1">
                      {lastMsg ? lastMsg.body : 'Ready for message'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center: Live Chat Stream & Composer */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[540px]">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 truncate">
                <span>{selectedConv ? selectedConv.customerName : customerName}</span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono text-xs font-normal text-slate-500">
                  {selectedConv ? selectedConv.customerPhone : customerPhone}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedConv?.selectedProductName
                  ? `Product: ${selectedConv.selectedProductName}`
                  : 'Waiting to identify product'}
                {lastAiProvider ? ` · Engine: ${lastAiProvider}` : ''}
              </p>
            </div>
            {selectedConv && (
              <button
                type="button"
                onClick={() => handleResetThread(selectedConv.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px] bg-slate-50/50">
            {!selectedConv || selectedConv.messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 text-slate-500 text-sm">
                <p className="font-medium text-slate-700 mb-1">
                  Ready for {customerName} ({customerPhone})
                </p>
                <p className="max-w-sm text-xs text-slate-500">
                  Select a WhatsApp Status product below or type the customer&apos;s message to generate an accurate, stock-verified reply.
                </p>
              </div>
            ) : (
              selectedConv.messages.map((msg) => {
                const isCustomer = msg.direction === 'inbound';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                        isCustomer
                          ? 'bg-white border border-slate-200 text-slate-900'
                          : 'bg-emerald-700 text-white'
                      }`}
                    >
                      {msg.body}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-slate-500">
                      <span>
                        {isCustomer
                          ? 'Customer'
                          : msg.senderRole === 'seller_sent'
                            ? 'Sent by Seller'
                            : 'AI Prepared Reply'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {!isCustomer && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCopyReply(msg.id, msg.body)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium ml-1"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-700" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copy Reply
                              </>
                            )}
                          </button>
                          <a
                            href={buildWhatsAppLink(
                              selectedConv.customerPhone,
                              msg.body,
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 font-medium"
                          >
                            <ExternalLink className="w-3 h-3" /> Send in WhatsApp
                          </a>
                          {msg.deliveryStatus === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleMarkSent(msg.id)}
                              className="text-slate-600 hover:text-slate-900 underline"
                            >
                              Mark Sent
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Composer */}
          <form onSubmit={handleSendTurn} className="p-4 border-t border-slate-200 space-y-3 bg-white rounded-b-xl">
            {error && (
              <div className="p-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={productHintId}
                onChange={(e) => setProductHintId(e.target.value)}
                aria-label="WhatsApp Status Product Reference"
                className="text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-50 text-slate-700"
              >
                <option value="">Auto-detect product from message</option>
                {activeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    Status Reply: {p.name} ({p.currency} {p.basePrice.toFixed(2)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setMessageText('Yes')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                Quick: Yes
              </button>
              <button
                type="button"
                onClick={() => setMessageText('No')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                Quick: No
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="Paste customer's WhatsApp message or type test reply..."
                className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={sending || !messageText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                {sending ? 'Processing' : 'Send'}
              </button>
            </div>
          </form>
        </div>

        {/* Right: Live Session State & Order Preview */}
        <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Collected Order State</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Isolated per customer phone and channel.
              </p>
            </div>

            {selectedConv ? (
              <div className="space-y-3 text-sm">
                <div className="py-2 border-b border-slate-100 flex justify-between gap-2">
                  <span className="text-slate-500">Status</span>
                  <span className="font-medium text-slate-900 capitalize">
                    {selectedConv.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="py-2 border-b border-slate-100 flex justify-between gap-2">
                  <span className="text-slate-500">Product</span>
                  <span className="font-medium text-slate-900 text-right">
                    {selectedConv.selectedProductName || 'Not selected'}
                  </span>
                </div>
                <div className="py-2 border-b border-slate-100 flex justify-between gap-2">
                  <span className="text-slate-500">Awaiting Yes/No</span>
                  <span className="font-mono text-slate-900">
                    {selectedConv.awaitingConfirmation ? 'Yes' : 'No'}
                  </span>
                </div>

                {Object.keys(selectedConv.collectedAttributes).length > 0 && (
                  <div className="pt-1 space-y-2">
                    <p className="text-xs font-medium text-slate-500">Captured Details</p>
                    {Object.entries(selectedConv.collectedAttributes).map(([k, v]) => (
                      <div key={k} className="flex justify-between text-xs py-1 border-b border-slate-100">
                        <span className="text-slate-500 capitalize">{k.replace(/_/g, ' ')}</span>
                        <span className="font-medium text-slate-900">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {latestDraftOrder && latestDraftOrder.conversationId === selectedConv.id && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <p className="text-xs font-semibold text-slate-900">
                      Draft {latestDraftOrder.orderCode}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      Total: {latestDraftOrder.currency} {latestDraftOrder.totalAmount.toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-500">Stock is not deducted until approved.</p>
                  </div>
                )}

                {latestApprovalUrl && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
                    <p className="text-xs font-semibold text-emerald-900">
                      Order Submitted for Approval
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenApprovalToken(latestApprovalUrl)}
                      className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                    >
                      Open 1-Time Approval Link
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Send a message to initialize this customer&apos;s isolated session.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onNavigateToOrders}
            className="w-full py-2 px-3 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            Review Pending Orders Queue
          </button>
        </div>
      </div>
    </div>
  );
}
