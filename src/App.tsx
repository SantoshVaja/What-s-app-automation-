import { useCallback, useEffect, useState } from 'react';
import type { IntegrationStatus, Order, Product, SellerSettings } from '../shared/types';
import { ApprovalTokenView } from './components/ApprovalTokenView';
import { AuthGate } from './components/AuthGate';
import { CatalogView } from './components/CatalogView';
import { CustomerChatView } from './components/CustomerChatView';
import { IntegrationsView } from './components/IntegrationsView';
import { OrdersView } from './components/OrdersView';
import { SalesDeskView } from './components/SalesDeskView';
import { api, setAuthToken, type ConversationWithMessages } from './lib/api';

type ActiveTab = 'sales' | 'orders' | 'catalog' | 'integrations';

export default function App() {
  const [approveToken, setApproveToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('approveToken');
  });
  const [customerChatProductId, setCustomerChatProductId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('chat');
  });
  const [customerShopMode, setCustomerShopMode] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('chat') || params.has('shop');
  });

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [setupRequired, setSetupRequired] = useState(false);
  const [envOverrideActive, setEnvOverrideActive] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('sales');
  const [loadingData, setLoadingData] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [conversations, setConversations] = useState<ConversationWithMessages[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState<SellerSettings | null>(null);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setSetupRequired(res.setupRequired);
        setEnvOverrideActive(res.envOverrideActive);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const refreshAll = useCallback(async () => {
    setLoadingData(true);
    try {
      const [prodRes, convRes, ordRes, setRes, statusRes] = await Promise.all([
        api.getProducts(),
        api.getConversations(),
        api.getOrders('all'),
        api.getSettings(),
        api.getIntegrationsStatus(),
      ]);
      setProducts(prodRes.products);
      setConversations(convRes.conversations);
      setOrders(ordRes.orders);
      setSettings(setRes);
      setIntegrationStatus(statusRes);
    } catch {
      setAuthenticated(false);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated && !approveToken) {
      refreshAll();
    }
  }, [authenticated, approveToken, refreshAll]);

  function openApprovalUrl(url: string) {
    try {
      const parsed = new URL(url, window.location.origin);
      const token = parsed.searchParams.get('approveToken');
      if (token) {
        setApproveToken(token);
        window.history.pushState({}, '', `/?approveToken=${encodeURIComponent(token)}`);
      }
    } catch {
      // ignore invalid url
    }
  }

  function exitApprovalView() {
    setApproveToken(null);
    window.history.pushState({}, '', '/');
    if (authenticated) {
      refreshAll();
    }
  }

  function handleSignOut() {
    setAuthToken(null);
    setAuthenticated(false);
  }

  if (approveToken) {
    return <ApprovalTokenView token={approveToken} onBackToDashboard={exitApprovalView} />;
  }

  if (customerShopMode) {
    return (
      <CustomerChatView
        initialProductId={customerChatProductId}
        onOpenSellerPortal={() => {
          setCustomerShopMode(false);
          setCustomerChatProductId(null);
          window.history.pushState({}, '', '/');
        }}
      />
    );
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Loading StatusDesk...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <AuthGate
        setupRequired={setupRequired}
        envOverrideActive={envOverrideActive}
        onAuthenticated={() => {
          setSetupRequired(false);
          setAuthenticated(true);
        }}
      />
    );
  }

  const pendingOrderCount = orders.filter((o) => o.status === 'pending_approval').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            StatusDesk
          </button>

          <nav className="flex items-center gap-6 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('sales')}
              className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'sales'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Sales Desk
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'orders'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Orders{pendingOrderCount > 0 ? ` (${pendingOrderCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'catalog'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('integrations')}
              className={`py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'integrations'
                  ? 'border-emerald-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Integrations
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6 py-8">
        {loadingData && products.length === 0 ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-24 bg-white border border-slate-200 rounded-xl" />
            <div className="h-96 bg-white border border-slate-200 rounded-xl" />
          </div>
        ) : (
          <>
            {activeTab === 'sales' && (
              <SalesDeskView
                products={products}
                conversations={conversations}
                onDataChanged={refreshAll}
                onNavigateToOrders={() => setActiveTab('orders')}
                onOpenApprovalToken={openApprovalUrl}
              />
            )}
            {activeTab === 'orders' && (
              <OrdersView
                orders={orders}
                onDataChanged={refreshAll}
                onOpenApprovalToken={openApprovalUrl}
              />
            )}
            {activeTab === 'catalog' && (
              <CatalogView
                products={products}
                sellerWhatsAppNumber={settings?.sellerWhatsAppNumber || ''}
                onDataChanged={refreshAll}
              />
            )}
            {activeTab === 'integrations' && settings && integrationStatus && (
              <IntegrationsView
                settings={settings}
                status={integrationStatus}
                onDataChanged={refreshAll}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
