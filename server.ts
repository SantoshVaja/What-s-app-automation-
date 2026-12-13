import 'dotenv/config';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  claimInitialAdminPassword,
  getAuthStatus,
  issueSessionToken,
  requireSellerAuth,
  safeCompareStrings,
  verifyN8nSharedSecret,
  verifySellerLogin,
  verifyWhatsAppWebhookSignature,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { processCustomerMessage } from './server/ai-sales-engine.ts';
import {
  buildSampleCsv,
  buildSampleExcelBuffer,
  normalizeImportedRows,
  parseCsvText,
  parseExcelBuffer,
  ProductInputSchema,
} from './server/catalog-io.ts';
import {
  claimWebhookMessageId,
  ConflictError,
  createProduct,
  decideOrderById,
  decideOrderByToken,
  deleteProduct,
  getOrderByApprovalToken,
  getSellerSettings,
  issueFreshApprovalTokenForOrder,
  listAuditLogs,
  listConversationsWithMessages,
  listOrders,
  listProducts,
  markOrderCustomerNotified,
  markOutboundMessageSent,
  NotFoundError,
  resetConversationSession,
  updateProduct,
  updateSellerSettings,
  upsertProductsBulk,
  ValidationError,
} from './server/store.ts';
import {
  buildApprovalLinks,
  buildSellerNotificationSummary,
  dispatchN8nWebhook,
  extractWhatsAppCloudMessages,
  sendWhatsAppCloudText,
} from './server/whatsapp-service.ts';
import type { IntegrationStatus, Order } from './shared/types.ts';
import { WHATSAPP_MODE } from './shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getAppBaseUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function getIntegrationStatus(): IntegrationStatus {
  const openaiConfigured = Boolean(process.env.OPENAI_API_KEY?.trim());
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const whatsappCloudConfigured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
      process.env.WHATSAPP_VERIFY_TOKEN?.trim(),
  );
  return {
    aiProvider: openaiConfigured ? 'openai' : geminiConfigured ? 'gemini' : 'deterministic',
    openaiConfigured,
    geminiConfigured,
    whatsappCloudConfigured,
    whatsappWebhookSecretConfigured: Boolean(process.env.WHATSAPP_APP_SECRET?.trim()),
    n8nOrderWebhookConfigured: Boolean(process.env.N8N_ORDER_WEBHOOK_URL?.trim()),
    n8nDecisionWebhookConfigured: Boolean(process.env.N8N_DECISION_WEBHOOK_URL?.trim()),
    postgresUrlConfigured: Boolean(process.env.DATABASE_URL?.trim()),
    adminPasswordEnvConfigured: Boolean(process.env.SELLER_ADMIN_PASSWORD?.trim()),
  };
}

async function notifySellerAndWorkflowsOnPendingOrder(
  req: express.Request,
  order: Order,
  rawApprovalToken: string,
): Promise<{ reviewPageUrl: string; n8nDispatched: boolean; whatsappNotified: boolean }> {
  const settings = await getSellerSettings();
  const baseUrl = getAppBaseUrl(req);
  const { reviewPageUrl, apiApproveEndpoint } = buildApprovalLinks(baseUrl, rawApprovalToken);
  const summaryText = buildSellerNotificationSummary(order, reviewPageUrl);

  const n8nUrl = settings.n8nOrderWebhookUrl || process.env.N8N_ORDER_WEBHOOK_URL || '';
  const n8nResp = n8nUrl
    ? await dispatchN8nWebhook(n8nUrl, 'order.pending_approval', {
        order,
        reviewPageUrl,
        apiApproveEndpoint,
        summaryText,
      })
    : { dispatched: false };

  let whatsappNotified = false;
  if (
    settings.autoNotifySeller &&
    settings.whatsappMode === WHATSAPP_MODE.CLOUD_API &&
    settings.sellerWhatsAppNumber
  ) {
    const waResp = await sendWhatsAppCloudText(settings.sellerWhatsAppNumber, summaryText);
    whatsappNotified = waResp.sent;
  }

  return {
    reviewPageUrl,
    n8nDispatched: n8nResp.dispatched,
    whatsappNotified,
  };
}

async function notifyCustomerAndWorkflowsOnDecision(order: Order): Promise<void> {
  const settings = await getSellerSettings();
  const decisionUrl = settings.n8nDecisionWebhookUrl || process.env.N8N_DECISION_WEBHOOK_URL || '';

  if (decisionUrl) {
    await dispatchN8nWebhook(decisionUrl, `order.${order.status}`, {
      order,
      customerNotificationText: order.customerNotificationText,
    });
  }

  if (
    settings.whatsappMode === WHATSAPP_MODE.CLOUD_API &&
    order.customerNotificationText &&
    order.customerPhone
  ) {
    const sent = await sendWhatsAppCloudText(order.customerPhone, order.customerNotificationText);
    if (sent.sent) {
      await markOrderCustomerNotified(order.id);
    }
  }
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf;
      },
    }),
  );

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please wait a few minutes.' },
  });

  const webhookLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Webhook rate limit exceeded.' },
  });

  const approvalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many approval requests.' },
  });

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Auth routes
  app.get('/api/auth/status', async (_req, res, next) => {
    try {
      res.json(await getAuthStatus());
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/setup', authLimiter, async (req, res, next) => {
    try {
      const schema = z.object({ password: z.string().min(8, 'Password must be at least 8 characters.').max(128) });
      const { password } = schema.parse(req.body);
      const claimed = await claimInitialAdminPassword(password);
      if (!claimed) {
        res.status(409).json({ error: 'Admin password has already been configured.' });
        return;
      }
      const session = issueSessionToken('seller');
      res.status(201).json(session);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', authLimiter, async (req, res, next) => {
    try {
      const schema = z.object({ password: z.string().min(1).max(128) });
      const { password } = schema.parse(req.body);
      const valid = await verifySellerLogin(password);
      if (!valid) {
        res.status(401).json({ error: 'Invalid password.' });
        return;
      }
      const session = issueSessionToken('seller');
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  // Public Customer Storefront & Free Automated Order Chat (for WhatsApp Status links)
  const publicChatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many messages. Please wait a moment.' },
  });

  app.get('/api/public/catalog', async (_req, res, next) => {
    try {
      const [products, settings] = await Promise.all([listProducts(false), getSellerSettings()]);
      res.json({
        storeName: settings.storeName,
        sellerWhatsAppNumber: settings.sellerWhatsAppNumber,
        products: products.filter((p) => p.active && p.stockQuantity > 0),
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/public/chat', publicChatLimiter, async (req, res, next) => {
    try {
      const schema = z.object({
        customerPhone: z.string().trim().min(5).max(30),
        customerName: z.string().trim().min(1).max(80),
        messageText: z.string().trim().min(1).max(1500),
        productHintId: z.string().trim().max(80).optional(),
      });
      const parsed = schema.parse(req.body);

      const turn = await processCustomerMessage({
        customerPhone: parsed.customerPhone,
        customerName: parsed.customerName,
        messageText: parsed.messageText,
        channel: 'manual_assisted',
        productHintId: parsed.productHintId,
      });

      if (turn.submittedOrder && turn.rawApprovalToken) {
        await notifySellerAndWorkflowsOnPendingOrder(req, turn.submittedOrder, turn.rawApprovalToken);
      }

      // Never return rawApprovalToken or reviewPageUrl to public customer callers
      res.json({
        replyText: turn.outboundMessage.body,
        selectedProductId: turn.conversation.selectedProductId,
        awaitingConfirmation: turn.conversation.awaitingConfirmation,
        collectedAttributes: turn.conversation.collectedAttributes,
        draftOrder: turn.draftOrder,
        submittedOrder: turn.submittedOrder,
      });
    } catch (err) {
      next(err);
    }
  });

  // One-time secure approval link endpoints
  app.get('/api/approvals/:token', approvalLimiter, async (req, res, next) => {
    try {
      const data = await getOrderByApprovalToken(req.params.token);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/approvals/:token/decide', approvalLimiter, async (req, res, next) => {
    try {
      const bodySchema = z.object({
        action: z.enum(['approve', 'reject']),
        sellerNote: z.string().max(400).optional(),
      });
      const { action, sellerNote } = bodySchema.parse(req.body);
      const updatedOrder = await decideOrderByToken(req.params.token, action, sellerNote);
      await notifyCustomerAndWorkflowsOnDecision(updatedOrder);
      res.json({ order: updatedOrder });
    } catch (err) {
      next(err);
    }
  });

  // WhatsApp Cloud API Webhook Verification (GET)
  app.get('/api/webhooks/whatsapp', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();

    if (
      mode === 'subscribe' &&
      verifyToken &&
      typeof token === 'string' &&
      safeCompareStrings(token, verifyToken)
    ) {
      res.status(200).send(typeof challenge === 'string' ? challenge : '');
      return;
    }
    res.status(403).json({ error: 'Webhook verification failed.' });
  });

  // WhatsApp Cloud API Inbound Webhook (POST)
  app.post('/api/webhooks/whatsapp', webhookLimiter, async (req: AuthenticatedRequest, res, next) => {
    try {
      const sigCheck = verifyWhatsAppWebhookSignature(
        req.rawBody,
        req.headers['x-hub-signature-256'] as string | undefined,
      );
      if (!sigCheck.valid) {
        res.status(401).json({ error: sigCheck.reason || 'Invalid signature.' });
        return;
      }

      const incoming = extractWhatsAppCloudMessages(req.body);
      const settings = await getSellerSettings();
      const processedResults: Array<{ messageId: string; status: string; orderCode?: string }> = [];

      for (const msg of incoming) {
        const claimed = await claimWebhookMessageId(msg.messageId, 'whatsapp_cloud');
        if (!claimed) {
          processedResults.push({ messageId: msg.messageId, status: 'duplicate_skipped' });
          continue;
        }

        const turn = await processCustomerMessage({
          customerPhone: msg.fromPhone,
          customerName: msg.customerName,
          messageText: msg.text,
          channel: 'whatsapp_cloud',
          externalMessageId: msg.messageId,
        });

        if (
          settings.whatsappMode === WHATSAPP_MODE.CLOUD_API ||
          (process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim())
        ) {
          const waSend = await sendWhatsAppCloudText(msg.fromPhone, turn.outboundMessage.body);
          if (!waSend.sent) {
            console.error('WhatsApp Cloud API outbound reply failed:', waSend.reason);
          }
        }

        if (turn.submittedOrder && turn.rawApprovalToken) {
          await notifySellerAndWorkflowsOnPendingOrder(req, turn.submittedOrder, turn.rawApprovalToken);
        }

        processedResults.push({
          messageId: msg.messageId,
          status: 'processed',
          orderCode: turn.submittedOrder?.orderCode,
        });
      }

      res.status(200).json({ received: true, results: processedResults });
    } catch (err) {
      next(err);
    }
  });

  // Self-hosted n8n Inbound Sales Bridge (authenticated via X-Webhook-Secret)
  app.post('/api/webhooks/n8n/inbound', webhookLimiter, async (req, res, next) => {
    try {
      const secret = req.headers['x-webhook-secret'] as string | undefined;
      if (!verifyN8nSharedSecret(secret)) {
        res.status(401).json({ error: 'Invalid or missing X-Webhook-Secret header.' });
        return;
      }

      const schema = z.object({
        messageId: z.string().trim().min(1).max(160),
        customerPhone: z.string().trim().min(3).max(40),
        customerName: z.string().trim().max(100).optional(),
        messageText: z.string().trim().min(1).max(2000),
        channel: z.enum(['whatsapp_cloud', 'manual_assisted']).default('manual_assisted'),
      });
      const parsed = schema.parse(req.body);

      const claimed = await claimWebhookMessageId(parsed.messageId, 'n8n_inbound');
      if (!claimed) {
        res.status(200).json({ duplicate: true, skipped: true });
        return;
      }

      const turn = await processCustomerMessage({
        customerPhone: parsed.customerPhone,
        customerName: parsed.customerName,
        messageText: parsed.messageText,
        channel: parsed.channel,
        externalMessageId: parsed.messageId,
      });

      let sellerAlert: { reviewPageUrl: string; n8nDispatched: boolean; whatsappNotified: boolean } | null = null;
      if (turn.submittedOrder && turn.rawApprovalToken) {
        sellerAlert = await notifySellerAndWorkflowsOnPendingOrder(
          req,
          turn.submittedOrder,
          turn.rawApprovalToken,
        );
      }

      res.status(200).json({
        duplicate: false,
        replyText: turn.outboundMessage.body,
        conversationId: turn.conversation.id,
        draftOrder: turn.draftOrder,
        submittedOrder: turn.submittedOrder,
        reviewPageUrl: sellerAlert?.reviewPageUrl ?? null,
      });
    } catch (err) {
      next(err);
    }
  });

  // Protected Seller API Routes
  app.get('/api/integrations/status', requireSellerAuth, (_req, res) => {
    res.json(getIntegrationStatus());
  });

  app.post('/api/integrations/test-whatsapp', requireSellerAuth, async (req, res, next) => {
    try {
      const schema = z.object({
        toPhone: z.string().trim().min(6).max(30),
        text: z.string().trim().min(1).max(500).default('StatusDesk Cloud API connection test succeeded.'),
      });
      const { toPhone, text } = schema.parse(req.body);
      const result = await sendWhatsAppCloudText(toPhone, text);
      if (!result.sent) {
        res.status(400).json({ sent: false, error: result.reason || 'Failed to send test message.' });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/settings', requireSellerAuth, async (_req, res, next) => {
    try {
      res.json(await getSellerSettings());
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/settings', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        storeName: z.string().trim().min(1).max(120).optional(),
        defaultCurrency: z.string().trim().min(3).max(6).optional(),
        whatsappMode: z.enum(['manual_assisted', 'cloud_api']).optional(),
        sellerWhatsAppNumber: z.string().trim().max(40).optional(),
        n8nOrderWebhookUrl: z.string().trim().max(500).optional(),
        n8nDecisionWebhookUrl: z.string().trim().max(500).optional(),
        autoNotifySeller: z.boolean().optional(),
      });
      const updates = schema.parse(req.body);
      res.json(await updateSellerSettings(updates, req.sellerActor || 'seller'));
    } catch (err) {
      next(err);
    }
  });

  // Products CRUD
  app.get('/api/products', requireSellerAuth, async (_req, res, next) => {
    try {
      res.json({ products: await listProducts(true) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/products/template', requireSellerAuth, async (req, res, next) => {
    try {
      const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
      if (format === 'xlsx') {
        const buffer = await buildSampleExcelBuffer();
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader('Content-Disposition', 'attachment; filename="products_template.xlsx"');
        res.send(buffer);
        return;
      }
      const csv = buildSampleCsv();
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="products_template.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/products', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = ProductInputSchema.parse(req.body);
      const created = await createProduct(parsed, req.sellerActor || 'seller');
      res.status(201).json({ product: created });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/products/:id', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = ProductInputSchema.partial().parse(req.body);
      const updated = await updateProduct(req.params.id, parsed, req.sellerActor || 'seller');
      res.json({ product: updated });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/products/:id', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      await deleteProduct(req.params.id, req.sellerActor || 'seller');
      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/products/import', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        format: z.enum(['csv', 'xlsx']),
        csvText: z.string().optional(),
        contentBase64: z.string().optional(),
      });
      const body = schema.parse(req.body);

      let rawRows: Array<Record<string, unknown>> = [];
      if (body.format === 'csv') {
        const csvStr = body.csvText ?? (body.contentBase64 ? Buffer.from(body.contentBase64, 'base64').toString('utf-8') : '');
        if (!csvStr.trim()) {
          throw new ValidationError('CSV content is empty.');
        }
        rawRows = parseCsvText(csvStr);
      } else {
        if (!body.contentBase64) {
          throw new ValidationError('Excel file content is required.');
        }
        const buf = Buffer.from(body.contentBase64, 'base64');
        rawRows = await parseExcelBuffer(buf);
      }

      if (rawRows.length === 0) {
        throw new ValidationError('No product rows found in the uploaded file.');
      }

      const { items, errors } = normalizeImportedRows(rawRows);
      if (items.length === 0) {
        res.status(400).json({ error: 'All rows failed validation.', errors });
        return;
      }

      const result = await upsertProductsBulk(items, req.sellerActor || 'seller_import');
      res.json({
        created: result.created,
        updated: result.updated,
        errors,
        products: result.products,
      });
    } catch (err) {
      next(err);
    }
  });

  // Conversations & Manual-Assisted / Simulator Sales Turn
  app.get('/api/conversations', requireSellerAuth, async (_req, res, next) => {
    try {
      res.json({ conversations: await listConversationsWithMessages() });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/conversations/simulate', requireSellerAuth, async (req, res, next) => {
    try {
      const schema = z.object({
        customerPhone: z.string().trim().min(3).max(40),
        customerName: z.string().trim().max(100).optional(),
        messageText: z.string().trim().min(1).max(2000),
        channel: z.enum(['manual_assisted', 'simulator']).default('manual_assisted'),
        productHintId: z.string().optional(),
        externalMessageId: z.string().trim().max(160).optional(),
      });
      const parsed = schema.parse(req.body);

      if (parsed.externalMessageId) {
        const claimed = await claimWebhookMessageId(parsed.externalMessageId, parsed.channel);
        if (!claimed) {
          res.status(200).json({ duplicate: true, skipped: true });
          return;
        }
      }

      const turn = await processCustomerMessage({
        customerPhone: parsed.customerPhone,
        customerName: parsed.customerName,
        messageText: parsed.messageText,
        channel: parsed.channel,
        productHintId: parsed.productHintId,
        externalMessageId: parsed.externalMessageId ?? null,
      });

      let sellerAlert: { reviewPageUrl: string; n8nDispatched: boolean; whatsappNotified: boolean } | null = null;
      if (turn.submittedOrder && turn.rawApprovalToken) {
        sellerAlert = await notifySellerAndWorkflowsOnPendingOrder(
          req,
          turn.submittedOrder,
          turn.rawApprovalToken,
        );
      }

      res.json({
        duplicate: false,
        ...turn,
        reviewPageUrl: sellerAlert?.reviewPageUrl ?? null,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/conversations/:id/reset', requireSellerAuth, async (req, res, next) => {
    try {
      const conv = await resetConversationSession(req.params.id);
      res.json({ conversation: conv });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/messages/:id/mark-sent', requireSellerAuth, async (req, res, next) => {
    try {
      const msg = await markOutboundMessageSent(req.params.id);
      res.json({ message: msg });
    } catch (err) {
      next(err);
    }
  });

  // Orders & Seller Approvals
  app.get('/api/orders', requireSellerAuth, async (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      res.json({ orders: await listOrders(status) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:id/decide', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const schema = z.object({
        action: z.enum(['approve', 'reject']),
        sellerNote: z.string().max(400).optional(),
      });
      const { action, sellerNote } = schema.parse(req.body);
      const updated = await decideOrderById(
        req.params.id,
        action,
        req.sellerActor || 'seller',
        sellerNote,
      );
      await notifyCustomerAndWorkflowsOnDecision(updated);
      res.json({ order: updated });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:id/approval-link', requireSellerAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { rawToken, expiresAt } = await issueFreshApprovalTokenForOrder(
        req.params.id,
        req.sellerActor || 'seller',
      );
      const links = buildApprovalLinks(getAppBaseUrl(req), rawToken);
      res.json({ ...links, expiresAt });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/orders/:id/mark-notified', requireSellerAuth, async (req, res, next) => {
    try {
      res.json({ order: await markOrderCustomerNotified(req.params.id) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/audit-logs', requireSellerAuth, async (_req, res, next) => {
    try {
      res.json({ logs: await listAuditLogs(80) });
    } catch (err) {
      next(err);
    }
  });

  // Downloadable deployment & n8n artifact bundle
  app.get('/api/exports/artifact/:name', requireSellerAuth, async (req, res, next) => {
    try {
      const allowedFiles: Record<string, { relPath: string; contentType: string }> = {
        'n8n-inbound.json': {
          relPath: 'n8n/1_whatsapp_inbound_sales_flow.json',
          contentType: 'application/json; charset=utf-8',
        },
        'n8n-seller-approval.json': {
          relPath: 'n8n/2_seller_approval_notification_flow.json',
          contentType: 'application/json; charset=utf-8',
        },
        'n8n-customer-decision.json': {
          relPath: 'n8n/3_customer_decision_notification_flow.json',
          contentType: 'application/json; charset=utf-8',
        },
        'render.yaml': {
          relPath: 'render.yaml',
          contentType: 'text/yaml; charset=utf-8',
        },
        'schema.sql': {
          relPath: 'database/schema.sql',
          contentType: 'text/sql; charset=utf-8',
        },
        'DEPLOYMENT.md': {
          relPath: 'DEPLOYMENT.md',
          contentType: 'text/markdown; charset=utf-8',
        },
      };

      const target = allowedFiles[req.params.name];
      if (!target) {
        res.status(404).json({ error: 'Artifact not found.' });
        return;
      }

      const fullPath = path.resolve(__dirname, target.relPath);
      if (!fullPath.startsWith(__dirname + path.sep)) {
        res.status(403).json({ error: 'Forbidden path.' });
        return;
      }

      const content = await fs.readFile(fullPath, 'utf-8');
      res.setHeader('Content-Type', target.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${req.params.name}"`);
      res.send(content);
    } catch (err) {
      next(err);
    }
  });

  // Safe error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: err.issues[0]?.message || 'Validation failed.',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }
    if (err instanceof ConflictError || err instanceof NotFoundError || err instanceof ValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StatusDesk server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.STATUSDESK_SKIP_LISTEN !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
