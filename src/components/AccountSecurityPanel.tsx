import { useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';

export function AccountSecurityPanel() {
  const { user, refreshUser } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Failed to update password.');
      setCurrentPassword('');
      setNewPassword('');
      setStatus({ type: 'ok', message: data.message });
    } catch (err) {
      setStatus({ type: 'error', message: err instanceof Error ? err.message : 'Error updating password.' });
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        body: JSON.stringify({ token: verifyToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Verification failed.');
      setVerifyToken('');
      setStatus({ type: 'ok', message: data.message });
      await refreshUser();
    } catch (err) {
      setStatus({ type: 'error', message: err instanceof Error ? err.message : 'Verification error.' });
    }
  };

  return (
    <div className="space-y-6 max-w-xl">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">Account Security</h1>
        <p className="text-sm text-[#A1A1AA]">
          Manage your password and email verification status.
        </p>
      </div>

      {status && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-xs ${
            status.type === 'ok'
              ? 'bg-[#06B6D4]/10 border-[#06B6D4]/25 text-[#A5F3FC]'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {status.type === 'ok' ? (
            <Check className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{status.message}</span>
        </div>
      )}

      <div className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-[#A1A1AA]">Email</span>
          <span className="text-[#FAFAFA]">{user?.email}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#A1A1AA]">Email Verified</span>
          <span className={user?.emailVerified ? 'text-[#06B6D4]' : 'text-amber-300'}>
            {user?.emailVerified ? 'Verified' : 'Pending'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#A1A1AA]">Role</span>
          <span className="font-mono text-xs text-[#FAFAFA]">{user?.role}</span>
        </div>
      </div>

      {!user?.emailVerified && (
        <form onSubmit={handleVerifyEmail} className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#FAFAFA]">Verify Email Token</h2>
          <input
            type="text"
            required
            value={verifyToken}
            onChange={(e) => setVerifyToken(e.target.value)}
            placeholder="Paste verification token"
            className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA]"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium bg-[#06B6D4] text-[#09090B] rounded-lg cursor-pointer"
          >
            Verify Email
          </button>
        </form>
      )}

      <form onSubmit={handleChangePassword} className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#FAFAFA]">Change Password</h2>
        <label className="block space-y-1.5 text-xs">
          <span className="text-[#A1A1AA]">Current Password</span>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm text-[#FAFAFA]"
          />
        </label>
        <label className="block space-y-1.5 text-xs">
          <span className="text-[#A1A1AA]">New Password (min 8 chars)</span>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm text-[#FAFAFA]"
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-sm font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white rounded-lg cursor-pointer"
        >
          {saving ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}
