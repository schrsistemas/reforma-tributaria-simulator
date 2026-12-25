import assert from 'node:assert/strict';
import test from 'node:test';
import type { FiscalOperation, RuleSet } from '@rts/domain';
import { runScenario, type SimulationScenario } from './runner.ts';

function operation(issuedAt = '2027-06-30'): FiscalOperation {
  return {
    id: 'scenario-operation',
    issuedAt,
    grossAmount: '100.00',
    currency: 'BRL',
    items: [{
      id: 'item-1',
      description: 'Scenario item',
      quantity: '1',
      unitPrice: '100.00',
      taxProfile: { regime: 'REGULAR' },
    }],
  };
}

function ruleSet(overrides: Partial<RuleSet> = {}): RuleSet {
  return {
    id: 'scenario-rules',
    version: '2027.1',
    effectiveFrom: '2027-01-01',
    sourceSet: ['scenario-fixture'],
    status: 'PUBLISHED',
    rules: [{
      id: 'scenario-ibs',
      tax: 'IBS',
      validFrom: '2027-01-01',
      ratePercent: '1.50',
      source: 'scenario-fixture',
      version: '2027.1',
    }],
    ...overrides,
  };
}

function scenario(overrides: Partial<SimulationScenario> = {}): SimulationScenario {
  return {
    id: 'scenario-1',
    name: 'Published RuleSet regression',
    referenceDate: '2027-06-30',
    ruleSet: ruleSet(),
    operation: operation(),
    ...overrides,
  };
}

test('runs a scenario with its published and effective RuleSet', () => {
  const result = runScenario(scenario({ expected: { taxableBase: '100.00', totalTax: '1.50' } }));

  assert.equal(result.passed, true);
  assert.equal(result.result?.totalTax, '1.50');
  assert.equal(result.result?.ruleTrace[0]?.ruleId, 'scenario-ibs');
});

test('rejects a draft RuleSet instead of calculating from its rules', () => {
  const result = runScenario(scenario({ ruleSet: ruleSet({ status: 'DRAFT' }) }));

  assert.equal(result.passed, false);
  assert.equal(result.result, undefined);
  assert.match(result.failures[0] ?? '', /No published RuleSet/);
});

test('does not calculate when the RuleSet is outside the scenario reference date', () => {
  const result = runScenario(scenario({
    referenceDate: '2028-01-01',
    operation: operation('2028-01-01'),
    ruleSet: ruleSet({ effectiveTo: '2027-12-31' }),
  }));

  assert.equal(result.passed, false);
  assert.equal(result.result, undefined);
  // Regra aberta dentro de RuleSet com fim fixo é rejeitada na validação,
  // antes da resolução por data — continua sem calcular.
  assert.match(result.failures[0] ?? '', /Rule exceeds RuleSet effective period/);
});

test('rejects operation date that differs from scenario reference date', () => {
  const result = runScenario(scenario({ operation: operation('2027-07-01') }));

  assert.equal(result.passed, false);
  assert.equal(result.result, undefined);
  assert.match(result.failures[0] ?? '', /does not match RuleSet reference date/);
});

test('reports expected result mismatches without hiding the calculated result', () => {
  const result = runScenario(scenario({ expected: { totalTax: '9.99' } }));

  assert.equal(result.passed, false);
  assert.equal(result.result?.totalTax, '1.50');
  assert.deepEqual(result.failures, ['totalTax mismatch']);
});

test('treats zero-valued expected amounts as explicit assertions', () => {
  const result = runScenario(scenario({ expected: { totalTax: '0.00' } }));

  assert.equal(result.passed, false);
  assert.deepEqual(result.failures, ['totalTax mismatch']);
});
