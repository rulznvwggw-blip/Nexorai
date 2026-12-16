import { useCallback, useEffect, useState } from 'react';
import { Copy, Check, Plus, RefreshCw, Trash2, AlertCircle } from 'lucide-react';

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  status: 'active' | 'revoked';
  usageLimitIdr: number | null;
  usedIdr: number;
  requestCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Never';
  try {
    return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ApiKeysPanel() {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [limitIdr, setLimitIdr] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<{ name: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const loadKeys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/dashboard/keys', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Failed to load keys.');
      setKeys(data.keys || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load API keys.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const parsedLimit = limitIdr.trim() ? Math.trunc(Number(limitIdr)) : null;
      const res = await fetch('/api/dashboard/keys', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'nexora-web' },
        body: JSON.stringify({ name: name.trim(), usageLimitIdr: parsedLimit }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Failed to create API key.');
      setRevealedSecret({ name: data.apiKey.name, secret: data.secret });
      setName('');
      setLimitIdr('');
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create key.');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-Requested-With': 'nexora-web' },
      });
      if (!res.ok) throw new Error('Failed to revoke key.');
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke key.');
    }
  };

  const handleRotate = async (id: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/keys/${encodeURIComponent(id)}/rotate`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'nexora-web' },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Failed to regenerate key.');
      setRevealedSecret({ name: data.apiKey.name, secret: data.secret });
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rotate key.');
    }
  };

  const copySecret = async () => {
    if (!revealedSecret) return;
    await navigator.clipboard.writeText(revealedSecret.secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-semibold text-[#FAFAFA]">API Keys</h1>
        <p className="text-sm text-[#A1A1AA]">
          Generated on the server with cryptographically secure randomness. Only SHA-256 hashes are
          stored; secrets are displayed once at creation.
        </p>
      </div>

      {revealedSecret && (
        <div className="bg-[#141418] border border-[#06B6D4]/50 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-[#FAFAFA]">
              Save your secret key for &ldquo;{revealedSecret.name}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setRevealedSecret(null)}
              className="text-xs text-[#A1A1AA] hover:text-[#FAFAFA] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-[#A1A1AA]">
            This secret will not be shown again. Store it securely in your environment variables.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2.5 font-mono text-xs sm:text-sm text-[#06B6D4] overflow-x-auto">
              {revealedSecret.secret}
            </code>
            <button
              type="button"
              onClick={() => void copySecret()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-lg cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="bg-[#141418] border border-[#27272A] rounded-xl p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
      >
        <label className="flex-1 space-y-1.5 text-xs">
          <span className="text-[#A1A1AA]">Key Name</span>
          <input
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Production App"
            className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
          />
        </label>
        <label className="sm:w-44 space-y-1.5 text-xs">
          <span className="text-[#A1A1AA]">Usage Limit IDR (Optional)</span>
          <input
            type="number"
            min="0"
            value={limitIdr}
            onChange={(e) => setLimitIdr(e.target.value)}
            placeholder="Unlimited"
            className="w-full px-3 py-2 bg-[#09090B] border border-[#27272A] rounded-lg text-sm font-mono text-[#FAFAFA] focus:outline-none focus:border-[#8B5CF6]"
          />
        </label>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-60 text-white rounded-lg cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? 'Creating...' : 'Create API Key'}</span>
        </button>
      </form>

      <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#A1A1AA]">Loading API keys...</div>
        ) : keys.length === 0 ? (
          <div className="p-8 text-sm text-[#A1A1AA]">
            No API keys created yet. Generate your first <code className="font-mono text-[#FAFAFA]">sk-nexora-...</code> key above.
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Prefix</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium hidden md:table-cell">Requests</th>
                <th className="py-3 px-4 font-medium hidden lg:table-cell">Created</th>
                <th className="py-3 px-4 font-medium hidden lg:table-cell">Last Used</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-sm">
              {keys.map((key) => (
                <tr key={key.id} className="hover:bg-[#1A1A20]">
                  <td className="py-3 px-4 font-medium text-[#FAFAFA] whitespace-nowrap">{key.name}</td>
                  <td className="py-3 px-4 font-mono text-xs text-[#A1A1AA] whitespace-nowrap">{key.keyPrefix}</td>
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    <span className={key.status === 'active' ? 'text-[#06B6D4]' : 'text-rose-400'}>
                      {key.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#A1A1AA] hidden md:table-cell">
                    {key.requestCount}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#A1A1AA] hidden lg:table-cell whitespace-nowrap">
                    {formatDate(key.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-xs text-[#A1A1AA] hidden lg:table-cell whitespace-nowrap">
                    {formatDate(key.lastUsedAt)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRotate(key.id)}
                        title="Regenerate API Key"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#09090B] hover:bg-[#27272A] border border-[#27272A] rounded-md text-[#FAFAFA] cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Rotate</span>
                      </button>
                      {key.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(key.id)}
                          title="Revoke API Key"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#09090B] hover:bg-rose-500/20 border border-[#27272A] rounded-md text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
