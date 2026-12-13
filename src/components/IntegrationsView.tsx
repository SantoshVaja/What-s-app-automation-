import { CheckCircle2, Download, FileCode2, Info, Save, Shield } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { IntegrationStatus, SellerSettings } from '../../shared/types';
import { api } from '../lib/api';

interface IntegrationsViewProps {
  settings: SellerSettings;
  status: IntegrationStatus;
  onDataChanged: () => Promise<void>;
}

export function IntegrationsView({
  settings,
  status,
  onDataChanged,
}: IntegrationsViewProps) {
  const [form, setForm] = useState<SellerSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testPhone, setTestPhone] = useState(settings.sellerWhatsAppNumber || '');
  const [testingWa, setTestingWa] = useState(false);
  const [testWaResult, setTestWaResult] = useState<{ ok: boolean; msg: string } | null>(null);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      await api.updateSettings(form);
      setSavedNotice(true);
      await onDataChanged();
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  const artifacts = [
    {
      name: 'n8n-inbound.json',
      label: 'n8n Workflow 01: Inbound WhatsApp Sales Flow',
    },
    {
      name: 'n8n-seller-approval.json',
      label: 'n8n Workflow 02: Seller Approval Notification',
    },
    {
      name: 'n8n-customer-decision.json',
      label: 'n8n Workflow 03: Customer Decision Notification',
    },
    {
      name: 'render.yaml',
      label: 'Render Blueprint (Web + PostgreSQL + n8n)',
    },
    {
      name: 'schema.sql',
      label: 'Render PostgreSQL Schema (schema.sql)',
    },
    {
      name: 'DEPLOYMENT.md',
      label: 'Deployment & Credential Setup Checklist',
    },
  ];

  const webhookBaseUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="text-lg font-semibold text-slate-900">
          WhatsApp Modes, n8n Automation & Render Deployment
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure personal-safe Manual-Assisted mode or official WhatsApp Business Cloud API automation.
        </p>
      </div>

      {/* Honest WhatsApp Limitation & Free Mode Callout */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3.5">
        <Info className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="text-sm text-slate-700 space-y-1.5">
          <p className="font-semibold text-slate-900">
            100% Free Automation (No Paid APIs Required) & Personal WhatsApp Safety
          </p>
          <p>
            Use <strong>Auto-Chat Link</strong> (in the <strong>Catalog</strong> tab) on your WhatsApp Status—buyers tap your link, answer every product-specific question automatically using StatusDesk&apos;s free built-in engine (zero OpenAI or paid WhatsApp API fees), and send their confirmed order to your personal WhatsApp and Orders queue.
          </p>
          <p className="text-xs text-slate-500">
            Standard personal WhatsApp numbers cannot receive automated server webhooks. For direct in-WhatsApp auto-replies, Meta offers a free Cloud API tier (1,000 service conversations/month) using a dedicated business number.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Settings Form */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <h2 className="text-base font-semibold text-slate-900">Store & Webhook Configuration</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Store Name</label>
              <input
                type="text"
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Default Currency
              </label>
              <input
                type="text"
                value={form.defaultCurrency}
                onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              WhatsApp Integration Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm({ ...form, whatsappMode: 'manual_assisted' })}
                className={`p-3.5 text-left border rounded-lg transition-colors ${
                  form.whatsappMode === 'manual_assisted'
                    ? 'border-emerald-700 bg-emerald-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">Manual-Assisted Mode</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Personal WhatsApp stays active. AI drafts replies for one-click sending.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, whatsappMode: 'cloud_api' })}
                className={`p-3.5 text-left border rounded-lg transition-colors ${
                  form.whatsappMode === 'cloud_api'
                    ? 'border-emerald-700 bg-emerald-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">WhatsApp Cloud API</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Automatic inbound & outbound messaging via official Meta Graph API.
                </p>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Seller Notification WhatsApp Number (International digits, e.g. 15551234567)
            </label>
            <input
              type="text"
              value={form.sellerWhatsAppNumber}
              onChange={(e) => setForm({ ...form, sellerWhatsAppNumber: e.target.value })}
              placeholder="15551234567"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              n8n Order Pending Webhook URL
            </label>
            <input
              type="url"
              value={form.n8nOrderWebhookUrl}
              onChange={(e) => setForm({ ...form, n8nOrderWebhookUrl: e.target.value })}
              placeholder="https://your-n8n.onrender.com/webhook/statusdesk-order-pending"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              n8n Customer Decision Webhook URL
            </label>
            <input
              type="url"
              value={form.n8nDecisionWebhookUrl}
              onChange={(e) => setForm({ ...form, n8nDecisionWebhookUrl: e.target.value })}
              placeholder="https://your-n8n.onrender.com/webhook/statusdesk-order-decided"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          {error && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          {savedNotice && (
            <div className="p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Settings saved.
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        {/* Readiness & Downloadable Pack */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">Server Environment Readiness</h2>
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">AI Sales Engine</span>
                <span className="font-mono text-xs font-semibold text-slate-900 uppercase">
                  {status.aiProvider}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">OpenAI Key (`OPENAI_API_KEY`)</span>
                <span className={status.openaiConfigured ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {status.openaiConfigured ? 'Configured' : 'Not Set'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">WhatsApp Cloud API Keys</span>
                <span className={status.whatsappCloudConfigured ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {status.whatsappCloudConfigured ? 'Configured' : 'Manual Mode'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-600">Meta Webhook HMAC Secret</span>
                <span className={status.whatsappWebhookSecretConfigured ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {status.whatsappWebhookSecretConfigured ? 'Configured' : 'Not Set'}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-600">Render PostgreSQL (`DATABASE_URL`)</span>
                <span className={status.postgresUrlConfigured ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                  {status.postgresUrlConfigured ? 'Configured' : 'Local Preview Store'}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 space-y-2">
              <p className="font-medium text-slate-700">Webhook Endpoints:</p>
              <p className="font-mono break-all">WhatsApp: {webhookBaseUrl}/api/webhooks/whatsapp</p>
              <p className="font-mono break-all">n8n Inbound: {webhookBaseUrl}/api/webhooks/n8n/inbound</p>
              <div className="pt-2 border-t border-slate-100 space-y-1 text-slate-600">
                <p className="font-semibold text-slate-800">To activate automatic WhatsApp replies:</p>
                <p>1. Deploy to Render or publish this app to get a public HTTPS URL.</p>
                <p>2. In Meta App Dashboard → WhatsApp → Configuration, paste the WhatsApp Callback URL above, enter your WHATSAPP_VERIFY_TOKEN, and subscribe to the <span className="font-mono">messages</span> field.</p>
                <p>3. Add WHATSAPP_APP_SECRET, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and OPENAI_API_KEY in environment secrets, then switch mode to WhatsApp Cloud API.</p>
              </div>
              {status.whatsappCloudConfigured && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <p className="font-semibold text-slate-800">Test Outbound Cloud API Send</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={testPhone}
                      onChange={(e) => setTestPhone(e.target.value)}
                      placeholder="Recipient phone (e.g. 919408004484)"
                      className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={testingWa || !testPhone.trim()}
                      onClick={async () => {
                        setTestingWa(true);
                        setTestWaResult(null);
                        try {
                          const r = await api.testWhatsAppCloud(testPhone.trim());
                          setTestWaResult({
                            ok: true,
                            msg: `Sent! Message ID: ${r.externalMessageId || 'ok'}`,
                          });
                        } catch (err) {
                          setTestWaResult({
                            ok: false,
                            msg: err instanceof Error ? err.message : 'Test send failed.',
                          });
                        } finally {
                          setTestingWa(false);
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      {testingWa ? 'Sending...' : 'Test Send'}
                    </button>
                  </div>
                  {testWaResult && (
                    <p className={testWaResult.ok ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                      {testWaResult.msg}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">
                n8n & Render Deployment Bundle
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Download the import-ready n8n workflow JSONs, PostgreSQL DDL, and Render blueprint.
            </p>
            <div className="divide-y divide-slate-100">
              {artifacts.map((art) => (
                <button
                  key={art.name}
                  type="button"
                  onClick={() =>
                    api.downloadAuthenticatedFile(
                      `/api/exports/artifact/${encodeURIComponent(art.name)}`,
                      art.name,
                    )
                  }
                  className="w-full py-2.5 flex items-center justify-between gap-2 text-left text-xs font-medium text-slate-700 hover:text-emerald-700"
                >
                  <span>{art.label}</span>
                  <Download className="w-3.5 h-3.5 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
