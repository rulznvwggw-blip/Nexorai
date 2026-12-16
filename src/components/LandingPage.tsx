import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Server,
  Shield,
  Layers,
  Wallet,
  KeyRound,
  Cpu,
} from 'lucide-react';
import { Navbar } from './Navbar.tsx';
import { CodeExamples } from './CodeExamples.tsx';
import { ModelCatalog } from './ModelCatalog.tsx';
import type { ConfigStatus, ModelsApiResponse } from '../types/marketplace.ts';

interface LandingPageProps {
  configStatus: ConfigStatus | null;
  modelsData: ModelsApiResponse | null;
  modelsLoading: boolean;
  onRefreshModels: () => void;
  onOpenAuth: () => void;
  onGoDashboard: () => void;
  onGoDocs: () => void;
  onGoHome: () => void;
}

const ADVANTAGES = [
  {
    index: '01.',
    title: 'Single OpenAI-Compatible Endpoint',
    description:
      'Replace base_url and use one sk-nexora key across existing SDKs, clients, and automation workflows without rewriting integration code.',
  },
  {
    index: '02.',
    title: 'Server-Verified 9Router Upstream',
    description:
      'Every request passes through authentication, balance validation, and usage accounting before reaching your private 9Router VPS gateway.',
  },
  {
    index: '03.',
    title: 'Prepaid Billing Without Negative Balances',
    description:
      'Costs are calculated strictly from actual input and output tokens multiplied by database-backed rates inside atomic transactions.',
  },
  {
    index: '04.',
    title: 'Zero Fake Models or Hidden Secrets',
    description:
      'Master provider keys stay exclusively on the server. Only models actually returned by 9Router are listed and enabled for customers.',
  },
];

const ARCHITECTURE_STEPS = [
  { label: 'Customer Application', detail: 'OpenAI SDK / HTTP client' },
  { label: 'NEXORA API', detail: 'POST /v1/chat/completions' },
  { label: 'Authentication & Key Hash', detail: 'SHA-256 verification' },
  { label: 'Balance Validation', detail: 'Prepaid IDR sufficiency check' },
  { label: 'Billing Middleware', detail: 'Atomic token accounting' },
  { label: '9Router Gateway', detail: 'Private VPS upstream' },
  { label: 'AI Provider', detail: 'Actual upstream model response' },
];

const FAQ_ITEMS = [
  {
    q: 'Why are no AI models listed right now?',
    a: 'NEXORA AI never displays fake or hardcoded models. Once your 9Router base URL and API key are configured on the server in Phase 2, live models and providers will synchronize directly from your VPS gateway.',
  },
  {
    q: 'How is billing calculated?',
    a: 'Every completed request uses exact token counts from the gateway response: Input cost = (input_tokens / 1,000,000) × input price per 1M tokens. Output cost = (output_tokens / 1,000,000) × output price per 1M tokens. Total cost is deducted atomically from your prepaid balance.',
  },
  {
    q: 'Are QRIS deposits active?',
    a: 'Not yet. Payment gateway integration (webhook signature verification, idempotency, and automatic settlement) is scheduled for Phase 5. No mock QRIS codes or fake payment confirmations are shown.',
  },
  {
    q: 'Can customers see my 9Router upstream API key or URL?',
    a: 'No. Upstream credentials remain strictly in server-side environment variables and are never sent to the browser or exposed in API responses.',
  },
  {
    q: 'Where is the PostgreSQL database schema?',
    a: 'A complete 11-table PostgreSQL migration is included at database/schema.sql ready for your VPS deployment. During development in this preview environment, Firebase Firestore free tier is used to keep additional cost at Rp0.',
  },
];

export function LandingPage({
  configStatus,
  modelsData,
  modelsLoading,
  onRefreshModels,
  onOpenAuth,
  onGoDashboard,
  onGoDocs,
  onGoHome,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [imgError, setImgError] = useState(false);

  const liveModels = modelsData?.models ?? [];
  const liveProviders = modelsData?.providers ?? [];

  return (
    <div className="min-h-screen bg-[#070709] text-[#F8FAFC] flex flex-col">
      <Navbar
        onOpenAuth={onOpenAuth}
        onGoDashboard={onGoDashboard}
        onGoHome={onGoHome}
      />

      <main className="flex-1">
        {/* Hero Section with subtle ambient glow & architectural grid */}
        <section className="relative overflow-hidden border-b border-white/[0.06]">
          <div className="absolute inset-0 pro-grid-bg opacity-60 pointer-events-none" aria-hidden="true" />
          <div
            className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[420px] rounded-full bg-[#8B5CF6]/15 blur-[120px] pointer-events-none"
            aria-hidden="true"
          />
          <div
            className="absolute top-10 right-0 w-[380px] h-[320px] rounded-full bg-[#06B6D4]/10 blur-[100px] pointer-events-none"
            aria-hidden="true"
          />

          <div className="relative max-w-6xl mx-auto px-5 sm:px-8 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-[#06B6D4]/10 border border-[#06B6D4]/25 text-xs font-medium text-[#06B6D4]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#06B6D4]" aria-hidden="true" />
                <span>Unified AI Gateway · Prepaid IDR · VPS Cloud</span>
              </div>

              <h1 className="font-display text-[clamp(2.35rem,4.7vw,3.65rem)] font-bold leading-[1.06] tracking-tight text-[#F8FAFC]">
                One API. Thousands of AI Possibilities.
              </h1>

              <p className="text-base text-[#9CA3AF] leading-relaxed max-w-xl">
                Buy prepaid balance, generate cryptographically secure API keys, estimate token
                costs in real time, and deploy VPS infrastructure backed by your live 9Router
                gateway.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="pro-btn-primary inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#models"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#F8FAFC] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Models
                </a>
              </div>

              <div className="pt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#9CA3AF] border-t border-white/[0.08]">
                <span>OpenAI SDK Compatible</span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span>Token Calculator Live</span>
                <span aria-hidden="true" className="text-white/20">·</span>
                <span>VPS Marketplace Ready</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[260px] sm:min-h-[340px] rounded-2xl overflow-hidden border border-white/[0.1] bg-[#0F0F13] shadow-[0_24px_64px_-24px_rgba(139,92,246,0.35)]">
                {!imgError ? (
                  <img
                    src="/src/assets/images/nexora_hero_gateway_1797369149735.jpg"
                    alt="NEXORA AI dark matte prism optical gateway converging multiple model routes into a single beam"
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#141418] via-[#09090B] to-[#1A1625]">
                    <Layers className="w-10 h-10 text-[#8B5CF6] mb-3" />
                    <p className="text-sm font-medium text-[#FAFAFA]">NEXORA AI Gateway</p>
                    <p className="text-xs text-[#A1A1AA] mt-1">Unified 9Router Upstream Proxy</p>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090B]/70 via-transparent to-transparent pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Truthful Live System Readiness Strip (4-column bento grid below hero split) */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="pro-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#9CA3AF]">Synced Models</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#F8FAFC]">
                {modelsLoading ? '—' : liveModels.length}
              </p>
              <p className="text-xs text-[#06B6D4]">
                {configStatus?.gatewayConfigured ? 'Live from 9Router' : 'Not configured'}
              </p>
            </div>
            <div className="pro-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#9CA3AF]">Connected Providers</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#F8FAFC]">
                {modelsLoading ? '—' : liveProviders.length}
              </p>
              <p className="text-xs text-[#9CA3AF]">
                {configStatus?.gatewayConfigured ? 'Active upstream' : 'Not configured'}
              </p>
            </div>
            <div className="pro-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#9CA3AF]">Base Token Rate</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-[#F8FAFC]">
                Rp600
              </p>
              <p className="text-xs text-[#9CA3AF]">Per 1M tokens</p>
            </div>
            <div className="pro-card rounded-xl p-5 space-y-1.5">
              <p className="text-xs text-[#9CA3AF]">Payment Gateway</p>
              <p className="text-xl sm:text-2xl font-semibold text-[#F8FAFC] pt-0.5">
                {configStatus?.paymentConfigured ? 'Active' : 'Pending'}
              </p>
              <p className="text-xs text-[#9CA3AF]">PayKita QRIS</p>
            </div>
          </div>
          </div>
        </section>

        {/* Live Models & Providers Section */}
        <section id="models" className="border-t border-[#27272A] bg-[#0B0B0E]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 space-y-10">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
                  Available Models &amp; Providers
                </h2>
                <p className="text-sm sm:text-base text-[#A1A1AA]">
                  Models shown here are fetched strictly from your connected 9Router gateway. No
                  placeholder or unavailable models are displayed.
                </p>
              </div>
            </div>

            <ModelCatalog
              modelsData={modelsData}
              loading={modelsLoading}
              onRefresh={onRefreshModels}
            />
          </div>
        </section>

        {/* Architecture & Advantages */}
        <section id="architecture" className="border-t border-[#27272A]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 space-y-16">
            <div className="grid lg:grid-cols-12 gap-12">
              <div className="lg:col-span-5 space-y-4">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
                  Built Around Your Existing 9Router Gateway
                </h2>
                <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed">
                  NEXORA AI acts as the billing, authentication, and marketplace layer in front of
                  your VPS. Upstream providers remain isolated behind server middleware.
                </p>
              </div>

              <div className="lg:col-span-7 divide-y divide-[#27272A] border-y border-[#27272A]">
                {ARCHITECTURE_STEPS.map((step, idx) => (
                  <div
                    key={step.label}
                    className="py-3.5 flex items-center justify-between gap-4 text-sm"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="font-mono text-xs text-[#A1A1AA] tabular-nums w-6 shrink-0">
                        0{idx + 1}
                      </span>
                      <span className="font-medium text-[#FAFAFA] truncate">{step.label}</span>
                    </div>
                    <span className="text-xs text-[#A1A1AA] whitespace-nowrap shrink-0">
                      {step.detail}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {ADVANTAGES.map((item) => (
                <div
                  key={item.index}
                  className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-3"
                >
                  <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">
                    <span className="text-[#8B5CF6] font-mono text-sm mr-2">{item.index}</span>
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#A1A1AA] leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Documentation Preview */}
        <section id="docs" className="border-t border-[#27272A] bg-[#0B0B0E]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
                  Drop-In OpenAI Compatibility
                </h2>
                <p className="text-sm sm:text-base text-[#A1A1AA]">
                  Point any OpenAI-compatible SDK to your NEXORA AI gateway endpoint with your
                  customer API key.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoDocs}
                className="inline-flex items-center gap-2 text-sm font-medium text-[#06B6D4] hover:text-[#22D3EE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Read full documentation</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <CodeExamples />
          </div>
        </section>

        {/* Pricing Formula */}
        <section id="pricing" className="border-t border-[#27272A]">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 space-y-10">
            <div className="space-y-2 max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
                Transparent Prepaid Billing
              </h2>
              <p className="text-sm sm:text-base text-[#A1A1AA]">
                No subscriptions required. Deposit balance and pay strictly for actual token
                consumption configured by the administrator in the database.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <div className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-[#09090B] border border-[#27272A] flex items-center justify-center">
                  <Cpu className="w-4 h-4 text-[#8B5CF6]" />
                </div>
                <h3 className="text-base font-semibold text-[#FAFAFA]">Input Token Cost</h3>
                <p className="font-mono text-xs text-[#A1A1AA] leading-relaxed">
                  (input_tokens / 1,000,000) × input_price_per_1m
                </p>
              </div>

              <div className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-[#09090B] border border-[#27272A] flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-[#06B6D4]" />
                </div>
                <h3 className="text-base font-semibold text-[#FAFAFA]">Output Token Cost</h3>
                <p className="font-mono text-xs text-[#A1A1AA] leading-relaxed">
                  (output_tokens / 1,000,000) × output_price_per_1m
                </p>
              </div>

              <div className="bg-[#141418] border border-[#27272A] rounded-xl p-6 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-[#09090B] border border-[#27272A] flex items-center justify-center">
                  <Wallet className="w-4 h-4 text-[#8B5CF6]" />
                </div>
                <h3 className="text-base font-semibold text-[#FAFAFA]">Total Atomic Deduction</h3>
                <p className="font-mono text-xs text-[#A1A1AA] leading-relaxed">
                  input_cost + output_cost (deducted once per request_id)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#A1A1AA]">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#06B6D4]" />
                No negative balance allowed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-[#8B5CF6]" />
                Model prices stored in database only
              </span>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-[#27272A] bg-[#0B0B0E]">
          <div className="max-w-4xl mx-auto px-5 sm:px-8 py-20 space-y-8">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
              Frequently Asked Questions
            </h2>

            <div className="divide-y divide-[#27272A] border-y border-[#27272A]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                    >
                      <span className="text-sm sm:text-base font-medium text-[#FAFAFA] group-hover:text-[#8B5CF6] transition-colors">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#A1A1AA] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#FAFAFA]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-5 text-sm text-[#A1A1AA] leading-relaxed pr-8">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#27272A] bg-[#09090B]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#A1A1AA]">
          <div className="space-y-1">
            <p className="font-display text-sm font-semibold text-[#FAFAFA]">NEXORA AI</p>
            <p>Multi-provider AI API gateway marketplace · Powered by 9Router</p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#models" className="hover:text-[#FAFAFA] transition-colors">
              Models
            </a>
            <a href="#architecture" className="hover:text-[#FAFAFA] transition-colors">
              Architecture
            </a>
            <button
              type="button"
              onClick={onGoDocs}
              className="hover:text-[#FAFAFA] transition-colors cursor-pointer"
            >
              Docs
            </button>
            <button
              type="button"
              onClick={onOpenAuth}
              className="hover:text-[#FAFAFA] transition-colors cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
