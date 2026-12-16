import crypto from 'node:crypto';
import {
  dbStore,
  type GlobalPricingRecord,
  type ModelPricingOverrideRecord,
  type PriceChangeHistoryRecord,
} from '../db/store.ts';
import { modelCatalogService, type CatalogModel } from './modelCatalogService.ts';

export const DEFAULT_PRICE_PER_1M_IDR = 600; // Rp60.000 / 100.000.000 token

export type CalculatorMode = 'input' | 'output' | 'mixed';

export interface ResolvedModelPricing {
  modelId: string;
  inputPricePer1M: number;
  outputPricePer1M: number;
  marginPercent: number;
  source: 'global' | 'model_override';
  overrideActive: boolean;
}

export interface TokenEstimateResult {
  modelId: string;
  displayName: string;
  provider: string;
  contextWindow: number | null;
  capabilities: CatalogModel['capabilities'];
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

export class PricingService {
  getGlobalPricing(): GlobalPricingRecord {
    return dbStore.read().globalPricing;
  }

  getOverrides(): ModelPricingOverrideRecord[] {
    return dbStore.read().modelPricingOverrides;
  }

  getHistory(limit = 50): PriceChangeHistoryRecord[] {
    return dbStore.read().priceChangeHistory.slice(0, limit);
  }

  /**
   * Resolves effective pricing for a model strictly following priority:
   * 1. Active per-model override
   * 2. Global pricing (default Rp600 / 1M = Rp60.000 / 100M)
   */
  resolveModelPricing(modelId: string): ResolvedModelPricing {
    const state = dbStore.read();
    const override = state.modelPricingOverrides.find(
      (o) => o.modelId === modelId && o.isActive
    );

    if (override) {
      return {
        modelId,
        inputPricePer1M: override.inputPricePer1M,
        outputPricePer1M: override.outputPricePer1M,
        marginPercent: override.marginPercent,
        source: 'model_override',
        overrideActive: true,
      };
    }

    return {
      modelId,
      inputPricePer1M: state.globalPricing.baseInputPricePer1M,
      outputPricePer1M: state.globalPricing.baseOutputPricePer1M,
      marginPercent: state.globalPricing.defaultMarginPercent,
      source: 'global',
      overrideActive: false,
    };
  }

  /**
   * Pure server-side token estimation. Never mutates balance.
   * Ensures estimatedTotalCostIdr <= budgetIdr.
   */
  calculateEstimate(params: {
    model: CatalogModel;
    budgetIdr: number;
    mode: CalculatorMode;
    inputSharePercent?: number;
    currentBalanceIdr?: number | null;
  }): TokenEstimateResult {
    const budgetIdr = Math.max(0, Math.trunc(params.budgetIdr));
    const pricing = this.resolveModelPricing(params.model.id);

    const inputSharePercent =
      params.mode === 'input'
        ? 100
        : params.mode === 'output'
          ? 0
          : Math.min(100, Math.max(0, Math.trunc(params.inputSharePercent ?? 70)));
    const outputSharePercent = 100 - inputSharePercent;

    const inputBudgetIdr = Math.floor((budgetIdr * inputSharePercent) / 100);
    const outputBudgetIdr = budgetIdr - inputBudgetIdr;

    const estimatedInputTokens =
      pricing.inputPricePer1M > 0 && inputBudgetIdr > 0
        ? Math.round((inputBudgetIdr / pricing.inputPricePer1M) * 1_000_000)
        : 0;

    const estimatedOutputTokens =
      pricing.outputPricePer1M > 0 && outputBudgetIdr > 0
        ? Math.round((outputBudgetIdr / pricing.outputPricePer1M) * 1_000_000)
        : 0;

    const rawInputCost = (estimatedInputTokens / 1_000_000) * pricing.inputPricePer1M;
    const rawOutputCost = (estimatedOutputTokens / 1_000_000) * pricing.outputPricePer1M;
    const estimatedInputCostIdr = Math.min(inputBudgetIdr, Math.round(rawInputCost));
    const estimatedOutputCostIdr = Math.min(outputBudgetIdr, Math.round(rawOutputCost));
    const estimatedTotalCostIdr = Math.min(budgetIdr, estimatedInputCostIdr + estimatedOutputCostIdr);

    const remainingBalanceSimulatedIdr =
      typeof params.currentBalanceIdr === 'number'
        ? Math.trunc(params.currentBalanceIdr) - estimatedTotalCostIdr
        : null;

    return {
      modelId: params.model.id,
      displayName: params.model.displayName,
      provider: params.model.provider,
      contextWindow: params.model.contextWindow,
      capabilities: params.model.capabilities,
      pricing,
      mode: params.mode,
      budgetIdr,
      inputSharePercent,
      outputSharePercent,
      inputBudgetIdr,
      outputBudgetIdr,
      estimatedInputTokens,
      estimatedOutputTokens,
      estimatedTotalTokens: estimatedInputTokens + estimatedOutputTokens,
      estimatedInputCostIdr,
      estimatedOutputCostIdr,
      estimatedTotalCostIdr,
      remainingBalanceSimulatedIdr,
    };
  }

  /**
   * Computes exact actual billing cost in integer IDR from verified upstream usage tokens.
   */
  computeActualCostIdr(params: {
    modelId: string;
    inputTokens: number;
    outputTokens: number;
  }): {
    costIdr: number;
    pricing: ResolvedModelPricing;
  } {
    const pricing = this.resolveModelPricing(params.modelId);
    const inputCost = (Math.max(0, params.inputTokens) / 1_000_000) * pricing.inputPricePer1M;
    const outputCost = (Math.max(0, params.outputTokens) / 1_000_000) * pricing.outputPricePer1M;
    const costIdr = Math.ceil(inputCost + outputCost);
    return { costIdr, pricing };
  }

  async updateGlobalPricing(params: {
    baseInputPricePer1M: number;
    baseOutputPricePer1M: number;
    defaultMarginPercent: number;
    adminId: string;
    reason?: string;
  }): Promise<GlobalPricingRecord> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const prev = draft.globalPricing;
      draft.priceChangeHistory.unshift({
        id: crypto.randomUUID(),
        scope: 'global',
        modelId: null,
        previousInputPer1M: prev.baseInputPricePer1M,
        previousOutputPer1M: prev.baseOutputPricePer1M,
        newInputPer1M: Math.trunc(params.baseInputPricePer1M),
        newOutputPer1M: Math.trunc(params.baseOutputPricePer1M),
        marginPercent: params.defaultMarginPercent,
        isActive: true,
        changedBy: params.adminId,
        reason: params.reason || 'Updated global pricing',
        createdAt: now,
      });

      draft.globalPricing = {
        baseInputPricePer1M: Math.trunc(params.baseInputPricePer1M),
        baseOutputPricePer1M: Math.trunc(params.baseOutputPricePer1M),
        defaultMarginPercent: params.defaultMarginPercent,
        updatedBy: params.adminId,
        updatedAt: now,
      };
      return draft.globalPricing;
    });
  }

  async upsertModelOverride(params: {
    modelId: string;
    inputPricePer1M: number;
    outputPricePer1M: number;
    marginPercent: number;
    isActive: boolean;
    adminId: string;
    reason?: string;
  }): Promise<ModelPricingOverrideRecord> {
    const now = new Date().toISOString();
    return dbStore.runTransaction((draft) => {
      const existing = draft.modelPricingOverrides.find((o) => o.modelId === params.modelId);
      const prevIn = existing?.inputPricePer1M ?? null;
      const prevOut = existing?.outputPricePer1M ?? null;

      let record: ModelPricingOverrideRecord;
      if (existing) {
        existing.inputPricePer1M = Math.trunc(params.inputPricePer1M);
        existing.outputPricePer1M = Math.trunc(params.outputPricePer1M);
        existing.marginPercent = params.marginPercent;
        existing.isActive = params.isActive;
        existing.updatedBy = params.adminId;
        existing.updatedAt = now;
        record = existing;
      } else {
        record = {
          id: crypto.randomUUID(),
          modelId: params.modelId,
          inputPricePer1M: Math.trunc(params.inputPricePer1M),
          outputPricePer1M: Math.trunc(params.outputPricePer1M),
          marginPercent: params.marginPercent,
          isActive: params.isActive,
          updatedBy: params.adminId,
          updatedAt: now,
          createdAt: now,
        };
        draft.modelPricingOverrides.unshift(record);
      }

      // Sync display values in catalog cache
      modelCatalogService.updateModelAdminFields(params.modelId, {
        customerInputPricePer1M: params.isActive ? record.inputPricePer1M : null,
        customerOutputPricePer1M: params.isActive ? record.outputPricePer1M : null,
        profitMarginPercent: params.isActive ? record.marginPercent : null,
      });

      draft.priceChangeHistory.unshift({
        id: crypto.randomUUID(),
        scope: 'model',
        modelId: params.modelId,
        previousInputPer1M: prevIn,
        previousOutputPer1M: prevOut,
        newInputPer1M: record.inputPricePer1M,
        newOutputPer1M: record.outputPricePer1M,
        marginPercent: record.marginPercent,
        isActive: record.isActive,
        changedBy: params.adminId,
        reason: params.reason || 'Updated model pricing override',
        createdAt: now,
      });

      return record;
    });
  }
}

export const pricingService = new PricingService();
