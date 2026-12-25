import assert from 'node:assert/strict';
import test from 'node:test';
import { composeIndependentTaxBaseScenarios } from './tax-base-scenarios.ts';
import type { FiscalOperation } from './types.ts';

function operation(): FiscalOperation {
  return {
    id: 'independent-bases-test',
    issuedAt: '2026-12-02',
    grossAmount: '115.00',
    currency: 'BRL',
    items: [
      { id: 'item-1', description: 'Item A', quantity: '1', unitPrice: '100.00', taxProfile: { regime: 'REGULAR' } },
    ],
    amountComponents: [
      { id: 'freight-1', kind: 'FREIGHT', amount: '10.00', source: 'ERP' },
      { id: 'discount-1', kind: 'DISCOUNT', amount: '5.00', source: 'FISCAL_DOCUMENT' },
    ],
  };
}

const policies = {
  IBS: {
    policyId: 'ibs-scenario',
    policyVersion: 'draft-1',
    sourceReference: 'scenario:ibs-commercial-treatment',
    componentTreatment: { 'freight-1': 'ADD' as const, 'discount-1': 'SUBTRACT' as const },
  },
  CBS: {
    policyId: 'cbs-scenario',
    policyVersion: 'draft-2',
    sourceReference: 'scenario:cbs-commercial-treatment',
    componentTreatment: { 'freight-1': 'EXCLUDE' as const, 'discount-1': 'ADD' as const },
  },
};

test('builds independent IBS and CBS commercial scenarios', () => {
  const result = composeIndependentTaxBaseScenarios(operation(), policies);

  assert.equal(result.operationId, 'independent-bases-test');
  assert.equal(result.IBS.composition.composedCommercialTotal, '105.00');
  // CBS: frete EXCLUDE (fora do total) + desconto ADD => 100 + 5 = 105,
  // com o frete visível em excludedComponentsTotal (independência do IBS).
  assert.equal(result.CBS.composition.composedCommercialTotal, '105.00');
  assert.equal(result.CBS.composition.excludedComponentsTotal, '10.00');
  assert.equal(result.IBS.composition.excludedComponentsTotal, '0.00');
  assert.equal(result.IBS.policyVersion, 'draft-1');
  assert.equal(result.CBS.policyVersion, 'draft-2');
  assert.equal(result.IBS.status, 'COMMERCIAL_SCENARIO_ONLY');
  assert.equal(result.CBS.status, 'COMMERCIAL_SCENARIO_ONLY');
});

test('does not force identical IBS and CBS component treatment', () => {
  const distinctPolicies = {
    IBS: { ...policies.IBS, componentTreatment: { 'freight-1': 'ADD' as const, 'discount-1': 'SUBTRACT' as const } },
    CBS: { ...policies.CBS, componentTreatment: { 'freight-1': 'ADD' as const, 'discount-1': 'ADD' as const } },
  };
  const result = composeIndependentTaxBaseScenarios(operation(), distinctPolicies);

  assert.equal(result.IBS.composition.composedCommercialTotal, '105.00');
  assert.equal(result.CBS.composition.composedCommercialTotal, '115.00');
});

test('requires provenance for each independent tax scenario', () => {
  const invalid = {
    ...policies,
    CBS: { ...policies.CBS, sourceReference: ' ' },
  };

  assert.throws(
    () => composeIndependentTaxBaseScenarios(operation(), invalid),
    /Incomplete CBS scenario policy provenance/,
  );
});

test('requires both IBS and CBS policies', () => {
  assert.throws(
    () => composeIndependentTaxBaseScenarios(operation(), { IBS: policies.IBS } as never),
    /Missing CBS scenario policy/,
  );
});
