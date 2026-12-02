export type TaxCode='IBS'|'CBS';
export type DecimalString=string;
/** Technical input bound for exact decimal arithmetic; not a statutory tax limit. */
export const MAX_DECIMAL_SCALE = 18;
/** Maximum integer digits accepted by the generic tax engine. */
export const MAX_DECIMAL_INTEGER_DIGITS = 36;
export type RoundingMode='HALF_UP'|'HALF_EVEN'|'DOWN'|'UP';

export interface RoundingPolicy {
  scale:number;
  mode:RoundingMode;
}

/**
 * Commercial operation-level adjustments reported by the source system.
 * These values are descriptive inputs only; they do not define taxable-base
 * treatment. That treatment must come from a separately resolved fiscal rule.
 */
export type FiscalAmountComponentKind = 'FREIGHT' | 'INSURANCE' | 'DISCOUNT' | 'OTHER';
export type FiscalAmountComponentSource = 'ERP' | 'FISCAL_DOCUMENT' | 'MANUAL';

export interface FiscalAmountComponentAllocation {
  itemId: string;
  amount: DecimalString;
}

export interface FiscalAmountComponent {
  id: string;
  kind: FiscalAmountComponentKind;
  amount: DecimalString;
  source: FiscalAmountComponentSource;
  description?: string;
  sourceReference?: string;
  /** Optional explicit allocation; allocated amounts must sum to component.amount. */
  allocations?:FiscalAmountComponentAllocation[];
}

export interface FiscalOperation {
  id:string;
  issuedAt:string;
  grossAmount:DecimalString;
  currency:'BRL';
  items:FiscalItem[];
  /** Commercial adjustments; not automatically included in taxableBase. */
  amountComponents?:FiscalAmountComponent[];
  payment?:PaymentReference;
}
export interface FiscalItem {
  id:string;
  description:string;
  quantity:DecimalString;
  unitPrice:string;
  ncm?:string;
  cfop?:string;
  taxProfile:TaxProfile;
}
export interface TaxProfile {
  regime:string;
  classification?:string;
  reductionPercent?:DecimalString;
}
export interface TaxRule {
  id:string;
  tax:TaxCode;
  validFrom:string;
  validTo?:string;
  ratePercent:DecimalString;
  source:string;
  version:string;
  rounding?:RoundingPolicy;
}
export interface TaxResult {
  operationId:string;
  calculationVersion:string;
  taxes:Record<TaxCode,TaxAmount>;
  totalTax:DecimalString;
  taxableBase:DecimalString;
  ruleTrace:RuleTrace[];
  roundingPolicy:RoundingPolicy;
}
export interface TaxAmount { base:DecimalString; ratePercent:DecimalString; amount:DecimalString; }
export interface RuleTrace { ruleId:string; tax:TaxCode; source:string; version:string; }
export interface PaymentReference { transactionId:string; grossAmount:DecimalString; installments:number; }
export interface SplitAllocation { paymentId:string; tax:TaxCode; amount:DecimalString; status:'PENDING'|'SETTLED'|'REVERSED'; }

export type SplitPaymentStatus='CREATED'|'ALLOCATED'|'PARTIALLY_SETTLED'|'SETTLED'|'REVERSED';

export interface SplitPaymentSettlement {
  paymentId:string;
  operationId:string;
  grossAmount:DecimalString;
  supplierNetAmount:DecimalString;
  allocations:SplitAllocation[];
  status:SplitPaymentStatus;
  reconciled:boolean;
}

