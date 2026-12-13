import { Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, setAuthToken } from '../lib/api';

interface AuthGateProps {
  setupRequired: boolean;
  envOverrideActive: boolean;
  onAuthenticated: () => void;
}

export function AuthGate({ setupRequired, envOverrideActive, onAuthenticated }: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (setupRequired) {
      if (password.length < 8) {
        setError('Please choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const resp = setupRequired ? await api.setupAdmin(password) : await api.login(password);
      setAuthToken(resp.token);
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            {setupRequired ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {setupRequired ? 'Claim Seller Console' : 'StatusDesk Seller Sign In'}
            </h1>
            <p className="text-sm text-slate-500">
              {setupRequired
                ? 'Set your initial seller password to secure catalog and order approvals.'
                : envOverrideActive
                  ? 'Sign in with your configured SELLER_ADMIN_PASSWORD.'
                  : 'Enter your seller password to access orders and products.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="seller-password" className="block text-sm font-medium text-slate-700 mb-1.5">
              {setupRequired ? 'Create Admin Password' : 'Admin Password'}
            </label>
            <input
              id="seller-password"
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
            />
          </div>

          {setupRequired && (
            <div>
              <label htmlFor="seller-password-confirm" className="block text-sm font-medium text-slate-700 mb-1.5">
                Confirm Password
              </label>
              <input
                id="seller-password-confirm"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
              />
            </div>
          )}

          {error && (
            <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {submitting
              ? 'Verifying...'
              : setupRequired
                ? 'Set Password & Open Dashboard'
                : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
          Session tokens are held strictly in memory and cleared when you close this tab. For Render production deployments, set{' '}
          <span className="font-mono text-slate-700">SELLER_ADMIN_PASSWORD</span> in your environment settings.
        </p>
      </div>
    </div>
  );
}
