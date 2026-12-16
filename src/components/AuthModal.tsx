import { useState } from 'react';
import { X, AlertCircle, Check, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'bootstrap';

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const { login, register, bootstrapAdmin, adminProvisioned } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'login') {
        await login({ email, password, rememberMe });
        onSuccess();
      } else if (mode === 'register') {
        const res = await register({ email, password, displayName });
        if (res.emailNotice) {
          setNotice(res.emailNotice);
        }
        onSuccess();
      } else if (mode === 'bootstrap') {
        await bootstrapAdmin({ email, password, displayName });
        onSuccess();
      } else if (mode === 'forgot') {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || 'Unable to send reset email.');
        setNotice(data.message);
      } else if (mode === 'reset') {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || 'Reset failed.');
        setNotice(data.message);
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-md bg-[#141418] border border-[#27272A] rounded-xl p-6 sm:p-8 space-y-6">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute top-4 right-4 p-2 text-[#A1A1AA] hover:text-[#FAFAFA] rounded-lg hover:bg-[#27272A]/60 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5 pr-8">
          <h2 className="font-display text-2xl font-semibold text-[#FAFAFA]">
            {mode === 'login' && 'Sign in to NEXORA AI'}
            {mode === 'register' && 'Create your account'}
            {mode === 'forgot' && 'Forgot password'}
            {mode === 'reset' && 'Reset password'}
            {mode === 'bootstrap' && 'First-run Admin Setup'}
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            {mode === 'login' && 'Use your NEXORA AI email and password.'}
            {mode === 'register' && 'Accounts start with role user and Rp0 prepaid balance.'}
            {mode === 'forgot' && 'Request a password reset link if SMTP is configured.'}
            {mode === 'reset' && 'Enter your reset token and a new password.'}
            {mode === 'bootstrap' && 'Claim the single administrator account for this server. This form locks permanently after use.'}
          </p>
        </div>

        {(mode === 'login' || mode === 'register') && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#09090B] border border-[#27272A] rounded-lg">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'login' ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 text-xs font-medium rounded-md cursor-pointer ${
                mode === 'register' ? 'bg-[#27272A] text-[#FAFAFA]' : 'text-[#A1A1AA]'
              }`}
            >
              Register
            </button>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#06B6D4]/10 border border-[#06B6D4]/25 text-xs text-[#A5F3FC]">
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {(mode === 'register' || mode === 'bootstrap') && (
            <label className="block space-y-1.5 text-xs">
              <span className="text-[#A1A1AA]">Full Name</span>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3.5 py-2.5 bg-[#09090B] border border-[#27272A] rounded-lg text-sm text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
              />
            </label>
          )}

          {mode !== 'reset' && (
            <label className="block space-y-1.5 text-xs">
              <span className="text-[#A1A1AA]">Email Address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 bg-[#09090B] border border-[#27272A] rounded-lg text-sm text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
              />
            </label>
          )}

          {mode === 'reset' && (
            <label className="block space-y-1.5 text-xs">
              <span className="text-[#A1A1AA]">Reset Token</span>
              <input
                type="text"
                required
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                placeholder="Paste reset token"
                className="w-full px-3.5 py-2.5 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
              />
            </label>
          )}

          {mode !== 'forgot' && (
            <label className="block space-y-1.5 text-xs">
              <span className="text-[#A1A1AA]">
                {mode === 'reset' ? 'New Password' : 'Password'}
              </span>
              <input
                type="password"
                required
                minLength={mode === 'login' ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'login' ? 'Enter password' : 'Minimum 8 characters'}
                className="w-full px-3.5 py-2.5 bg-[#09090B] border border-[#27272A] rounded-lg text-sm text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
              />
            </label>
          )}

          {mode === 'login' && (
            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-2 text-[#A1A1AA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-[#27272A] bg-[#09090B] accent-[#8B5CF6]"
                />
                <span>Remember me</span>
              </label>
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-[#06B6D4] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer"
          >
            {submitting
              ? 'Processing...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account'
                  : mode === 'forgot'
                    ? 'Request Reset Link'
                    : mode === 'reset'
                      ? 'Reset Password'
                      : 'Create Administrator Account'}
          </button>
        </form>

        <div className="pt-4 border-t border-[#27272A] space-y-2 text-xs text-[#A1A1AA]">
          {(mode === 'forgot' || mode === 'reset' || mode === 'bootstrap') && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="text-[#06B6D4] hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          )}

          {!adminProvisioned && mode === 'login' && (
            <button
              type="button"
              onClick={() => switchMode('bootstrap')}
              className="flex items-center gap-2 text-[#8B5CF6] hover:underline cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Claim initial administrator account</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
