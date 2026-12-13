import type { Order } from '../shared/types.ts';

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    // Block cloud metadata & loopback/private ranges against SSRF
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function sendWhatsAppCloudText(
  toPhone: string,
  text: string,
): Promise<{ sent: boolean; externalMessageId?: string; reason?: string }> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';

  if (!accessToken || !phoneNumberId) {
    return { sent: false, reason: 'WhatsApp Cloud API credentials are not configured.' };
  }

  const recipient = toPhone.replace(/[^\d]/g, '');
  if (!recipient) {
    return { sent: false, reason: 'Invalid recipient phone number.' };
  }

  const endpoint = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipient,
      type: 'text',
      text: { body: text },
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    return { sent: false, reason: `Meta API ${resp.status}: ${body.slice(0, 200)}` };
  }

  const data = (await resp.json()) as { messages?: Array<{ id: string }> };
  return {
    sent: true,
    externalMessageId: data.messages?.[0]?.id,
  };
}

export async function dispatchN8nWebhook(
  webhookUrl: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<{ dispatched: boolean; reason?: string }> {
  const trimmed = webhookUrl.trim();
  if (!trimmed) {
    return { dispatched: false, reason: 'Webhook URL not configured.' };
  }
  if (!isSafeWebhookUrl(trimmed)) {
    return { dispatched: false, reason: 'Webhook URL rejected by network safety policy.' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const sharedSecret = process.env.N8N_API_SHARED_SECRET?.trim();
  if (sharedSecret) {
    headers['X-Webhook-Secret'] = sharedSecret;
  }

  try {
    const resp = await fetch(trimmed, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        event,
        timestamp: new Date().toISOString(),
        ...payload,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return { dispatched: false, reason: `n8n responded with HTTP ${resp.status}` };
    }
    return { dispatched: true };
  } catch (err) {
    return {
      dispatched: false,
      reason: err instanceof Error ? err.message : 'Failed to reach n8n webhook.',
    };
  }
}

export function buildApprovalLinks(
  appUrl: string,
  rawApprovalToken: string,
): {
  reviewPageUrl: string;
  apiApproveEndpoint: string;
} {
  const base = appUrl.replace(/\/+$/, '');
  return {
    reviewPageUrl: `${base}/?approveToken=${encodeURIComponent(rawApprovalToken)}`,
    apiApproveEndpoint: `${base}/api/approvals/${encodeURIComponent(rawApprovalToken)}/decide`,
  };
}

export function buildSellerNotificationSummary(
  order: Order,
  reviewPageUrl: string,
): string {
  const attrs = Object.entries(order.collectedAttributes)
    .filter(([k]) => k !== 'quantity')
    .map(([k, v]) => `- ${k}: ${v}`)
    .join('\n');

  return [
    `New Order Pending Approval: ${order.orderCode}`,
    `Customer: ${order.customerName} (${order.customerPhone})`,
    `Product: ${order.productName} (${order.productSku})`,
    attrs || '- Standard configuration',
    `Quantity: ${order.quantity}`,
    `Total: ${order.currency} ${order.totalAmount.toFixed(2)}`,
    ``,
    `Review & Approve/Reject (one-time secure link):`,
    reviewPageUrl,
  ].join('\n');
}

export interface ExtractedCloudApiMessage {
  messageId: string;
  fromPhone: string;
  customerName: string;
  text: string;
}

export function extractWhatsAppCloudMessages(body: unknown): ExtractedCloudApiMessage[] {
  const results: ExtractedCloudApiMessage[] = [];
  if (!body || typeof body !== 'object') return results;

  const entryList = (body as { entry?: unknown[] }).entry;
  if (!Array.isArray(entryList)) return results;

  for (const entry of entryList) {
    const changes = (entry as { changes?: unknown[] }).changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> }).value;
      if (!value) continue;
      const contacts = Array.isArray(value.contacts)
        ? (value.contacts as Array<{ wa_id?: string; profile?: { name?: string } }>)
        : [];
      const messages = Array.isArray(value.messages)
        ? (value.messages as Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
          }>)
        : [];

      for (const msg of messages) {
        if (!msg.id || !msg.from || msg.type !== 'text' || !msg.text?.body) continue;
        const matchedContact = contacts.find((c) => c.wa_id === msg.from);
        results.push({
          messageId: msg.id,
          fromPhone: msg.from,
          customerName: matchedContact?.profile?.name || msg.from,
          text: msg.text.body,
        });
      }
    }
  }
  return results;
}
