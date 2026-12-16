import type { GatewayModel } from '../types/marketplace.ts';
import { CapabilityBadge, ModelIcon, ProviderIcon } from './icons/ModelIcons.tsx';
import { stripFreeLabel } from '../utils/modelDisplay.ts';

interface ModelCardProps {
  model: GatewayModel;
}

function formatContext(model: GatewayModel): string {
  const val = model.context_length ?? model.contextWindow ?? model.capabilities?.contextWindow;
  if (!val) return '—';
  if (val >= 1_000_000) {
    const m = val / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  return `${Math.round(val / 1_000)}K`;
}

function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'Unset';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function ModelCard({ model }: ModelCardProps) {
  const provider =
    model.provider || model.owned_by || (model.id.includes('/') ? model.id.split('/')[0] : 'upstream');
  const displayName = stripFreeLabel(model.displayName || model.id.split('/').slice(-1)[0]);

  const caps: string[] = [];
  if (model.capabilities?.vision) caps.push('Vision');
  if (model.capabilities?.reasoning) caps.push('Reasoning');
  if (model.capabilities?.pdf) caps.push('PDF');
  if (model.capabilities?.audioInput) caps.push('Audio');
  if (model.capabilities?.tools) caps.push('Tools');
  if (model.capabilities?.search) caps.push('Search');

  return (
    <article className="pro-card rounded-xl p-5 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ProviderIcon provider={provider} size={18} />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#FAFAFA] truncate">{displayName}</h3>
              <p className="text-xs text-[#A1A1AA] truncate">{provider}</p>
            </div>
          </div>
          <ModelIcon model={model} size={15} />
        </div>

        <p className="font-mono text-xs text-[#A1A1AA] truncate">{stripFreeLabel(model.id)}</p>
      </div>

      <div className="space-y-3 pt-3 border-t border-[#27272A]">
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <p className="text-[#A1A1AA]">Input / 1M</p>
            <p className="font-mono tabular-nums text-[#FAFAFA] mt-0.5">
              {formatPrice(model.customerInputPricePer1M)}
            </p>
          </div>
          <div>
            <p className="text-[#A1A1AA]">Output / 1M</p>
            <p className="font-mono tabular-nums text-[#FAFAFA] mt-0.5">
              {formatPrice(model.customerOutputPricePer1M)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[#A1A1AA]">Context</p>
            <p className="font-mono tabular-nums text-[#FAFAFA] mt-0.5">{formatContext(model)}</p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
            {caps.length > 0 ? (
              caps.slice(0, 3).map((cap, i) => (
                <span key={cap} className="inline-flex items-center gap-2">
                  <CapabilityBadge label={cap} />
                  {i < Math.min(caps.length, 3) - 1 && (
                    <span className="text-[#27272A]" aria-hidden="true">·</span>
                  )}
                </span>
              ))
            ) : (
              <CapabilityBadge label="Text" />
            )}
          </div>
          <span className={model.status === 'inactive' ? 'text-[#A1A1AA]' : 'text-[#06B6D4]'}>
            {model.status === 'inactive' ? 'Inactive' : 'Available'}
          </span>
        </div>
      </div>
    </article>
  );
}
