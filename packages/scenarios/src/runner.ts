import type { FiscalOperation, RuleSet, TaxResult } from '@rts/domain';
import { calculateTaxWithRuleSet } from '@rts/tax-engine';

export interface SimulationScenario {
  id: string;
  name: string;
  referenceDate: string;
  ruleSet: RuleSet;
  operation: FiscalOperation;
  expected?: Partial<Pick<TaxResult, 'taxableBase' | 'totalTax'>>;
}

export interface ScenarioResult {
  scenarioId: string;
  /** Absent when the scenario cannot be calculated with its declared RuleSet. */
  result?: TaxResult;
  passed: boolean;
  failures: string[];
}

/**
 * Runs a regression scenario only against its explicitly declared, published
 * RuleSet. Resolution and operation-date checks are delegated to the fiscal
 * domain/tax engine so this runner cannot bypass publication or validity rules.
 */
export function runScenario(scenario: SimulationScenario): ScenarioResult {
  let result: TaxResult;

  try {
    result = calculateTaxWithRuleSet(
      scenario.operation,
      [scenario.ruleSet],
      {
        referenceDate: scenario.referenceDate,
        ruleSetId: scenario.ruleSet.id,
        ruleSetVersion: scenario.ruleSet.version,
      },
      scenario.ruleSet.version,
    );
  } catch (error) {
    return {
      scenarioId: scenario.id,
      passed: false,
      failures: [error instanceof Error ? error.message : 'Unknown scenario calculation error'],
    };
  }

  const failures: string[] = [];

  if (scenario.expected?.taxableBase !== undefined &&
      result.taxableBase !== scenario.expected.taxableBase) {
    failures.push('taxableBase mismatch');
  }
  if (scenario.expected?.totalTax !== undefined &&
      result.totalTax !== scenario.expected.totalTax) {
    failures.push('totalTax mismatch');
  }

  return { scenarioId: scenario.id, result, passed: failures.length === 0, failures };
}
