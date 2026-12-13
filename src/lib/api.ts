import type {
  AuditLog,
  ChatMessage,
  Conversation,
  IntegrationStatus,
  Order,
  Product,
  SellerSettings,
} from '../../shared/types';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const resp = await fetch(url, { ...options, headers });
  const contentType = resp.headers.get('content-type') || '';

  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    if (contentType.includes('application/json')) {
      const data = (await resp.json().catch(() => ({}))) as { error?: string };
      if (data.error) message = data.error;
    }
    if (resp.status === 401) {
      inMemoryAuthToken = null;
    }
    throw new ApiError(message, resp.status);
  }

  if (contentType.includes('application/json')) {
    return (await resp.json()) as T;
  }
  return (await resp.text()) as unknown as T;
}

export interface ConversationWithMessages extends Conversation {
  messages: ChatMessage[];
  selectedProductName: string | null;
}

export interface PublicCatalogResponse {
  storeName: string;
  sellerWhatsAppNumber: string;
  products: Product[];
}

export const publicApi = {
  getCatalog: () => request<PublicCatalogResponse>('/api/public/catalog'),
  sendChat: (payload: {
    customerPhone: string;
    customerName: string;
    messageText: string;
    productHintId?: string;
  }) =>
    request<{
      replyText: string;
      selectedProductId: string | null;
      awaitingConfirmation: boolean;
      collectedAttributes: Record<string, string | number>;
      draftOrder: Order | null;
      submittedOrder: Order | null;
    }>('/api/public/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export const api = {
  getAuthStatus: () =>
    request<{ setupRequired: boolean; envOverrideActive: boolean }>('/api/auth/status'),
  setupAdmin: (password: string) =>
    request<{ token: string; expiresAt: string }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  login: (password: string) =>
    request<{ token: string; expiresAt: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  getApprovalByToken: (token: string) =>
    request<{
      order: Order;
      tokenStatus: 'valid' | 'used' | 'expired';
      availableStock: number;
    }>(`/api/approvals/${encodeURIComponent(token)}`),
  decideByToken: (token: string, action: 'approve' | 'reject', sellerNote?: string) =>
    request<{ order: Order }>(`/api/approvals/${encodeURIComponent(token)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ action, sellerNote }),
    }),

  getIntegrationsStatus: () => request<IntegrationStatus>('/api/integrations/status'),
  testWhatsAppCloud: (toPhone: string, text?: string) =>
    request<{ sent: boolean; externalMessageId?: string }>('/api/integrations/test-whatsapp', {
      method: 'POST',
      body: JSON.stringify({ toPhone, text }),
    }),
  getSettings: () => request<SellerSettings>('/api/settings'),
  updateSettings: (updates: Partial<SellerSettings>) =>
    request<SellerSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  getProducts: () => request<{ products: Product[] }>('/api/products'),
  createProduct: (payload: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>) =>
    request<{ product: Product }>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProduct: (id: string, payload: Partial<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>) =>
    request<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteProduct: (id: string) =>
    request<{ deleted: boolean }>(`/api/products/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  importProducts: (payload: { format: 'csv' | 'xlsx'; csvText?: string; contentBase64?: string }) =>
    request<{
      created: number;
      updated: number;
      errors: Array<{ row: number; error: string }>;
      products: Product[];
    }>('/api/products/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getConversations: () =>
    request<{ conversations: ConversationWithMessages[] }>('/api/conversations'),
  simulateTurn: (payload: {
    customerPhone: string;
    customerName?: string;
    messageText: string;
    channel: 'manual_assisted' | 'simulator';
    productHintId?: string;
    externalMessageId?: string;
  }) =>
    request<{
      duplicate: boolean;
      conversation: Conversation;
      inboundMessage: ChatMessage;
      outboundMessage: ChatMessage;
      draftOrder: Order | null;
      submittedOrder: Order | null;
      reviewPageUrl: string | null;
      aiProviderUsed: 'openai' | 'gemini' | 'deterministic';
    }>('/api/conversations/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetConversation: (id: string) =>
    request<{ conversation: Conversation }>(`/api/conversations/${encodeURIComponent(id)}/reset`, {
      method: 'POST',
    }),
  markMessageSent: (id: string) =>
    request<{ message: ChatMessage }>(`/api/messages/${encodeURIComponent(id)}/mark-sent`, {
      method: 'POST',
    }),

  getOrders: (status = 'all') =>
    request<{ orders: Order[] }>(`/api/orders?status=${encodeURIComponent(status)}`),
  decideOrder: (id: string, action: 'approve' | 'reject', sellerNote?: string) =>
    request<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ action, sellerNote }),
    }),
  createApprovalLink: (id: string) =>
    request<{ reviewPageUrl: string; apiApproveEndpoint: string; expiresAt: string }>(
      `/api/orders/${encodeURIComponent(id)}/approval-link`,
      { method: 'POST' },
    ),
  markOrderNotified: (id: string) =>
    request<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}/mark-notified`, {
      method: 'POST',
    }),
  getAuditLogs: () => request<{ logs: AuditLog[] }>('/api/audit-logs'),

  async downloadAuthenticatedFile(url: string, filename: string): Promise<void> {
    const headers = new Headers();
    if (inMemoryAuthToken) {
      headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
    }
    const resp = await fetch(url, { headers });
    if (!resp.ok) {
      throw new ApiError('Failed to download file.', resp.status);
    }
    const blob = await resp.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  },
};
