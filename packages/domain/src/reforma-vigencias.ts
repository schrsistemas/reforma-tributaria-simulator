import type { RuleSet } from './rules.ts';

/**
 * Calendário de vigências da reforma tributária — dezembro de 2026.
 *
 * Fontes primárias (ver docs/ATUALIZACOES-REFORMA-2026-12.md):
 * - NT 2026.013-RTC v1.00 + IT 2026.004 (Portal NF-e, 18/12/2026):
 *   campos do IS e tabelas cClassTribIS/NCMIS em produção 02/02/2027;
 *   regras de validação em produção 15/03/2027.
 * - STF, ADIs 8.053/8.071 (21/12/2026): cobrança de CBS, novas alíquotas
 *   do IBS e IS só em 01/03/2027, eficácia imediata, referendo pendente.
 *   Por isso a data de cobrança é configuração reversível, não constante
 *   espalhada pelo código.
 * - Comunicado conjunto RFB/CGIBS (23/12/2026): destaque CBS 10,4% +
 *   IBS 0,1% como teste até 28/02/2027, sem recolhimento; Simples puro
 *   sem destaque até 28/02/2027; destaque do IS só em 01/03/2027.
 * - Ato Conjunto RFB/CGIBS nº 27/2026: emissão no novo modelo a partir
 *   de 01/03/2027 para Simples não optante pelo regime regular etc.
 *
 * As três vigências são separadas e nunca fundidas: leiaute/tabela,
 * cobrança e validação/rejeição. Nenhuma alíquota além dos destaques de
 * teste confirmados é definida aqui; IS não tem alíquota hardcoded e o
 * motor não calcula IS enquanto não declarar cobertura.
 */

export interface ReformaCalendarConfig {
  /** Leiaute/campos IS + tabelas cClassTribIS/NCMIS em produção. */
  layoutEffectiveFrom: string;
  /** Início da cobrança CBS/IBS/IS (reversível por configuração). */
  collectionEffectiveFrom: string;
  /** Regras de validação/rejeição do IS em produção. */
  validationEffectiveFrom: string;
  /** Último dia do destaque de teste sem recolhimento. */
  testHighlightUntil: string;
  /** Referendo do Plenário do STF ainda pendente em 25/12/2026. */
  stfReferendumPending: boolean;
}

export const REFORMA_CALENDAR_2026_12: ReformaCalendarConfig = {
  layoutEffectiveFrom: '2027-02-02',
  collectionEffectiveFrom: '2027-03-01',
  validationEffectiveFrom: '2027-03-15',
  testHighlightUntil: '2027-02-28',
  stfReferendumPending: true,
};

/** Destaques de teste confirmados no comunicado RFB/CGIBS de 23/12/2026. */
export const TEST_HIGHLIGHT_RATES = {
  CBS: '10.4',
  IBS: '0.1',
} as const;

export type TaxpayerRegime = 'REGULAR' | 'SIMPLES_PURO';

export type HighlightMode =
  /** Destaque apenas informativo de teste, sem recolhimento. */
  | 'TEST_INFORMATIVE'
  /** Sem destaque no novo modelo (Simples puro até 28/02/2027). */
  | 'NONE'
  /** Regime regular de cobrança a partir da data configurada. */
  | 'REGULAR';

export interface ReformaPhase {
  referenceDate: string;
  regime: TaxpayerRegime;
  /** Campos/tabelas do IS já em produção no leiaute. */
  layoutEffective: boolean;
  /** Cobrança CBS/IBS/IS vigente na data. */
  collectionEffective: boolean;
  /** Validações/rejeições do IS vigentes na data. */
  validationEffective: boolean;
  highlightMode: HighlightMode;
  /** Alíquotas de destaque de teste; null fora do período de teste. */
  testHighlightRates: { CBS: string; IBS: string } | null;
  /** Destaque do IS permitido (só a partir da cobrança). */
  selectiveTaxHighlight: boolean;
  /** IS nunca é calculado por este calendário: sem alíquota hardcoded. */
  selectiveTaxCalculated: false;
  stfReferendumPending: boolean;
  sources: string[];
}

function assertIsoDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`Invalid ${field}: ${value}`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`Invalid ${field}: ${value}`);
  }
}

export function resolveReformaPhase(
  referenceDate: string,
  regime: TaxpayerRegime,
  config: ReformaCalendarConfig = REFORMA_CALENDAR_2026_12,
): ReformaPhase {
  assertIsoDate(referenceDate, 'referenceDate');
  assertIsoDate(config.layoutEffectiveFrom, 'layoutEffectiveFrom');
  assertIsoDate(config.collectionEffectiveFrom, 'collectionEffectiveFrom');
  assertIsoDate(config.validationEffectiveFrom, 'validationEffectiveFrom');
  assertIsoDate(config.testHighlightUntil, 'testHighlightUntil');
  if (regime !== 'REGULAR' && regime !== 'SIMPLES_PURO') {
    throw new Error(`Invalid taxpayer regime: ${String(regime)}`);
  }

  const collectionEffective = referenceDate >= config.collectionEffectiveFrom;
  const inTestHighlight = !collectionEffective && referenceDate <= config.testHighlightUntil;

  let highlightMode: HighlightMode;
  if (collectionEffective) {
    highlightMode = 'REGULAR';
  } else if (regime === 'SIMPLES_PURO') {
    // Ato nº 27/2026 + comunicado 23/12: Simples puro sem destaque até
    // 28/02/2027; emissão no novo modelo a partir da cobrança.
    highlightMode = 'NONE';
  } else if (inTestHighlight) {
    highlightMode = 'TEST_INFORMATIVE';
  } else {
    highlightMode = 'NONE';
  }

  return {
    referenceDate,
    regime,
    layoutEffective: referenceDate >= config.layoutEffectiveFrom,
    collectionEffective,
    validationEffective: referenceDate >= config.validationEffectiveFrom,
    highlightMode,
    testHighlightRates:
      highlightMode === 'TEST_INFORMATIVE'
        ? { CBS: TEST_HIGHLIGHT_RATES.CBS, IBS: TEST_HIGHLIGHT_RATES.IBS }
        : null,
    selectiveTaxHighlight: collectionEffective,
    selectiveTaxCalculated: false,
    stfReferendumPending: config.stfReferendumPending,
    sources: [
      'NT 2026.013-RTC v1.00 + IT 2026.004 (Portal NF-e, 18/12/2026)',
      'STF ADIs 8.053/8.071 (21/12/2026), referendo pendente',
      'Comunicado conjunto RFB/CGIBS (23/12/2026)',
      'Ato Conjunto RFB/CGIBS nº 27/2026',
    ],
  };
}

/**
 * RuleSet publicado só do destaque de teste (CBS 10,4% + IBS 0,1%),
 * vigente até 28/02/2027 e sem recolhimento — o caráter informativo é
 * dado por resolveReformaPhase().highlightMode, não pelo cálculo.
 * Não inclui regra de IS: sem alíquota hardcoded.
 */
export function buildTestHighlightRuleSet(
  config: ReformaCalendarConfig = REFORMA_CALENDAR_2026_12,
): RuleSet {
  const source = 'Comunicado conjunto RFB/CGIBS (23/12/2026)';
  return {
    id: 'br-reforma-destaque-teste',
    version: '2026.12',
    effectiveFrom: '2027-01-01',
    effectiveTo: config.testHighlightUntil,
    sourceSet: [source],
    status: 'PUBLISHED',
    rules: [
      {
        id: 'cbs-destaque-teste',
        tax: 'CBS',
        validFrom: '2027-01-01',
        validTo: config.testHighlightUntil,
        ratePercent: TEST_HIGHLIGHT_RATES.CBS,
        source,
        version: '2026.12',
      },
      {
        id: 'ibs-destaque-teste',
        tax: 'IBS',
        validFrom: '2027-01-01',
        validTo: config.testHighlightUntil,
        ratePercent: TEST_HIGHLIGHT_RATES.IBS,
        source,
        version: '2026.12',
      },
    ],
  };
}
