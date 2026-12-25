import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveRuleSet } from './rules.ts';
import {
  REFORMA_CALENDAR_2026_12,
  buildTestHighlightRuleSet,
  resolveReformaPhase,
} from './reforma-vigencias.ts';

// Testes dourados por data de operação (fontes primárias dez/2026).

test('antes de 02/02/2027: sem leiaute IS, destaque só teste informativo', () => {
  const phase = resolveReformaPhase('2027-01-15', 'REGULAR');
  assert.equal(phase.layoutEffective, false);
  assert.equal(phase.collectionEffective, false);
  assert.equal(phase.validationEffective, false);
  assert.equal(phase.highlightMode, 'TEST_INFORMATIVE');
  assert.deepEqual(phase.testHighlightRates, { CBS: '10.4', IBS: '0.1' });
  assert.equal(phase.selectiveTaxHighlight, false);
  assert.equal(phase.selectiveTaxCalculated, false);
});

test('02/02 a 28/02/2027: leiaute IS vigente, cobrança ainda não', () => {
  for (const date of ['2027-02-02', '2027-02-28']) {
    const phase = resolveReformaPhase(date, 'REGULAR');
    assert.equal(phase.layoutEffective, true, date);
    assert.equal(phase.collectionEffective, false, date);
    assert.equal(phase.validationEffective, false, date);
    assert.equal(phase.highlightMode, 'TEST_INFORMATIVE', date);
    assert.equal(phase.selectiveTaxHighlight, false, date);
  }
});

test('Simples puro até 28/02/2027: sem destaque (Ato 27/2026)', () => {
  for (const date of ['2027-01-15', '2027-02-02', '2027-02-28']) {
    const phase = resolveReformaPhase(date, 'SIMPLES_PURO');
    assert.equal(phase.highlightMode, 'NONE', date);
    assert.equal(phase.testHighlightRates, null, date);
    assert.equal(phase.collectionEffective, false, date);
  }
});

test('01/03/2027: cobrança e destaque do IS, validação ainda não', () => {
  for (const regime of ['REGULAR', 'SIMPLES_PURO'] as const) {
    const phase = resolveReformaPhase('2027-03-01', regime);
    assert.equal(phase.layoutEffective, true);
    assert.equal(phase.collectionEffective, true);
    assert.equal(phase.validationEffective, false);
    assert.equal(phase.highlightMode, 'REGULAR');
    assert.equal(phase.testHighlightRates, null);
    assert.equal(phase.selectiveTaxHighlight, true);
    assert.equal(phase.selectiveTaxCalculated, false);
  }
});

test('15/03/2027: validações do IS vigentes', () => {
  const phase = resolveReformaPhase('2027-03-15', 'REGULAR');
  assert.equal(phase.validationEffective, true);
  assert.equal(phase.collectionEffective, true);
  assert.equal(phase.layoutEffective, true);
});

test('referendo pendente: cobrança reversível por configuração', () => {
  assert.equal(REFORMA_CALENDAR_2026_12.stfReferendumPending, true);
  const reverted = resolveReformaPhase('2027-03-01', 'REGULAR', {
    ...REFORMA_CALENDAR_2026_12,
    collectionEffectiveFrom: '2027-01-01',
    testHighlightUntil: '2026-12-31',
    stfReferendumPending: false,
  });
  assert.equal(reverted.collectionEffective, true);
  assert.equal(reverted.stfReferendumPending, false);
  const postponed = resolveReformaPhase('2027-03-01', 'REGULAR', {
    ...REFORMA_CALENDAR_2026_12,
    collectionEffectiveFrom: '2027-04-01',
    testHighlightUntil: '2027-03-31',
  });
  assert.equal(postponed.collectionEffective, false);
  assert.equal(postponed.highlightMode, 'TEST_INFORMATIVE');
});

test('RuleSet do destaque de teste resolve até 28/02 e some em 01/03', () => {
  const ruleSet = buildTestHighlightRuleSet();
  const resolved = resolveRuleSet([ruleSet], { referenceDate: '2027-02-28' });
  assert.deepEqual(
    resolved.matchedRules.map((rule) => [rule.tax, rule.ratePercent]),
    [
      ['CBS', '10.4'],
      ['IBS', '0.1'],
    ],
  );
  assert.deepEqual(resolved.warnings, []);
  assert.throws(
    () => resolveRuleSet([ruleSet], { referenceDate: '2027-03-01' }),
    /No published RuleSet/,
  );
  // Sem regra de IS: nenhuma alíquota hardcoded.
  assert.equal(ruleSet.rules.some((rule) => (rule.tax as string) === 'IS'), false);
});

test('data inválida é rejeitada sem normalização', () => {
  assert.throws(() => resolveReformaPhase('2027-02-30', 'REGULAR'), /Invalid referenceDate/);
  assert.throws(() => resolveReformaPhase('01/03/2027', 'REGULAR'), /Invalid referenceDate/);
});
