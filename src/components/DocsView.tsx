import { ArrowLeft } from 'lucide-react';
import { CodeExamples } from './CodeExamples.tsx';

interface DocsViewProps {
  embedded?: boolean;
  onBack?: () => void;
}

const ERROR_CODES = [
  { code: '401', name: 'invalid_api_key', desc: 'Missing, revoked, or invalid NEXORA API key.' },
  { code: '402', name: 'insufficient_balance', desc: 'Customer prepaid IDR balance is below minimum required threshold.' },
  { code: '404', name: 'model_not_found', desc: 'Requested model is not synchronized or enabled in 9Router.' },
  { code: '429', name: 'rate_limit_error', desc: 'Too many requests in the current time window.' },
  { code: '503', name: 'gateway_not_activated', desc: 'Upstream 9Router proxy or billing middleware is pending activation.' },
];

export function DocsView({ embedded = false, onBack }: DocsViewProps) {
  const apiBaseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/v1`
      : '/v1';

  return (
    <div className={embedded ? 'space-y-10' : 'min-h-screen bg-[#09090B] text-[#FAFAFA]'}>
      {!embedded && (
        <header className="sticky top-0 z-30 bg-[#09090B]/90 backdrop-blur-md border-b border-[#27272A]">
          <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to NEXORA AI</span>
            </button>
            <span className="font-display text-sm font-semibold text-[#FAFAFA]">Documentation</span>
          </div>
        </header>
      )}

      <div className={embedded ? 'space-y-10' : 'max-w-5xl mx-auto px-5 sm:px-8 py-12 space-y-12'}>
        <section className="space-y-3">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#FAFAFA]">
            API Documentation
          </h1>
          <p className="text-sm sm:text-base text-[#A1A1AA] max-w-2xl leading-relaxed">
            NEXORA AI exposes an OpenAI-compatible REST interface backed by your private 9Router
            gateway. Upstream provider credentials are never revealed to clients.
          </p>
        </section>

        <section className="space-y-3 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">01. Getting Started &amp; Base URL</h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Replace your OpenAI client base URL with your deployed NEXORA AI domain:
          </p>
          <div className="bg-[#141418] border border-[#27272A] rounded-lg px-4 py-3 font-mono text-sm text-[#06B6D4] overflow-x-auto">
            {apiBaseUrl}
          </div>
        </section>

        <section className="space-y-3 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">02. Authentication</h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Include your customer API key in the <code className="font-mono text-[#FAFAFA]">Authorization</code> header
            using the Bearer scheme. Keys are generated in Phase 3 using cryptographically secure
            random bytes and stored strictly as SHA-256 hashes.
          </p>
          <div className="bg-[#141418] border border-[#27272A] rounded-lg px-4 py-3 font-mono text-xs sm:text-sm text-[#FAFAFA] overflow-x-auto">
            Authorization: Bearer sk-nexora-xxxxxxxx
          </div>
        </section>

        <section className="space-y-4 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">03. Chat Completions</h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Endpoint: <code className="font-mono text-[#FAFAFA]">POST /v1/chat/completions</code>.
            Only model IDs synchronized and enabled from 9Router are accepted.
          </p>
          <CodeExamples compact={embedded} />
        </section>

        <section className="space-y-3 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">04. Streaming &amp; Billing Safety</h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Streaming responses require verifiable token usage accounting from the upstream 9Router
            gateway. NEXORA AI never fabricates token counts—if a provider stream does not return
            final usage metadata, streaming is gated until verified accounting is active (Phase 4).
          </p>
        </section>

        <section className="space-y-3 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">05. Available Models</h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Query <code className="font-mono text-[#FAFAFA]">GET /v1/models</code> or{' '}
            <code className="font-mono text-[#FAFAFA]">GET /api/models</code> to inspect the exact
            models currently returned by your configured 9Router instance.
          </p>
        </section>

        <section className="space-y-3 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">06. Usage &amp; Prepaid Billing Formula</h2>
          <div className="bg-[#141418] border border-[#27272A] rounded-xl p-5 font-mono text-xs sm:text-sm text-[#E4E4E7] space-y-2 overflow-x-auto">
            <p>input_cost  = (input_tokens  / 1,000,000) × input_price_per_1m</p>
            <p>output_cost = (output_tokens / 1,000,000) × output_price_per_1m</p>
            <p className="text-[#06B6D4]">total_cost  = input_cost + output_cost</p>
          </div>
        </section>

        <section className="space-y-4 border-t border-[#27272A] pt-8">
          <h2 className="font-display text-lg font-semibold text-[#FAFAFA]">07. Error Codes</h2>
          <div className="bg-[#141418] border border-[#27272A] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#27272A] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 font-medium">HTTP</th>
                  <th className="py-3 px-4 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-sm">
                {ERROR_CODES.map((row) => (
                  <tr key={row.code}>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#FAFAFA]">{row.code}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#8B5CF6]">{row.name}</td>
                    <td className="py-3 px-4 text-[#A1A1AA]">{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
