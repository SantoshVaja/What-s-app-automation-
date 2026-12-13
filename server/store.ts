import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ApprovalTokenRecord,
  AuditLog,
  ChatMessage,
  Conversation,
  Order,
  ProcessedWebhook,
  Product,
  ProductVariant,
  SellerSettings,
} from '../shared/types.ts';
import { ORDER_STATUS, WHATSAPP_MODE } from '../shared/types.ts';

export class ConflictError extends Error {
  statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class NotFoundError extends Error {
  statusCode = 404;
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

interface StoreData {
  products: Product[];
  conversations: Conversation[];
  messages: ChatMessage[];
  orders: Order[];
  approvalTokens: ApprovalTokenRecord[];
  processedWebhooks: ProcessedWebhook[];
  settings: SellerSettings;
  adminPasswordHash: string | null;
  auditLogs: AuditLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function nowIso(): string {
  return new Date().toISOString();
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function createSeedData(): StoreData {
  const ts = nowIso();
  const products: Product[] = [
    {
      id: 'prod-kettle-01',
      sku: 'HOME-KTL-01',
      name: 'Artisan Gooseneck Kettle',
      category: 'Kitchen & Home',
      description: 'Precision electric gooseneck kettle with variable temperature hold for pour-over coffee and tea.',
      basePrice: 89.0,
      currency: 'USD',
      stockQuantity: 18,
      imageUrl: '/src/assets/images/kettle_product_photo_1797146657738.jpg',
      variants: [
        {
          id: 'var-ktl-blk-800',
          label: 'Matte Black · 0.8L',
          skuSuffix: 'BLK-08',
          attributes: { Colour: 'Matte Black', Capacity: '0.8L' },
          priceDelta: 0,
          stock: 10,
        },
        {
          id: 'var-ktl-blk-1000',
          label: 'Matte Black · 1.0L',
          skuSuffix: 'BLK-10',
          attributes: { Colour: 'Matte Black', Capacity: '1.0L' },
          priceDelta: 12,
          stock: 5,
        },
        {
          id: 'var-ktl-wht-800',
          label: 'Warm White · 0.8L',
          skuSuffix: 'WHT-08',
          attributes: { Colour: 'Warm White', Capacity: '0.8L' },
          priceDelta: 0,
          stock: 3,
        },
      ],
      questionSchema: [
        {
          key: 'colour',
          label: 'Colour',
          prompt: 'Which finish colour would you like?',
          type: 'choice',
          required: true,
          options: ['Matte Black', 'Warm White'],
        },
        {
          key: 'capacity',
          label: 'Capacity',
          prompt: 'Which kettle capacity do you prefer?',
          type: 'choice',
          required: true,
          options: ['0.8L', '1.0L'],
        },
        {
          key: 'plug_type',
          label: 'Plug Type',
          prompt: 'Which power plug region do you need?',
          type: 'choice',
          required: true,
          options: ['US (110V)', 'UK/SG (230V)', 'EU (230V)'],
        },
        {
          key: 'quantity',
          label: 'Quantity',
          prompt: 'How many units would you like to order?',
          type: 'number',
          required: true,
          min: 1,
          max: 10,
        },
      ],
      active: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'prod-audio-02',
      sku: 'TECH-AUD-02',
      name: 'Studio ANC Wireless Headphones',
      category: 'Electronics',
      description: 'Active noise-cancelling over-ear headphones with 42-hour battery life and multipoint Bluetooth.',
      basePrice: 149.0,
      currency: 'USD',
      stockQuantity: 14,
      imageUrl: '/src/assets/images/headphones_product_photo_1797146658214.jpg',
      variants: [
        {
          id: 'var-aud-slv-std',
          label: 'Brushed Silver · Standard',
          skuSuffix: 'SLV-STD',
          attributes: { Colour: 'Brushed Silver', Model: 'Standard' },
          priceDelta: 0,
          stock: 8,
        },
        {
          id: 'var-aud-obs-pro',
          label: 'Obsidian · Pro DAC',
          skuSuffix: 'OBS-PRO',
          attributes: { Colour: 'Obsidian', Model: 'Pro DAC' },
          priceDelta: 30,
          stock: 6,
        },
      ],
      questionSchema: [
        {
          key: 'colour',
          label: 'Colour',
          prompt: 'Which colour finish would you like?',
          type: 'choice',
          required: true,
          options: ['Brushed Silver', 'Obsidian'],
        },
        {
          key: 'model',
          label: 'Model',
          prompt: 'Do you want the Standard edition or Pro DAC edition?',
          type: 'choice',
          required: true,
          options: ['Standard', 'Pro DAC'],
        },
        {
          key: 'warranty',
          label: 'Warranty',
          prompt: 'Would you like Standard 1-Year or Extended 2-Year coverage?',
          type: 'choice',
          required: true,
          options: ['1-Year Included', '2-Year Extended'],
        },
        {
          key: 'quantity',
          label: 'Quantity',
          prompt: 'How many pairs would you like?',
          type: 'number',
          required: true,
          min: 1,
          max: 5,
        },
      ],
      active: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'prod-gift-03',
      sku: 'GIFT-HMP-03',
      name: 'Field & Coast Coffee Gift Hamper',
      category: 'Gifting & Custom',
      description: 'Curated gift box with single-origin whole bean coffee, speckled ceramic mug, and botanical soy candle.',
      basePrice: 64.0,
      currency: 'USD',
      stockQuantity: 25,
      imageUrl: '/src/assets/images/gift_hamper_photo_1797146659163.jpg',
      variants: [],
      questionSchema: [
        {
          key: 'ribbon_colour',
          label: 'Ribbon Colour',
          prompt: 'Which satin ribbon colour should we wrap the hamper with?',
          type: 'choice',
          required: true,
          options: ['Sage Green', 'Champagne Gold', 'Charcoal'],
        },
        {
          key: 'grind_type',
          label: 'Coffee Grind',
          prompt: 'How should the coffee beans be prepared?',
          type: 'choice',
          required: true,
          options: ['Whole Bean', 'Pour-Over Grind', 'Espresso Grind'],
        },
        {
          key: 'gift_note',
          label: 'Gift Card Note',
          prompt: 'What personal message should we handwrite on the gift tag? (Reply "None" if blank)',
          type: 'text',
          required: true,
        },
        {
          key: 'quantity',
          label: 'Quantity',
          prompt: 'How many gift hampers would you like to order?',
          type: 'number',
          required: true,
          min: 1,
          max: 25,
        },
      ],
      active: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'prod-linen-04',
      sku: 'APP-LIN-04',
      name: 'Organic Relaxed Linen Shirt',
      category: 'Apparel',
      description: 'Breathable 100% European flax linen button-down shirt pre-washed for softness.',
      basePrice: 58.0,
      currency: 'USD',
      stockQuantity: 22,
      imageUrl: '/src/assets/images/linen_apparel_photo_1797146659942.jpg',
      variants: [],
      questionSchema: [
        {
          key: 'colour',
          label: 'Colour',
          prompt: 'Which colour would you like?',
          type: 'choice',
          required: true,
          options: ['Natural Oatmeal', 'Charcoal'],
        },
        {
          key: 'size',
          label: 'Size',
          prompt: 'What size do you need?',
          type: 'choice',
          required: true,
          options: ['Small', 'Medium', 'Large', 'XL'],
        },
        {
          key: 'quantity',
          label: 'Quantity',
          prompt: 'How many would you like?',
          type: 'number',
          required: true,
          min: 1,
          max: 15,
        },
      ],
      active: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  return {
    products,
    conversations: [],
    messages: [],
    orders: [],
    approvalTokens: [],
    processedWebhooks: [],
    settings: {
      storeName: 'StatusDesk Store',
      defaultCurrency: 'USD',
      whatsappMode:
        process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
        process.env.WHATSAPP_APP_SECRET?.trim() &&
        process.env.WHATSAPP_VERIFY_TOKEN?.trim()
          ? WHATSAPP_MODE.CLOUD_API
          : WHATSAPP_MODE.MANUAL_ASSISTED,
      sellerWhatsAppNumber: process.env.SELLER_WHATSAPP_NUMBER || '',
      n8nOrderWebhookUrl: process.env.N8N_ORDER_WEBHOOK_URL || '',
      n8nDecisionWebhookUrl: process.env.N8N_DECISION_WEBHOOK_URL || '',
      autoNotifySeller: true,
      updatedAt: ts,
    },
    adminPasswordHash: null,
    auditLogs: [],
  };
}

let lockChain: Promise<unknown> = Promise.resolve();
let memoryCache: StoreData | null = null;

async function readStoreFile(): Promise<StoreData> {
  if (memoryCache) {
    return memoryCache;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as StoreData;
    memoryCache = parsed;
    return parsed;
  } catch {
    const seeded = createSeedData();
    await writeStoreFile(seeded);
    return seeded;
  }
}

async function writeStoreFile(data: StoreData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${STORE_PATH}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf-8');
  await fs.rename(tempPath, STORE_PATH);
  memoryCache = data;
}

export async function withStoreTransaction<T>(
  fn: (store: StoreData) => Promise<{ result: T; mutate?: boolean }> | { result: T; mutate?: boolean },
): Promise<T> {
  const next = lockChain.then(async () => {
    const store = await readStoreFile();
    const { result, mutate } = await fn(store);
    if (mutate) {
      await writeStoreFile(store);
    }
    return result;
  });
  lockChain = next.catch(() => undefined);
  return next;
}

export async function readStore<T>(fn: (store: StoreData) => T): Promise<T> {
  return withStoreTransaction((store) => ({ result: fn(store), mutate: false }));
}

export function addAuditLog(
  store: StoreData,
  eventType: string,
  actor: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown> = {},
): void {
  store.auditLogs.unshift({
    id: `aud-${crypto.randomUUID()}`,
    eventType,
    actor,
    entityType,
    entityId,
    details,
    createdAt: nowIso(),
  });
  if (store.auditLogs.length > 500) {
    store.auditLogs.length = 500;
  }
}

export function findMatchingVariant(
  product: Product,
  attributes: Record<string, string | number>,
): ProductVariant | null {
  if (!product.variants || product.variants.length === 0) {
    return null;
  }
  const normalizedEntries = Object.entries(attributes).map(([k, v]) => [
    k.toLowerCase(),
    String(v).trim().toLowerCase(),
  ]);

  let bestMatch: ProductVariant | null = null;
  let bestScore = 0;

  for (const variant of product.variants) {
    const variantAttrs = Object.entries(variant.attributes);
    if (variantAttrs.length === 0) continue;
    let allMatched = true;
    let matchedCount = 0;
    for (const [vk, vv] of variantAttrs) {
      const targetKey = vk.toLowerCase();
      const targetVal = vv.trim().toLowerCase();
      const found = normalizedEntries.find(
        ([ak, av]) => (ak === targetKey || ak.includes(targetKey) || targetKey.includes(ak)) && av === targetVal,
      );
      if (found) {
        matchedCount += 1;
      } else {
        allMatched = false;
      }
    }
    if (allMatched && matchedCount > bestScore) {
      bestMatch = variant;
      bestScore = matchedCount;
    }
  }
  return bestMatch;
}

export function getAvailableStock(
  product: Product,
  attributes: Record<string, string | number>,
): { stock: number; variant: ProductVariant | null } {
  const variant = findMatchingVariant(product, attributes);
  if (variant) {
    return { stock: variant.stock, variant };
  }
  return { stock: product.stockQuantity, variant: null };
}

export function computeUnitPrice(
  product: Product,
  attributes: Record<string, string | number>,
): { unitPrice: number; variant: ProductVariant | null } {
  const variant = findMatchingVariant(product, attributes);
  const delta = variant ? variant.priceDelta : 0;
  return {
    unitPrice: Number((product.basePrice + delta).toFixed(2)),
    variant,
  };
}

export async function listProducts(includeInactive = true): Promise<Product[]> {
  return readStore((store) =>
    store.products
      .filter((p) => (includeInactive ? true : p.active))
      .map((p) => structuredClone(p)),
  );
}

export async function getProductById(id: string): Promise<Product | null> {
  return readStore((store) => {
    const p = store.products.find((item) => item.id === id);
    return p ? structuredClone(p) : null;
  });
}

export async function createProduct(
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  actor = 'seller',
): Promise<Product> {
  return withStoreTransaction((store) => {
    const duplicateSku = store.products.find(
      (p) => p.sku.toLowerCase() === input.sku.trim().toLowerCase(),
    );
    if (duplicateSku) {
      throw new ConflictError(`A product with SKU "${input.sku}" already exists.`);
    }
    const ts = nowIso();
    const created: Product = {
      ...input,
      id: `prod-${crypto.randomUUID().slice(0, 8)}`,
      sku: input.sku.trim(),
      name: input.name.trim(),
      createdAt: ts,
      updatedAt: ts,
    };
    store.products.unshift(created);
    addAuditLog(store, 'product.created', actor, 'product', created.id, { sku: created.sku, name: created.name });
    return { result: structuredClone(created), mutate: true };
  });
}

export async function updateProduct(
  id: string,
  updates: Partial<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>,
  actor = 'seller',
): Promise<Product> {
  return withStoreTransaction((store) => {
    const index = store.products.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new NotFoundError('Product not found');
    }
    const current = store.products[index];
    if (updates.sku && updates.sku.trim().toLowerCase() !== current.sku.toLowerCase()) {
      const collision = store.products.find(
        (p) => p.id !== id && p.sku.toLowerCase() === updates.sku!.trim().toLowerCase(),
      );
      if (collision) {
        throw new ConflictError(`SKU "${updates.sku}" is already used by another product.`);
      }
    }
    const updated: Product = {
      ...current,
      ...updates,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: nowIso(),
    };
    store.products[index] = updated;
    addAuditLog(store, 'product.updated', actor, 'product', updated.id, { sku: updated.sku });
    return { result: structuredClone(updated), mutate: true };
  });
}

export async function deleteProduct(id: string, actor = 'seller'): Promise<void> {
  return withStoreTransaction((store) => {
    const index = store.products.findIndex((p) => p.id === id);
    if (index === -1) {
      throw new NotFoundError('Product not found');
    }
    const [removed] = store.products.splice(index, 1);
    addAuditLog(store, 'product.deleted', actor, 'product', id, { sku: removed.sku, name: removed.name });
    return { result: undefined, mutate: true };
  });
}

export async function upsertProductsBulk(
  items: Array<Omit<Product, 'id' | 'createdAt' | 'updatedAt'>>,
  actor = 'seller_import',
): Promise<{ created: number; updated: number; products: Product[] }> {
  return withStoreTransaction((store) => {
    let created = 0;
    let updated = 0;
    const touched: Product[] = [];
    const ts = nowIso();

    for (const item of items) {
      const idx = store.products.findIndex(
        (p) => p.sku.toLowerCase() === item.sku.trim().toLowerCase(),
      );
      if (idx >= 0) {
        const existing = store.products[idx];
        const next: Product = {
          ...existing,
          ...item,
          id: existing.id,
          sku: item.sku.trim(),
          imageUrl: item.imageUrl || existing.imageUrl,
          createdAt: existing.createdAt,
          updatedAt: ts,
        };
        store.products[idx] = next;
        updated += 1;
        touched.push(structuredClone(next));
      } else {
        const next: Product = {
          ...item,
          id: `prod-${crypto.randomUUID().slice(0, 8)}`,
          sku: item.sku.trim(),
          createdAt: ts,
          updatedAt: ts,
        };
        store.products.unshift(next);
        created += 1;
        touched.push(structuredClone(next));
      }
    }

    addAuditLog(store, 'products.bulk_import', actor, 'product_catalog', 'bulk', {
      created,
      updated,
      total: items.length,
    });
    return { result: { created, updated, products: touched }, mutate: true };
  });
}

export async function claimWebhookMessageId(messageId: string, source: string): Promise<boolean> {
  return withStoreTransaction((store) => {
    const exists = store.processedWebhooks.some((w) => w.messageId === messageId);
    if (exists) {
      return { result: false, mutate: false };
    }
    store.processedWebhooks.unshift({
      messageId,
      source,
      receivedAt: nowIso(),
    });
    if (store.processedWebhooks.length > 5000) {
      store.processedWebhooks.length = 5000;
    }
    return { result: true, mutate: true };
  });
}

export async function getOrCreateConversation(
  customerPhone: string,
  customerName: string,
  channel: Conversation['channel'],
): Promise<Conversation> {
  return withStoreTransaction((store) => {
    const normalizedPhone = customerPhone.replace(/[^\d+a-zA-Z_-]/g, '').trim() || 'anonymous';
    let conv = store.conversations.find(
      (c) => c.customerPhone === normalizedPhone && c.channel === channel,
    );
    const ts = nowIso();
    if (!conv) {
      conv = {
        id: `conv-${crypto.randomUUID().slice(0, 8)}`,
        customerPhone: normalizedPhone,
        customerName: customerName.trim() || normalizedPhone,
        channel,
        status: 'active',
        selectedProductId: null,
        collectedAttributes: {},
        awaitingConfirmation: false,
        activeDraftOrderId: null,
        lastMessageAt: ts,
        createdAt: ts,
        updatedAt: ts,
      };
      store.conversations.unshift(conv);
      return { result: structuredClone(conv), mutate: true };
    }
    if (customerName && customerName.trim() && conv.customerName !== customerName.trim()) {
      conv.customerName = customerName.trim();
      conv.updatedAt = ts;
      return { result: structuredClone(conv), mutate: true };
    }
    return { result: structuredClone(conv), mutate: false };
  });
}

export async function appendMessage(
  conversationId: string,
  message: Omit<ChatMessage, 'id' | 'conversationId' | 'createdAt'>,
): Promise<ChatMessage> {
  return withStoreTransaction((store) => {
    const conv = store.conversations.find((c) => c.id === conversationId);
    if (!conv) {
      throw new NotFoundError('Conversation not found');
    }
    const ts = nowIso();
    const record: ChatMessage = {
      ...message,
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      conversationId,
      createdAt: ts,
    };
    store.messages.push(record);
    conv.lastMessageAt = ts;
    conv.updatedAt = ts;
    return { result: structuredClone(record), mutate: true };
  });
}

export async function markOutboundMessageSent(messageId: string): Promise<ChatMessage> {
  return withStoreTransaction((store) => {
    const msg = store.messages.find((m) => m.id === messageId);
    if (!msg) {
      throw new NotFoundError('Message not found');
    }
    msg.senderRole = 'seller_sent';
    msg.deliveryStatus = 'sent';
    return { result: structuredClone(msg), mutate: true };
  });
}

export async function listConversationsWithMessages(): Promise<
  Array<Conversation & { messages: ChatMessage[]; selectedProductName: string | null }>
> {
  return readStore((store) =>
    [...store.conversations]
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .map((conv) => {
        const product = conv.selectedProductId
          ? store.products.find((p) => p.id === conv.selectedProductId)
          : null;
        return {
          ...structuredClone(conv),
          selectedProductName: product ? product.name : null,
          messages: store.messages
            .filter((m) => m.conversationId === conv.id)
            .map((m) => structuredClone(m)),
        };
      }),
  );
}

export async function resetConversationSession(conversationId: string): Promise<Conversation> {
  return withStoreTransaction((store) => {
    const conv = store.conversations.find((c) => c.id === conversationId);
    if (!conv) {
      throw new NotFoundError('Conversation not found');
    }
    const ts = nowIso();
    if (conv.activeDraftOrderId) {
      const draft = store.orders.find(
        (o) => o.id === conv.activeDraftOrderId && o.status === ORDER_STATUS.DRAFT,
      );
      if (draft) {
        draft.status = ORDER_STATUS.CANCELLED;
        draft.updatedAt = ts;
      }
    }
    conv.status = 'active';
    conv.selectedProductId = null;
    conv.collectedAttributes = {};
    conv.awaitingConfirmation = false;
    conv.activeDraftOrderId = null;
    conv.updatedAt = ts;
    return { result: structuredClone(conv), mutate: true };
  });
}

export async function saveConversationAndDraftOrder(params: {
  conversationId: string;
  selectedProductId: string | null;
  collectedAttributes: Record<string, string | number>;
  awaitingConfirmation: boolean;
  conversationStatus: Conversation['status'];
  draftOrderPayload?: {
    productId: string;
    quantity: number;
  };
}): Promise<{ conversation: Conversation; draftOrder: Order | null }> {
  return withStoreTransaction((store) => {
    const conv = store.conversations.find((c) => c.id === params.conversationId);
    if (!conv) {
      throw new NotFoundError('Conversation not found');
    }
    const ts = nowIso();
    conv.selectedProductId = params.selectedProductId;
    conv.collectedAttributes = { ...params.collectedAttributes };
    conv.awaitingConfirmation = params.awaitingConfirmation;
    conv.status = params.conversationStatus;
    conv.updatedAt = ts;

    let draftOrder: Order | null = null;
    if (params.draftOrderPayload) {
      const product = store.products.find((p) => p.id === params.draftOrderPayload!.productId);
      if (!product) {
        throw new NotFoundError('Selected product no longer exists');
      }
      const { unitPrice, variant } = computeUnitPrice(product, params.collectedAttributes);
      const quantity = Math.max(1, Math.floor(params.draftOrderPayload.quantity));
      const totalAmount = Number((unitPrice * quantity).toFixed(2));

      const existingDraft = conv.activeDraftOrderId
        ? store.orders.find(
            (o) => o.id === conv.activeDraftOrderId && o.status === ORDER_STATUS.DRAFT,
          )
        : undefined;

      if (existingDraft) {
        existingDraft.productId = product.id;
        existingDraft.productName = product.name;
        existingDraft.productSku = variant ? `${product.sku}-${variant.skuSuffix}` : product.sku;
        existingDraft.selectedVariantId = variant ? variant.id : null;
        existingDraft.selectedVariantLabel = variant ? variant.label : null;
        existingDraft.collectedAttributes = { ...params.collectedAttributes };
        existingDraft.quantity = quantity;
        existingDraft.unitPrice = unitPrice;
        existingDraft.totalAmount = totalAmount;
        existingDraft.currency = product.currency;
        existingDraft.updatedAt = ts;
        draftOrder = structuredClone(existingDraft);
      } else {
        const orderNum = 1001 + store.orders.length;
        const created: Order = {
          id: `ord-${crypto.randomUUID().slice(0, 8)}`,
          orderCode: `ORD-${orderNum}`,
          conversationId: conv.id,
          customerPhone: conv.customerPhone,
          customerName: conv.customerName,
          productId: product.id,
          productName: product.name,
          productSku: variant ? `${product.sku}-${variant.skuSuffix}` : product.sku,
          selectedVariantId: variant ? variant.id : null,
          selectedVariantLabel: variant ? variant.label : null,
          collectedAttributes: { ...params.collectedAttributes },
          quantity,
          unitPrice,
          totalAmount,
          currency: product.currency,
          status: ORDER_STATUS.DRAFT,
          sellerNote: null,
          customerNotificationText: null,
          customerNotified: false,
          approvalTokenExpiresAt: null,
          createdAt: ts,
          updatedAt: ts,
          decidedAt: null,
        };
        store.orders.unshift(created);
        conv.activeDraftOrderId = created.id;
        draftOrder = structuredClone(created);
      }
    }

    return {
      result: {
        conversation: structuredClone(conv),
        draftOrder,
      },
      mutate: true,
    };
  });
}

export async function confirmDraftOrderToPending(
  conversationId: string,
  orderId: string,
): Promise<{ order: Order; rawApprovalToken: string; expiresAt: string }> {
  return withStoreTransaction((store) => {
    const conv = store.conversations.find((c) => c.id === conversationId);
    const order = store.orders.find((o) => o.id === orderId);
    if (!conv || !order) {
      throw new NotFoundError('Draft order not found');
    }
    if (order.status !== ORDER_STATUS.DRAFT) {
      throw new ConflictError(`Order ${order.orderCode} is already ${order.status}`);
    }
    const product = store.products.find((p) => p.id === order.productId);
    if (!product || !product.active) {
      throw new ConflictError('Product is no longer available.');
    }
    const { stock } = getAvailableStock(product, order.collectedAttributes);
    if (stock < order.quantity) {
      throw new ConflictError(
        `Insufficient stock for ${product.name}. Requested ${order.quantity}, available ${stock}.`,
      );
    }

    const ts = nowIso();
    const rawApprovalToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

    order.status = ORDER_STATUS.PENDING_APPROVAL;
    order.approvalTokenExpiresAt = expiresAt;
    order.updatedAt = ts;

    store.approvalTokens.unshift({
      id: `tok-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      tokenHash: sha256(rawApprovalToken),
      expiresAt,
      usedAt: null,
      decidedAction: null,
      createdAt: ts,
    });

    conv.awaitingConfirmation = false;
    conv.status = 'awaiting_approval';
    conv.activeDraftOrderId = null;
    conv.selectedProductId = null;
    conv.collectedAttributes = {};
    conv.updatedAt = ts;

    addAuditLog(store, 'order.submitted_for_approval', conv.customerPhone, 'order', order.id, {
      orderCode: order.orderCode,
      totalAmount: order.totalAmount,
      quantity: order.quantity,
    });

    return {
      result: {
        order: structuredClone(order),
        rawApprovalToken,
        expiresAt,
      },
      mutate: true,
    };
  });
}

export async function cancelDraftOrder(conversationId: string, orderId: string): Promise<Order> {
  return withStoreTransaction((store) => {
    const conv = store.conversations.find((c) => c.id === conversationId);
    const order = store.orders.find((o) => o.id === orderId);
    if (!conv || !order) {
      throw new NotFoundError('Draft order not found');
    }
    const ts = nowIso();
    order.status = ORDER_STATUS.CANCELLED;
    order.updatedAt = ts;
    conv.awaitingConfirmation = false;
    conv.activeDraftOrderId = null;
    conv.selectedProductId = null;
    conv.collectedAttributes = {};
    conv.status = 'active';
    conv.updatedAt = ts;
    addAuditLog(store, 'order.cancelled_by_customer', conv.customerPhone, 'order', order.id, {
      orderCode: order.orderCode,
    });
    return { result: structuredClone(order), mutate: true };
  });
}

function applySellerDecisionInStore(
  store: StoreData,
  order: Order,
  action: 'approve' | 'reject',
  actor: string,
  sellerNote?: string,
): Order {
  if (order.status !== ORDER_STATUS.PENDING_APPROVAL) {
    throw new ConflictError(`Order ${order.orderCode} cannot be updated because its status is ${order.status}.`);
  }

  const ts = nowIso();

  if (action === 'approve') {
    const product = store.products.find((p) => p.id === order.productId);
    if (!product) {
      throw new NotFoundError('Product associated with this order no longer exists.');
    }

    if (order.selectedVariantId) {
      const variant = product.variants.find((v) => v.id === order.selectedVariantId);
      if (!variant) {
        throw new ConflictError(`Selected variant "${order.selectedVariantLabel}" is no longer available.`);
      }
      if (variant.stock < order.quantity) {
        throw new ConflictError(
          `Cannot approve ${order.orderCode}: only ${variant.stock} left in stock for ${variant.label} (requested ${order.quantity}).`,
        );
      }
      variant.stock -= order.quantity;
      product.stockQuantity = Math.max(0, product.stockQuantity - order.quantity);
    } else {
      if (product.stockQuantity < order.quantity) {
        throw new ConflictError(
          `Cannot approve ${order.orderCode}: only ${product.stockQuantity} left in stock for ${product.name} (requested ${order.quantity}).`,
        );
      }
      product.stockQuantity -= order.quantity;
    }
    product.updatedAt = ts;

    order.status = ORDER_STATUS.APPROVED;
    order.sellerNote = sellerNote?.trim() || null;
    order.decidedAt = ts;
    order.updatedAt = ts;
    order.customerNotificationText = `Good news ${order.customerName}! Your order ${order.orderCode} for ${order.quantity}x ${order.productName} (${order.currency} ${order.totalAmount.toFixed(2)}) has been APPROVED by the seller.${order.sellerNote ? ` Note: ${order.sellerNote}` : ''} Thank you for shopping with us!`;

    addAuditLog(store, 'order.approved', actor, 'order', order.id, {
      orderCode: order.orderCode,
      quantityDeducted: order.quantity,
      remainingStock: product.stockQuantity,
    });
  } else {
    order.status = ORDER_STATUS.REJECTED;
    order.sellerNote = sellerNote?.trim() || null;
    order.decidedAt = ts;
    order.updatedAt = ts;
    order.customerNotificationText = `Hello ${order.customerName}, thank you for your interest. Unfortunately your order ${order.orderCode} for ${order.quantity}x ${order.productName} could not be approved at this time.${order.sellerNote ? ` Reason: ${order.sellerNote}` : ' Please message us if you would like to choose another option.'}`;

    addAuditLog(store, 'order.rejected', actor, 'order', order.id, {
      orderCode: order.orderCode,
      reason: order.sellerNote,
    });
  }

  // Mark any open approval tokens for this order as used
  for (const tok of store.approvalTokens) {
    if (tok.orderId === order.id && !tok.usedAt) {
      tok.usedAt = ts;
      tok.decidedAction = action === 'approve' ? 'approved' : 'rejected';
    }
  }

  const conv = store.conversations.find((c) => c.id === order.conversationId);
  if (conv) {
    conv.status = 'completed';
    conv.updatedAt = ts;
    if (order.customerNotificationText) {
      store.messages.push({
        id: `msg-${crypto.randomUUID().slice(0, 8)}`,
        conversationId: conv.id,
        direction: 'outbound',
        senderRole: conv.channel === 'manual_assisted' ? 'ai_draft' : 'system',
        body: order.customerNotificationText,
        externalMessageId: null,
        deliveryStatus: conv.channel === 'manual_assisted' ? 'draft' : 'sent',
        createdAt: ts,
      });
      conv.lastMessageAt = ts;
    }
  }

  return structuredClone(order);
}

export async function decideOrderById(
  orderId: string,
  action: 'approve' | 'reject',
  actor: string,
  sellerNote?: string,
): Promise<Order> {
  return withStoreTransaction((store) => {
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    const updated = applySellerDecisionInStore(store, order, action, actor, sellerNote);
    return { result: updated, mutate: true };
  });
}

export async function getOrderByApprovalToken(rawToken: string): Promise<{
  order: Order;
  tokenStatus: 'valid' | 'used' | 'expired';
  availableStock: number;
}> {
  return readStore((store) => {
    const tokenHash = sha256(rawToken.trim());
    const tokenRec = store.approvalTokens.find((t) => t.tokenHash === tokenHash);
    if (!tokenRec) {
      throw new NotFoundError('Invalid or unknown approval token');
    }
    const order = store.orders.find((o) => o.id === tokenRec.orderId);
    if (!order) {
      throw new NotFoundError('Order not found for approval token');
    }
    const product = store.products.find((p) => p.id === order.productId);
    const availableStock = product
      ? getAvailableStock(product, order.collectedAttributes).stock
      : 0;

    let tokenStatus: 'valid' | 'used' | 'expired' = 'valid';
    if (tokenRec.usedAt || order.status !== ORDER_STATUS.PENDING_APPROVAL) {
      tokenStatus = 'used';
    } else if (new Date(tokenRec.expiresAt).getTime() < Date.now()) {
      tokenStatus = 'expired';
    }

    return {
      order: structuredClone(order),
      tokenStatus,
      availableStock,
    };
  });
}

export async function decideOrderByToken(
  rawToken: string,
  action: 'approve' | 'reject',
  sellerNote?: string,
): Promise<Order> {
  return withStoreTransaction((store) => {
    const tokenHash = sha256(rawToken.trim());
    const tokenRec = store.approvalTokens.find((t) => t.tokenHash === tokenHash);
    if (!tokenRec) {
      throw new NotFoundError('Invalid approval token');
    }
    if (tokenRec.usedAt) {
      throw new ConflictError('This approval link has already been used.');
    }
    if (new Date(tokenRec.expiresAt).getTime() < Date.now()) {
      throw new ConflictError('This approval link has expired.');
    }
    const order = store.orders.find((o) => o.id === tokenRec.orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    const updated = applySellerDecisionInStore(store, order, action, 'seller_token_link', sellerNote);
    return { result: updated, mutate: true };
  });
}

export async function markOrderCustomerNotified(orderId: string): Promise<Order> {
  return withStoreTransaction((store) => {
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    order.customerNotified = true;
    order.updatedAt = nowIso();
    return { result: structuredClone(order), mutate: true };
  });
}

export async function listOrders(statusFilter?: string): Promise<Order[]> {
  return readStore((store) =>
    store.orders
      .filter((o) => (statusFilter && statusFilter !== 'all' ? o.status === statusFilter : true))
      .map((o) => structuredClone(o)),
  );
}

export async function getSellerSettings(): Promise<SellerSettings> {
  return readStore((store) => structuredClone(store.settings));
}

export async function updateSellerSettings(
  updates: Partial<SellerSettings>,
  actor = 'seller',
): Promise<SellerSettings> {
  return withStoreTransaction((store) => {
    store.settings = {
      ...store.settings,
      ...updates,
      updatedAt: nowIso(),
    };
    addAuditLog(store, 'settings.updated', actor, 'settings', 'seller_settings', {
      whatsappMode: store.settings.whatsappMode,
    });
    return { result: structuredClone(store.settings), mutate: true };
  });
}

export async function getAdminPasswordHash(): Promise<string | null> {
  return readStore((store) => store.adminPasswordHash);
}

export async function setAdminPasswordHashOnce(passwordHash: string): Promise<boolean> {
  return withStoreTransaction((store) => {
    if (store.adminPasswordHash) {
      return { result: false, mutate: false };
    }
    store.adminPasswordHash = passwordHash;
    addAuditLog(store, 'auth.admin_claimed', 'seller', 'auth', 'admin', {});
    return { result: true, mutate: true };
  });
}

export async function listAuditLogs(limit = 50): Promise<AuditLog[]> {
  return readStore((store) => store.auditLogs.slice(0, limit).map((a) => structuredClone(a)));
}

export async function issueFreshApprovalTokenForOrder(
  orderId: string,
  actor = 'seller',
): Promise<{ rawToken: string; expiresAt: string }> {
  return withStoreTransaction((store) => {
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    if (order.status !== ORDER_STATUS.PENDING_APPROVAL) {
      throw new ConflictError('Approval links can only be generated for pending orders.');
    }
    const ts = nowIso();
    for (const tok of store.approvalTokens) {
      if (tok.orderId === orderId && !tok.usedAt) {
        tok.usedAt = ts;
      }
    }
    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
    store.approvalTokens.unshift({
      id: `tok-${crypto.randomUUID().slice(0, 8)}`,
      orderId,
      tokenHash: sha256(rawToken),
      expiresAt,
      usedAt: null,
      decidedAction: null,
      createdAt: ts,
    });
    order.approvalTokenExpiresAt = expiresAt;
    order.updatedAt = ts;
    addAuditLog(store, 'approval_token.reissued', actor, 'order', order.id, {
      orderCode: order.orderCode,
    });
    return { result: { rawToken, expiresAt }, mutate: true };
  });
}
