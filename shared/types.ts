export const ORDER_STATUS = {
  DRAFT: 'draft',
  PENDING_APPROVAL: 'pending_approval',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
} as const;

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS];

export const WHATSAPP_MODE = {
  MANUAL_ASSISTED: 'manual_assisted',
  CLOUD_API: 'cloud_api',
} as const;

export type WhatsAppMode = (typeof WHATSAPP_MODE)[keyof typeof WHATSAPP_MODE];

export type QuestionType = 'choice' | 'text' | 'number';

export interface ProductQuestion {
  key: string;
  label: string;
  prompt: string;
  type: QuestionType;
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  skuSuffix: string;
  attributes: Record<string, string>;
  priceDelta: number;
  stock: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  description: string;
  basePrice: number;
  currency: string;
  stockQuantity: number;
  imageUrl: string;
  variants: ProductVariant[];
  questionSchema: ProductQuestion[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  customerPhone: string;
  customerName: string;
  channel: 'whatsapp_cloud' | 'manual_assisted' | 'simulator';
  status: 'active' | 'awaiting_approval' | 'completed';
  selectedProductId: string | null;
  collectedAttributes: Record<string, string | number>;
  awaitingConfirmation: boolean;
  activeDraftOrderId: string | null;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  direction: 'inbound' | 'outbound';
  senderRole: 'customer' | 'ai_draft' | 'seller_sent' | 'system';
  body: string;
  externalMessageId: string | null;
  deliveryStatus: 'draft' | 'sent' | 'delivered' | 'failed';
  createdAt: string;
}

export interface Order {
  id: string;
  orderCode: string;
  conversationId: string;
  customerPhone: string;
  customerName: string;
  productId: string;
  productName: string;
  productSku: string;
  selectedVariantId: string | null;
  selectedVariantLabel: string | null;
  collectedAttributes: Record<string, string | number>;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  currency: string;
  status: OrderStatus;
  sellerNote: string | null;
  customerNotificationText: string | null;
  customerNotified: boolean;
  approvalTokenExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
}

export interface ApprovalTokenRecord {
  id: string;
  orderId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  decidedAction: 'approved' | 'rejected' | null;
  createdAt: string;
}

export interface ProcessedWebhook {
  messageId: string;
  source: string;
  receivedAt: string;
}

export interface SellerSettings {
  storeName: string;
  defaultCurrency: string;
  whatsappMode: WhatsAppMode;
  sellerWhatsAppNumber: string;
  n8nOrderWebhookUrl: string;
  n8nDecisionWebhookUrl: string;
  autoNotifySeller: boolean;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  eventType: string;
  actor: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface IntegrationStatus {
  aiProvider: 'openai' | 'gemini' | 'deterministic';
  openaiConfigured: boolean;
  geminiConfigured: boolean;
  whatsappCloudConfigured: boolean;
  whatsappWebhookSecretConfigured: boolean;
  n8nOrderWebhookConfigured: boolean;
  n8nDecisionWebhookConfigured: boolean;
  postgresUrlConfigured: boolean;
  adminPasswordEnvConfigured: boolean;
}
