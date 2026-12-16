export interface SyncState {
  status: 'idle' | 'success' | 'stale' | 'error';
  inProgress?: boolean;
  lastSyncedAt: string | null;
  lastCheckedAt: string | null;
  lastTrigger?: 'manual' | 'scheduled' | null;
  lastDurationMs?: number | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  nextScheduledSyncAt?: string | null;
  intervalMinutes: number;
  lastDiff?: {
    total: number;
    added: number;
    updated: number;
    deactivated: number;
    providers: string[];
  } | null;
}

export interface ConfigStatus {
  phase: number;
  gatewayConfigured: boolean;
  paymentConfigured: boolean;
  postgresConfigured: boolean;
  authProvider: string;
  billingMode: string;
  sync?: SyncState;
}

export interface GatewayModelCapabilities {
  vision?: boolean;
  pdf?: boolean;
  audioInput?: boolean;
  videoInput?: boolean;
  search?: boolean;
  tools?: boolean;
  reasoning?: boolean;
  contextWindow?: number;
  maxOutput?: number;
}

export interface GatewayModel {
  id: string;
  displayName?: string;
  object?: string;
  owned_by?: string;
  provider?: string;
  status?: 'active' | 'inactive';
  availableUpstream?: boolean;
  enabled?: boolean;
  context_length?: number | null;
  max_completion_tokens?: number | null;
  contextWindow?: number | null;
  maxOutput?: number | null;
  providerInputCostPer1M?: number | null;
  providerOutputCostPer1M?: number | null;
  customerInputPricePer1M?: number | null;
  customerOutputPricePer1M?: number | null;
  profitMarginPercent?: number | null;
  pricingSource?: 'global' | 'model_override';
  capabilities?: GatewayModelCapabilities;
  lastSyncedAt?: string;
}

export interface ProviderSummary {
  slug: string;
  name: string;
  modelCount: number;
  activeModelCount: number;
  connectionStatus: 'connected' | 'stale' | 'unavailable';
  lastCheckedAt: string | null;
  availableModels: string[];
}

export interface ModelsApiResponse {
  configured: boolean;
  reachable: boolean;
  models: GatewayModel[];
  providers: string[];
  sync?: SyncState;
  error?: string;
}

export type CalculatorMode = 'input' | 'output' | 'mixed';

export interface ResolvedModelPricing {
  modelId: string;
  inputPricePer1M: number;
  outputPricePer1M: number;
  marginPercent: number;
  source: 'global' | 'model_override';
  overrideActive: boolean;
}

export interface GlobalPricing {
  baseInputPricePer1M: number;
  baseOutputPricePer1M: number;
  defaultMarginPercent: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface ModelPricingOverride {
  id: string;
  modelId: string;
  inputPricePer1M: number;
  outputPricePer1M: number;
  marginPercent: number;
  isActive: boolean;
  updatedBy: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface PriceChangeHistory {
  id: string;
  scope: 'global' | 'model';
  modelId: string | null;
  previousInputPer1M: number | null;
  previousOutputPer1M: number | null;
  newInputPer1M: number;
  newOutputPer1M: number;
  marginPercent: number | null;
  isActive: boolean | null;
  changedBy: string | null;
  reason: string | null;
  createdAt: string;
}

export interface TokenEstimateResult {
  modelId: string;
  displayName: string;
  provider: string;
  contextWindow: number | null;
  capabilities?: GatewayModelCapabilities;
  pricing: ResolvedModelPricing;
  mode: CalculatorMode;
  budgetIdr: number;
  inputSharePercent: number;
  outputSharePercent: number;
  inputBudgetIdr: number;
  outputBudgetIdr: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedTotalTokens: number;
  estimatedInputCostIdr: number;
  estimatedOutputCostIdr: number;
  estimatedTotalCostIdr: number;
  remainingBalanceSimulatedIdr: number | null;
}

export type AppView = 'landing' | 'dashboard' | 'docs';

export type DashboardTab =
  | 'overview'
  | 'api-keys'
  | 'calculator'
  | 'vps'
  | 'my-vps'
  | 'usage'
  | 'billing'
  | 'transactions'
  | 'models'
  | 'providers'
  | 'docs'
  | 'security'
  | 'admin';
