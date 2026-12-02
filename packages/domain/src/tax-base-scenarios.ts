import type { FiscalOperation, TaxCode } from './types.js';
import {
  composeFiscalOperationAmounts,
  type FiscalAmountCompositionResult,
  type FiscalAmountCompositionPolicy,
} from './amount-composition.js';

export interface TaxBaseScenarioPolicy extends FiscalAmountCompositionPolicy {
  policyId: string;
  policyVersion: string;
  sourceReference: string;
}

export interface TaxBaseScenario {
  tax: TaxCode;
  policyId: string;
  policyVersion: string;
  sourceReference: string;
  status: 'COMMERCIAL_SCENARIO_ONLY';
  composition: FiscalAmountCompositionResult;
}

export interface IndependentTaxBaseScenarios {
  operationId: string;
  IBS: TaxBaseScenario;
  CBS: TaxBaseScenario;
}

/**
 * Produces independent commercial amount scenarios for IBS and CBS.
 *
 * IMPORTANT: this function does not assert legal tax-base treatment and its
 * output is not consumed by calculateTax(). Policies must be explicit and
 * traceable; this is a scenario/reconciliation aid only.
 */
export function composeIndependentTaxBaseScenarios(
  operation: FiscalOperation,
  policies: Record<TaxCode, TaxBaseScenarioPolicy>,
): IndependentTaxBaseScenarios {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation) ||
      typeof operation.id !== 'string' || !operation.id.trim()) {
    throw new Error('Invalid fiscal operation for tax-base scenarios');
  }
  if (!policies || typeof policies !== 'object' || Array.isArray(policies)) {
    throw new Error('Independent IBS and CBS scenario policies are required');
  }

  const build = (tax: TaxCode): TaxBaseScenario => {
    const policy = policies[tax];
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
      throw new Error(`Missing ${tax} scenario policy`);
    }
    if (typeof policy.policyId !== 'string' || !policy.policyId.trim() ||
        typeof policy.policyVersion !== 'string' || !policy.policyVersion.trim() ||
        typeof policy.sourceReference !== 'string' || !policy.sourceReference.trim()) {
      throw new Error(`Incomplete ${tax} scenario policy provenance`);
    }
    const composition = composeFiscalOperationAmounts(operation, {
      componentTreatment: policy.componentTreatment,
    });
    return {
      tax,
      policyId: policy.policyId,
      policyVersion: policy.policyVersion,
      sourceReference: policy.sourceReference,
      status: 'COMMERCIAL_SCENARIO_ONLY',
      composition,
    };
  };

  return {
    operationId: operation.id,
    IBS: build('IBS'),
    CBS: build('CBS'),
  };
}
