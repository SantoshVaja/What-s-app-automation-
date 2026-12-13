import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import type { ChatMessage, Conversation, Order, Product, ProductQuestion } from '../shared/types.ts';
import {
  appendMessage,
  cancelDraftOrder,
  computeUnitPrice,
  confirmDraftOrderToPending,
  getAvailableStock,
  getOrCreateConversation,
  getProductById,
  listProducts,
  saveConversationAndDraftOrder,
} from './store.ts';

export interface SalesTurnInput {
  customerPhone: string;
  customerName?: string;
  messageText: string;
  channel: Conversation['channel'];
  externalMessageId?: string | null;
  productHintId?: string;
}

export interface SalesTurnResult {
  conversation: Conversation;
  inboundMessage: ChatMessage;
  outboundMessage: ChatMessage;
  draftOrder: Order | null;
  submittedOrder: Order | null;
  rawApprovalToken: string | null;
  approvalExpiresAt: string | null;
  aiProviderUsed: 'openai' | 'gemini' | 'deterministic';
}

interface LlmExtraction {
  intent: 'select_product' | 'provide_details' | 'confirm_order' | 'cancel_order' | 'ask_catalog' | 'unknown';
  matchedProductId: string | null;
  extractedAttributes: Record<string, string | number>;
}

function getEffectiveQuestions(product: Product): ProductQuestion[] {
  const schema = [...(product.questionSchema || [])];
  const hasQuantity = schema.some((q) => q.key.toLowerCase() === 'quantity');
  if (!hasQuantity) {
    schema.push({
      key: 'quantity',
      label: 'Quantity',
      prompt: 'How many units would you like to order?',
      type: 'number',
      required: true,
      min: 1,
      max: Math.max(1, product.stockQuantity),
    });
  }
  return schema;
}

function normalizeText(str: string): string {
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

function matchProductDeterministically(text: string, products: Product[]): Product | null {
  const norm = normalizeText(text);
  const active = products.filter((p) => p.active);

  // Exact SKU or full name match
  for (const p of active) {
    if (norm.includes(p.sku.toLowerCase()) || norm.includes(p.name.toLowerCase())) {
      return p;
    }
  }

  // Keyword token overlap scoring
  const stopWords = new Set(['i', 'want', 'to', 'buy', 'this', 'the', 'a', 'an', 'hi', 'hello', 'please', 'order', 'have', 'you', 'do', 'for', 'me', 'price', 'stock']);
  const tokens = norm.split(/[^a-z0-9]+/).filter((t) => t.length >= 3 && !stopWords.has(t));
  if (tokens.length === 0) return null;

  let best: Product | null = null;
  let bestScore = 0;
  for (const p of active) {
    const haystack = `${p.name} ${p.category} ${p.description} ${p.sku}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += p.name.toLowerCase().includes(token) ? 3 : 1;
      }
    }
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return bestScore >= 2 ? best : null;
}

function isAffirmative(text: string): boolean {
  const norm = normalizeText(text).replace(/[!.,?]+$/g, '');
  return /^(yes|y|yeah|yep|yup|confirm|confirmed|ok|okay|sure|proceed|place order|yes confirm|confirm order|go ahead)$/.test(
    norm,
  );
}

function isNegative(text: string): boolean {
  const norm = normalizeText(text).replace(/[!.,?]+$/g, '');
  return /^(no|n|nope|cancel|stop|nevermind|never mind|abort|cancel order)$/.test(norm);
}

function matchChoiceOption(rawValue: string, options: string[]): string | null {
  const norm = normalizeText(rawValue);
  if (!norm) return null;

  // Numeric selection ("1", "2")
  if (/^\d+$/.test(norm)) {
    const idx = Number.parseInt(norm, 10) - 1;
    if (idx >= 0 && idx < options.length) {
      return options[idx];
    }
  }

  // Exact match
  for (const opt of options) {
    if (normalizeText(opt) === norm) {
      return opt;
    }
  }

  // Substring or token inclusion match
  for (const opt of options) {
    const optNorm = normalizeText(opt);
    if (norm.includes(optNorm) || optNorm.includes(norm)) {
      return opt;
    }
  }

  // Abbreviations for common sizes
  const sizeAliases: Record<string, string[]> = {
    small: ['s', 'sm'],
    medium: ['m', 'md', 'med'],
    large: ['l', 'lg'],
    xl: ['extra large', 'x-large'],
  };
  for (const opt of options) {
    const aliases = sizeAliases[normalizeText(opt)];
    if (aliases && aliases.includes(norm)) {
      return opt;
    }
  }

  return null;
}

function extractDeterministically(
  messageText: string,
  activeProducts: Product[],
  selectedProduct: Product | null,
  questions: ProductQuestion[],
  currentCollected: Record<string, string | number>,
  awaitingConfirmation: boolean,
): LlmExtraction {
  const extractedAttributes: Record<string, string | number> = {};

  if (awaitingConfirmation) {
    if (isAffirmative(messageText)) {
      return { intent: 'confirm_order', matchedProductId: null, extractedAttributes };
    }
    if (isNegative(messageText)) {
      return { intent: 'cancel_order', matchedProductId: null, extractedAttributes };
    }
  }

  if (!selectedProduct) {
    const matched = matchProductDeterministically(messageText, activeProducts);
    if (matched) {
      const productQuestions = getEffectiveQuestions(matched);
      // Also extract any attributes mentioned in the first message
      for (const q of productQuestions) {
        if (q.type === 'choice' && q.options) {
          for (const opt of q.options) {
            if (normalizeText(messageText).includes(normalizeText(opt))) {
              extractedAttributes[q.key] = opt;
              break;
            }
          }
        }
      }
      return {
        intent: 'select_product',
        matchedProductId: matched.id,
        extractedAttributes,
      };
    }
    return { intent: 'ask_catalog', matchedProductId: null, extractedAttributes };
  }

  // Product is already selected: inspect missing questions or explicit edits
  const normMsg = normalizeText(messageText);

  // Check if customer mentioned any choice options across all choice questions
  for (const q of questions) {
    if (q.type === 'choice' && q.options) {
      for (const opt of q.options) {
        if (normMsg.includes(normalizeText(opt))) {
          extractedAttributes[q.key] = opt;
          break;
        }
      }
    }
  }

  // Identify next unanswered question
  const nextQuestion = questions.find(
    (q) => q.required && (currentCollected[q.key] === undefined || currentCollected[q.key] === ''),
  );

  if (nextQuestion && extractedAttributes[nextQuestion.key] === undefined) {
    if (nextQuestion.type === 'choice' && nextQuestion.options) {
      const matchedOpt = matchChoiceOption(messageText, nextQuestion.options);
      if (matchedOpt) {
        extractedAttributes[nextQuestion.key] = matchedOpt;
      }
    } else if (nextQuestion.type === 'number') {
      const numMatch = messageText.match(/\b(\d+)\b/);
      if (numMatch) {
        extractedAttributes[nextQuestion.key] = Number.parseInt(numMatch[1], 10);
      }
    } else if (nextQuestion.type === 'text') {
      const trimmed = messageText.trim();
      if (trimmed.length > 0 && !isNegative(trimmed)) {
        extractedAttributes[nextQuestion.key] = trimmed.slice(0, 300);
      }
    }
  } else if (awaitingConfirmation) {
    // Allow changing quantity while awaiting confirmation (e.g. "change quantity to 3")
    const qtyMatch = messageText.match(/(?:qty|quantity|units?|make it|change.*to)\s*(\d+)/i);
    if (qtyMatch) {
      extractedAttributes.quantity = Number.parseInt(qtyMatch[1], 10);
    }
  }

  return {
    intent: 'provide_details',
    matchedProductId: selectedProduct.id,
    extractedAttributes,
  };
}

async function extractWithAI(
  messageText: string,
  activeProducts: Product[],
  selectedProduct: Product | null,
  questions: ProductQuestion[],
  collectedAttributes: Record<string, string | number>,
  awaitingConfirmation: boolean,
): Promise<{ extraction: LlmExtraction; provider: 'openai' | 'gemini' | 'deterministic' }> {
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (!openaiKey && !geminiKey) {
    return {
      extraction: extractDeterministically(
        messageText,
        activeProducts,
        selectedProduct,
        questions,
        collectedAttributes,
        awaitingConfirmation,
      ),
      provider: 'deterministic',
    };
  }

  const catalogSummary = activeProducts.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    price: `${p.currency} ${p.basePrice}`,
    stock: p.stockQuantity,
  }));

  const systemPrompt = `You are a structured extraction assistant for a WhatsApp sales bot.
NEVER invent product IDs, prices, options, or stock. Only use the provided JSON data.
Return strictly a JSON object with keys:
- "intent": one of "select_product" | "provide_details" | "confirm_order" | "cancel_order" | "ask_catalog" | "unknown"
- "matchedProductId": string or null (must be one of the catalog product ids if selecting/referring to a product)
- "extractedAttributes": object mapping question keys to extracted values (for choice questions, map to the exact matching option string; for number questions, return integer).

Catalog: ${JSON.stringify(catalogSummary)}
Selected Product: ${selectedProduct ? JSON.stringify({ id: selectedProduct.id, name: selectedProduct.name, questionSchema: questions }) : 'null'}
Already Collected: ${JSON.stringify(collectedAttributes)}
Awaiting Order Confirmation: ${awaitingConfirmation}`;

  try {
    if (openaiKey) {
      const openai = new OpenAI({ apiKey: openaiKey });
      const completion = await openai.chat.completions.create({
        model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: messageText },
        ],
      });
      const content = completion.choices[0]?.message?.content;
      if (content) {
        const parsed = JSON.parse(content) as Partial<LlmExtraction>;
        return {
          extraction: {
            intent: parsed.intent || 'unknown',
            matchedProductId: parsed.matchedProductId ?? null,
            extractedAttributes: parsed.extractedAttributes || {},
          },
          provider: 'openai',
        };
      }
    } else if (geminiKey) {
      const ai = new GoogleGenAI({ apiKey: geminiKey });
      const resp = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `${systemPrompt}\n\nCustomer message: "${messageText}"`,
        config: {
          responseMimeType: 'application/json',
          temperature: 0,
        },
      });
      const content = resp.text;
      if (content) {
        const parsed = JSON.parse(content) as Partial<LlmExtraction>;
        return {
          extraction: {
            intent: parsed.intent || 'unknown',
            matchedProductId: parsed.matchedProductId ?? null,
            extractedAttributes: parsed.extractedAttributes || {},
          },
          provider: 'gemini',
        };
      }
    }
  } catch (err) {
    console.warn('AI extraction fallback triggered:', err instanceof Error ? err.message : err);
  }

  return {
    extraction: extractDeterministically(
      messageText,
      activeProducts,
      selectedProduct,
      questions,
      collectedAttributes,
      awaitingConfirmation,
    ),
    provider: 'deterministic',
  };
}

function formatQuestionPrompt(q: ProductQuestion, product: Product, availableStock: number): string {
  if (q.type === 'choice' && q.options && q.options.length > 0) {
    const opts = q.options.map((o, i) => `${i + 1}. ${o}`).join('\n');
    return `${q.prompt}\nOptions:\n${opts}`;
  }
  if (q.key.toLowerCase() === 'quantity') {
    return `${q.prompt} (Available in stock: ${availableStock})`;
  }
  return q.prompt;
}

function formatOrderSummary(
  product: Product,
  questions: ProductQuestion[],
  collected: Record<string, string | number>,
  quantity: number,
  unitPrice: number,
  totalAmount: number,
  variantLabel: string | null,
): string {
  const lines: string[] = [
    'Here is your order summary:',
    `- Product: ${product.name} (${product.sku})`,
  ];
  if (variantLabel) {
    lines.push(`- Variant: ${variantLabel}`);
  }
  for (const q of questions) {
    if (q.key.toLowerCase() === 'quantity') continue;
    const val = collected[q.key];
    if (val !== undefined && val !== '') {
      lines.push(`- ${q.label}: ${val}`);
    }
  }
  lines.push(`- Quantity: ${quantity}`);
  lines.push(`- Price: ${product.currency} ${unitPrice.toFixed(2)} each`);
  lines.push(`- Total: ${product.currency} ${totalAmount.toFixed(2)}`);
  lines.push('');
  lines.push('Would you like to confirm this order? Reply YES to confirm, or NO to cancel.');
  return lines.join('\n');
}

export async function processCustomerMessage(input: SalesTurnInput): Promise<SalesTurnResult> {
  const conv = await getOrCreateConversation(
    input.customerPhone,
    input.customerName || 'Customer',
    input.channel,
  );

  const inboundMessage = await appendMessage(conv.id, {
    direction: 'inbound',
    senderRole: 'customer',
    body: input.messageText.trim(),
    externalMessageId: input.externalMessageId ?? null,
    deliveryStatus: 'delivered',
  });

  const allProducts = await listProducts(true);
  const activeProducts = allProducts.filter((p) => p.active && p.stockQuantity > 0);

  let selectedProduct: Product | null = conv.selectedProductId
    ? await getProductById(conv.selectedProductId)
    : null;

  // Allow direct product selection hint (e.g., from WhatsApp Status product card)
  if (input.productHintId) {
    const hinted = allProducts.find((p) => p.id === input.productHintId && p.active);
    if (hinted) {
      selectedProduct = hinted;
    }
  }

  let questions = selectedProduct ? getEffectiveQuestions(selectedProduct) : [];
  let collected: Record<string, string | number> = { ...conv.collectedAttributes };

  const { extraction, provider } = await extractWithAI(
    input.messageText,
    activeProducts,
    selectedProduct,
    questions,
    collected,
    conv.awaitingConfirmation,
  );

  let replyText = '';
  let draftOrder: Order | null = null;
  let submittedOrder: Order | null = null;
  let rawApprovalToken: string | null = null;
  let approvalExpiresAt: string | null = null;

  // Handle confirmation or cancellation when awaiting confirmation
  if (conv.awaitingConfirmation && conv.activeDraftOrderId && selectedProduct) {
    if (extraction.intent === 'confirm_order' || isAffirmative(input.messageText)) {
      try {
        const confirmed = await confirmDraftOrderToPending(conv.id, conv.activeDraftOrderId);
        submittedOrder = confirmed.order;
        rawApprovalToken = confirmed.rawApprovalToken;
        approvalExpiresAt = confirmed.expiresAt;
        replyText = `Thank you! Your order ${confirmed.order.orderCode} (${confirmed.order.currency} ${confirmed.order.totalAmount.toFixed(2)}) has been submitted for seller approval. You will receive an update here once reviewed.`;
      } catch (err) {
        replyText =
          err instanceof Error
            ? `Sorry, we could not submit your order: ${err.message}`
            : 'Sorry, we could not submit your order right now.';
      }
      const outboundMessage = await appendMessage(conv.id, {
        direction: 'outbound',
        senderRole: input.channel === 'manual_assisted' ? 'ai_draft' : 'system',
        body: replyText,
        externalMessageId: null,
        deliveryStatus: input.channel === 'manual_assisted' ? 'draft' : 'sent',
      });
      const refreshedConv = await getOrCreateConversation(
        conv.customerPhone,
        conv.customerName,
        conv.channel,
      );
      return {
        conversation: refreshedConv,
        inboundMessage,
        outboundMessage,
        draftOrder,
        submittedOrder,
        rawApprovalToken,
        approvalExpiresAt,
        aiProviderUsed: provider,
      };
    }

    if (extraction.intent === 'cancel_order' || isNegative(input.messageText)) {
      await cancelDraftOrder(conv.id, conv.activeDraftOrderId);
      replyText = 'No problem—I have cancelled that draft order. Let me know if you would like to look at another product!';
      const outboundMessage = await appendMessage(conv.id, {
        direction: 'outbound',
        senderRole: input.channel === 'manual_assisted' ? 'ai_draft' : 'system',
        body: replyText,
        externalMessageId: null,
        deliveryStatus: input.channel === 'manual_assisted' ? 'draft' : 'sent',
      });
      const refreshedConv = await getOrCreateConversation(
        conv.customerPhone,
        conv.customerName,
        conv.channel,
      );
      return {
        conversation: refreshedConv,
        inboundMessage,
        outboundMessage,
        draftOrder: null,
        submittedOrder: null,
        rawApprovalToken: null,
        approvalExpiresAt: null,
        aiProviderUsed: provider,
      };
    }
  }

  // Handle selecting product if none selected yet
  if (!selectedProduct) {
    if (extraction.matchedProductId) {
      const matched = activeProducts.find((p) => p.id === extraction.matchedProductId);
      if (matched) {
        selectedProduct = matched;
        questions = getEffectiveQuestions(selectedProduct);
        collected = {};
      }
    }
    if (!selectedProduct) {
      const fallbackMatch = matchProductDeterministically(input.messageText, activeProducts);
      if (fallbackMatch) {
        selectedProduct = fallbackMatch;
        questions = getEffectiveQuestions(selectedProduct);
        collected = {};
      }
    }
  }

  if (!selectedProduct) {
    if (activeProducts.length === 0) {
      replyText = 'Sorry, all products are currently out of stock. Please check back with us shortly!';
    } else {
      const catalogList = activeProducts
        .slice(0, 6)
        .map((p) => `- ${p.name} (${p.currency} ${p.basePrice.toFixed(2)} · ${p.stockQuantity} in stock)`)
        .join('\n');
      replyText = `Hi ${conv.customerName}! Which product from our WhatsApp Status would you like to order?\n\nAvailable right now:\n${catalogList}\n\nJust reply with the product name.`;
    }

    const outboundMessage = await appendMessage(conv.id, {
      direction: 'outbound',
      senderRole: input.channel === 'manual_assisted' ? 'ai_draft' : 'system',
      body: replyText,
      externalMessageId: null,
      deliveryStatus: input.channel === 'manual_assisted' ? 'draft' : 'sent',
    });
    return {
      conversation: conv,
      inboundMessage,
      outboundMessage,
      draftOrder: null,
      submittedOrder: null,
      rawApprovalToken: null,
      approvalExpiresAt: null,
      aiProviderUsed: provider,
    };
  }

  // Validate & apply extracted attributes strictly against product questionSchema & DB stock
  const validationErrors: string[] = [];
  const mergedCandidates: Record<string, unknown> = {
    ...extraction.extractedAttributes,
  };

  // Deterministic pass guarantees single-turn answers to current prompt aren't missed
  const det = extractDeterministically(
    input.messageText,
    activeProducts,
    selectedProduct,
    questions,
    collected,
    conv.awaitingConfirmation,
  );
  for (const [k, v] of Object.entries(det.extractedAttributes)) {
    if (mergedCandidates[k] === undefined) {
      mergedCandidates[k] = v;
    }
  }

  for (const q of questions) {
    const rawCandidate = mergedCandidates[q.key];
    if (rawCandidate === undefined || rawCandidate === null || String(rawCandidate).trim() === '') {
      continue;
    }

    if (q.type === 'choice' && q.options && q.options.length > 0) {
      const matched = matchChoiceOption(String(rawCandidate), q.options);
      if (matched) {
        collected[q.key] = matched;
      } else {
        validationErrors.push(
          `"${rawCandidate}" is not an available option for ${q.label}. Please choose: ${q.options.join(', ')}.`,
        );
      }
    } else if (q.type === 'number') {
      const num = Number(rawCandidate);
      if (!Number.isInteger(num) || num < (q.min ?? 1)) {
        validationErrors.push(`Please enter a valid number for ${q.label} (minimum ${q.min ?? 1}).`);
      } else if (q.max && num > q.max) {
        validationErrors.push(`Maximum allowed per order for ${q.label} is ${q.max}.`);
      } else if (q.key.toLowerCase() === 'quantity') {
        const { stock } = getAvailableStock(selectedProduct, collected);
        if (stock <= 0) {
          validationErrors.push(`Sorry, that specific option is currently out of stock.`);
        } else if (num > stock) {
          validationErrors.push(
            `Only ${stock} unit(s) available in stock for ${selectedProduct.name}. Please choose ${stock} or fewer.`,
          );
        } else {
          collected[q.key] = num;
        }
      } else {
        collected[q.key] = num;
      }
    } else {
      collected[q.key] = String(rawCandidate).trim().slice(0, 300);
    }
  }

  // Re-validate stock after variant selection if quantity was already entered
  const { stock: liveAvailableStock, variant } = getAvailableStock(selectedProduct, collected);
  const currentQty = typeof collected.quantity === 'number' ? collected.quantity : Number(collected.quantity || 0);
  if (currentQty > 0 && currentQty > liveAvailableStock) {
    delete collected.quantity;
    validationErrors.push(
      `For ${variant ? variant.label : selectedProduct.name}, only ${liveAvailableStock} unit(s) are currently in stock. How many would you like?`,
    );
  }

  const nextMissing = questions.find(
    (q) => q.required && (collected[q.key] === undefined || collected[q.key] === ''),
  );

  if (validationErrors.length > 0 && nextMissing) {
    const saved = await saveConversationAndDraftOrder({
      conversationId: conv.id,
      selectedProductId: selectedProduct.id,
      collectedAttributes: collected,
      awaitingConfirmation: false,
      conversationStatus: 'active',
    });
    replyText = `${validationErrors[0]}\n\n${formatQuestionPrompt(nextMissing, selectedProduct, liveAvailableStock)}`;
    const outboundMessage = await appendMessage(conv.id, {
      direction: 'outbound',
      senderRole: input.channel === 'manual_assisted' ? 'ai_draft' : 'system',
      body: replyText,
      externalMessageId: null,
      deliveryStatus: input.channel === 'manual_assisted' ? 'draft' : 'sent',
    });
    return {
      conversation: saved.conversation,
      inboundMessage,
      outboundMessage,
      draftOrder: saved.draftOrder,
      submittedOrder: null,
      rawApprovalToken: null,
      approvalExpiresAt: null,
      aiProviderUsed: provider,
    };
  }

  if (nextMissing) {
    const saved = await saveConversationAndDraftOrder({
      conversationId: conv.id,
      selectedProductId: selectedProduct.id,
      collectedAttributes: collected,
      awaitingConfirmation: false,
      conversationStatus: 'active',
    });
    const intro =
      Object.keys(collected).length === 0
        ? `Great choice — ${selectedProduct.name} (${selectedProduct.currency} ${selectedProduct.basePrice.toFixed(2)}). `
        : '';
    replyText = `${intro}${formatQuestionPrompt(nextMissing, selectedProduct, liveAvailableStock)}`;

    const outboundMessage = await appendMessage(conv.id, {
      direction: 'outbound',
      senderRole: input.channel === 'manual_assisted' ? 'ai_draft' : 'system',
      body: replyText,
      externalMessageId: null,
      deliveryStatus: input.channel === 'manual_assisted' ? 'draft' : 'sent',
    });
    return {
      conversation: saved.conversation,
      inboundMessage,
      outboundMessage,
      draftOrder: saved.draftOrder,
      submittedOrder: null,
      rawApprovalToken: null,
      approvalExpiresAt: null,
      aiProviderUsed: provider,
    };
  }

  // All required questions collected -> save Draft Order and ask for confirmation
  const finalQty = Math.max(1, Number(collected.quantity || 1));
  const { unitPrice, variant: finalVariant } = computeUnitPrice(selectedProduct, collected);
  const saved = await saveConversationAndDraftOrder({
    conversationId: conv.id,
    selectedProductId: selectedProduct.id,
    collectedAttributes: collected,
    awaitingConfirmation: true,
    conversationStatus: 'active',
    draftOrderPayload: {
      productId: selectedProduct.id,
      quantity: finalQty,
    },
  });
  draftOrder = saved.draftOrder;

  replyText = formatOrderSummary(
    selectedProduct,
    questions,
    collected,
    finalQty,
    unitPrice,
    Number((unitPrice * finalQty).toFixed(2)),
    finalVariant ? finalVariant.label : null,
  );

  const outboundMessage = await appendMessage(conv.id, {
    direction: 'outbound',
    senderRole: input.channel === 'manual_assisted' ? 'ai_draft' : 'system',
    body: replyText,
    externalMessageId: null,
    deliveryStatus: input.channel === 'manual_assisted' ? 'draft' : 'sent',
  });

  return {
    conversation: saved.conversation,
    inboundMessage,
    outboundMessage,
    draftOrder,
    submittedOrder: null,
    rawApprovalToken: null,
    approvalExpiresAt: null,
    aiProviderUsed: provider,
  };
}
