import type { GatewayModel } from '../../types/marketplace.ts';

interface ProviderIconProps {
  provider: string;
  size?: number;
  className?: string;
}

const PROVIDER_COLOR: Record<string, string> = {
  openai: '#10A37F',
  anthropic: '#D97757',
  kr: '#D97757',
  google: '#06B6D4',
  gemini: '#06B6D4',
  deepseek: '#60A5FA',
  meta: '#3B82F6',
  mistral: '#F59E0B',
  qwen: '#8B5CF6',
  alibaba: '#F97316',
  xai: '#E4E4E7',
  microsoft: '#38BDF8',
  cohere: '#A78BFA',
  perplexity: '#22D3EE',
  zhipu: '#6366F1',
  openrouter: '#8B5CF6',
  combo: '#06B6D4',
  mmf: '#A1A1AA',
  oc: '#34D399',
};

function getProviderAccent(provider: string): string {
  const key = provider.trim().toLowerCase();
  return PROVIDER_COLOR[key] || '#8B5CF6';
}

/**
 * Clean local geometric SVG icon per provider (never emojis, never external URLs).
 */
export function ProviderIcon({ provider, size = 20, className = '' }: ProviderIconProps) {
  const key = provider.trim().toLowerCase();
  const color = getProviderAccent(key);

  const renderGlyph = () => {
    switch (key) {
      case 'gemini':
      case 'google':
        return (
          <path
            d="M12 3C12 8.2 15.8 12 21 12C15.8 12 12 15.8 12 21C12 15.8 8.2 12 3 12C8.2 12 12 8.2 12 3Z"
            fill={color}
          />
        );
      case 'openai':
        return (
          <g fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round">
            <polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" />
            <circle cx="12" cy="12" r="3" />
          </g>
        );
      case 'anthropic':
      case 'kr':
        return (
          <g fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 19L12 5L17 19" />
            <path d="M9.2 14H14.8" />
          </g>
        );
      case 'deepseek':
        return (
          <g fill="none" stroke={color} strokeWidth="1.75" strokeLinecap="round">
            <path d="M4 14C6.5 8 11.5 6 19 8.5" />
            <path d="M6 17C10 15.5 14 14 20 11" />
            <circle cx="15" cy="9.5" r="1.2" fill={color} stroke="none" />
          </g>
        );
      case 'meta':
        return (
          <path
            d="M4.5 14.5C4.5 10.5 6.8 8 9 8C11.2 8 12 11.5 12 12C12 12.5 12.8 16 15 16C17.2 16 19.5 13.5 19.5 9.5"
            fill="none"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        );
      case 'mistral':
        return (
          <g fill={color}>
            <rect x="4" y="5" width="4" height="4" rx="0.6" />
            <rect x="16" y="5" width="4" height="4" rx="0.6" />
            <rect x="4" y="10" width="8" height="4" rx="0.6" />
            <rect x="12" y="10" width="8" height="4" rx="0.6" />
            <rect x="4" y="15" width="4" height="4" rx="0.6" />
            <rect x="10" y="15" width="4" height="4" rx="0.6" />
            <rect x="16" y="15" width="4" height="4" rx="0.6" />
          </g>
        );
      case 'qwen':
      case 'alibaba':
        return (
          <g fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round">
            <rect x="5" y="5" width="14" height="14" rx="3" />
            <path d="M9 12L12 9L15 12L12 15Z" fill={color} fillOpacity="0.3" />
          </g>
        );
      case 'openrouter':
        return (
          <g fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 12H10L14 7H20" />
            <path d="M10 12L14 17H20" />
            <circle cx="4" cy="12" r="1.5" fill={color} stroke="none" />
          </g>
        );
      case 'combo':
        return (
          <g fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round">
            <path d="M12 4L20 8.5L12 13L4 8.5Z" />
            <path d="M4 13.5L12 18L20 13.5" />
          </g>
        );
      case 'xai':
        return (
          <g fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
            <path d="M6 6L18 18" />
            <path d="M18 6L6 18" />
          </g>
        );
      default:
        return (
          <g fill="none" stroke={color} strokeWidth="1.75">
            <rect x="5" y="5" width="14" height="14" rx="3" />
            <circle cx="12" cy="12" r="2.5" fill={color} stroke="none" />
          </g>
        );
    }
  };

  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg bg-[#09090B] border border-[#27272A] shrink-0 ${className}`}
      style={{ width: size + 12, height: size + 12 }}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 24 24">
        {renderGlyph()}
      </svg>
    </span>
  );
}

/**
 * Category-aware model SVG icon (General Chat, Coding, Reasoning, Vision, Audio, Multimodal).
 */
export function ModelIcon({
  model,
  size = 16,
}: {
  model: GatewayModel;
  size?: number;
}) {
  const idLower = model.id.toLowerCase();
  const caps = model.capabilities;

  let path: React.ReactNode;
  if (idLower.includes('coder') || idLower.includes('code')) {
    path = (
      <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 9L4 12L8 15" />
        <path d="M16 9L20 12L16 15" />
        <path d="M13.5 7L10.5 17" />
      </g>
    );
  } else if (caps?.reasoning || idLower.includes('thinking')) {
    path = (
      <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a6 6 0 0 1 3.5 10.9c-.6.4-1 1.1-1 1.8V17H9.5v-1.3c0-.7-.4-1.4-1-1.8A6 6 0 0 1 12 3Z" />
        <path d="M10 20h4" />
      </g>
    );
  } else if (caps?.vision && caps?.audioInput) {
    path = (
      <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
        <circle cx="12" cy="12" r="7" />
        <path d="M8.5 12h7" />
        <path d="M12 8.5v7" />
      </g>
    );
  } else if (caps?.vision) {
    path = (
      <g fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
        <circle cx="12" cy="12" r="2.5" />
      </g>
    );
  } else {
    path = (
      <path
        d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6A2.5 2.5 0 0 1 16.5 15H10l-4 4v-4H7.5A2.5 2.5 0 0 1 5 12.5v-6Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="text-[#A1A1AA] shrink-0" aria-hidden="true">
      {path}
    </svg>
  );
}

export function ProviderBadge({ provider }: { provider: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] whitespace-nowrap">
      <ProviderIcon provider={provider} size={14} />
      <span className="font-medium text-[#E4E4E7]">{provider}</span>
    </span>
  );
}

export function CapabilityBadge({ label }: { label: string }) {
  return (
    <span className="text-[11px] text-[#A1A1AA] whitespace-nowrap">
      {label}
    </span>
  );
}
