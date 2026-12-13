# StatusDesk — Render, n8n & WhatsApp Deployment Guide

## 1. WhatsApp Integration Modes (Important Distinction)

Personal WhatsApp accounts do **not** have an official automation API. Unofficial WhatsApp Web scrapers risk permanent account bans and break frequently. StatusDesk supports two clean, policy-compliant modes:

1. **Manual-Assisted Mode (Recommended to keep your personal WhatsApp)**
   - Your personal WhatsApp stays on your phone untouched.
   - Paste or forward customer inquiries into the **Sales Desk & Simulator** inbox (or route via a helper webhook).
   - The AI checks live database stock and prices, asks the right product questions, builds the order summary, and prepares the exact reply.
   - Click **Copy Reply** or **Send in WhatsApp (`wa.me`)** to send the message from your personal WhatsApp in one tap.

2. **WhatsApp Business Cloud API Mode (Full Automatic Messaging)**
   - Uses Meta's official Graph API + webhook signature validation (`X-Hub-Signature-256`).
   - Requires a dedicated business phone number registered in **Meta for Developers → WhatsApp → API Setup** (cannot be actively logged into the personal WhatsApp mobile app on the same number).

---

## 2. Where to Obtain Required Credentials

| Variable | Where to Get It |
| --- | --- |
| `OPENAI_API_KEY` | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) → Create new secret key |
| `SELLER_ADMIN_PASSWORD` | Choose a strong admin password for your Seller Dashboard |
| `DATABASE_URL` | Render Dashboard → PostgreSQL service → **Internal / External Database URL** (run `database/schema.sql` against it) |
| `WHATSAPP_VERIFY_TOKEN` | Any random secret string you choose; enter the same value in Meta Webhook Verify Token |
| `WHATSAPP_APP_SECRET` | Meta App Dashboard → **App Settings → Basic → App Secret** |
| `WHATSAPP_ACCESS_TOKEN` | Meta App Dashboard → **WhatsApp → API Setup → Permanent System User Token** |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta App Dashboard → **WhatsApp → API Setup → Phone Number ID** |

---

## 3. Deploying on Render

1. Push this project to GitHub/GitLab and connect the repository in Render (**New → Blueprint** using `render.yaml`).
2. Render provisions:
   - `statusdesk-sales-app` (Node.js + Express web service)
   - `statusdesk-postgres` (Render PostgreSQL database)
   - `statusdesk-n8n` (Self-hosted n8n instance)
3. Apply the SQL schema to your Render PostgreSQL instance:
   ```bash
   psql "$DATABASE_URL" -f database/schema.sql
   ```
4. Set your secret environment variables in Render (`OPENAI_API_KEY`, `SELLER_ADMIN_PASSWORD`, `APP_URL`, and optional WhatsApp Cloud API keys).
5. In **n8n**, import the 3 workflow files from `/n8n/`:
   - `1_whatsapp_inbound_sales_flow.json`
   - `2_seller_approval_notification_flow.json`
   - `3_customer_decision_notification_flow.json`
6. Copy the n8n Production Webhook URLs into StatusDesk **Settings / Integrations** (`N8N_ORDER_WEBHOOK_URL` and `N8N_DECISION_WEBHOOK_URL`).

---

## 4. Pre-Launch Verification Checklist

- [ ] `GET /api/health` returns `{"ok": true}`
- [ ] Seller password configured (`SELLER_ADMIN_PASSWORD` or first-run claim)
- [ ] Products uploaded via CSV/Excel or Manual Editor with custom `questionSchema`
- [ ] Multi-customer simulator tested with two simultaneous customers buying different products
- [ ] Confirmed order enters `pending_approval` without deducting stock
- [ ] Seller approval link deducts stock once and rejects reuse / expired tokens
- [ ] Seller rejection leaves stock untouched and prepares customer rejection notice
