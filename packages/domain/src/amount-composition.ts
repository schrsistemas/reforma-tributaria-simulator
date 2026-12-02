import type {
  DecimalString,
  FiscalOperation,
  FiscalAmountComponentKind,
} from './types.js';

export type CommercialComponentTreatment = 'ADD' | 'SUBTRACT' | 'EXCLUDE';

/** Explicit commercial reconciliation instructions, keyed by component ID. */
export interface FiscalAmountCompositionPolicy {
  componentTreatment: Record<string, CommercialComponentTreatment>;
}

export interface FiscalItemAmountComposition {
  itemId: string;
  itemSubtotal: DecimalString;
  allocatedComponentAdjustment: DecimalString;
  excludedComponentAmount: DecimalString;
  composedCommercialAmount: DecimalString;
}

export interface FiscalAmountCompositionResult {
  itemSubtotal: DecimalString;
  includedComponentAdjustment: DecimalString;
  excludedComponentsTotal: DecimalString;
  composedCommercialTotal: DecimalString;
  declaredGrossAmount: DecimalString;
  difference: DecimalString;
  reconciled: boolean;
  items: FiscalItemAmountComposition[];
  unallocatedComponentIds: string[];
}

interface ScaledDecimal { value: bigint; scale: number; }

function parseDecimal(value: string, field: string): ScaledDecimal {
  const normalized = value.trim().replace(',', '.');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    throw new Error(`Invalid decimal in ${field}: ${value}`);
  }
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [whole, fraction = ''] = unsigned.split('.');
  return {
    value: (negative ? -1n : 1n) *
      (BigInt(whole) * 10n ** BigInt(fraction.length) + BigInt(fraction || '0')),
    scale: fraction.length,
  };
}

function rescale(value: ScaledDecimal, scale: number): bigint {
  return value.scale === scale
    ? value.value
    : value.value * 10n ** BigInt(scale - value.scale);
}

function format(value: bigint, scale: number): string {
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  if (scale === 0) return sign + absolute.toString();
  const divisor = 10n ** BigInt(scale);
  return `${sign}${absolute / divisor}.${(absolute % divisor).toString().padStart(scale, '0')}`;
}

function add(left: ScaledDecimal, right: ScaledDecimal): ScaledDecimal {
  const scale = Math.max(left.scale, right.scale);
  return { value: rescale(left, scale) + rescale(right, scale), scale };
}

function negate(value: ScaledDecimal): ScaledDecimal {
  return { value: -value.value, scale: value.scale };
}

function multiply(left: ScaledDecimal, right: ScaledDecimal): ScaledDecimal {
  return { value: left.value * right.value, scale: left.scale + right.scale };
}

function kindIsSupported(value: string): value is FiscalAmountComponentKind {
  return ['FREIGHT', 'INSURANCE', 'DISCOUNT', 'OTHER'].includes(value);
}

/** Commercial arithmetic only; it does not determine or modify any tax base. */
export function composeFiscalOperationAmounts(
  operation: FiscalOperation,
  policy: FiscalAmountCompositionPolicy,
): FiscalAmountCompositionResult {
  if (!operation || typeof operation !== 'object' || Array.isArray(operation)) {
    throw new Error('Invalid fiscal operation');
  }
  if (!Array.isArray(operation.items) || operation.items.length === 0) {
    throw new Error('At least one operation item is required');
  }
  if (!policy || typeof policy !== 'object' || Array.isArray(policy) ||
      !policy.componentTreatment || typeof policy.componentTreatment !== 'object' ||
      Array.isArray(policy.componentTreatment)) {
    throw new Error('Explicit component treatment policy is required');
  }

  const itemIds = new Set<string>();
  const itemSubtotals = new Map<string, ScaledDecimal>();
  for (const item of operation.items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id.trim() ||
        typeof item.quantity !== 'string' || typeof item.unitPrice !== 'string') {
      throw new Error('Invalid fiscal operation item for amount composition');
    }
    if (itemIds.has(item.id)) throw new Error(`Duplicate fiscal item id: ${item.id}`);
    itemIds.add(item.id);
    const quantity = parseDecimal(item.quantity, `item ${item.id}.quantity`);
    const unitPrice = parseDecimal(item.unitPrice, `item ${item.id}.unitPrice`);
    if (quantity.value < 0n || unitPrice.value < 0n) {
      throw new Error(`Negative quantity or unit price: ${item.id}`);
    }
    itemSubtotals.set(item.id, multiply(quantity, unitPrice));
  }

  const itemAdjustments = new Map<string, ScaledDecimal>();
  const itemExcludedAmounts = new Map<string, ScaledDecimal>();
  for (const itemId of itemIds) {
    itemAdjustments.set(itemId, { value: 0n, scale: 0 });
    itemExcludedAmounts.set(itemId, { value: 0n, scale: 0 });
  }

  const components = operation.amountComponents ?? [];
  const knownIds = new Set<string>();
  const unallocatedComponentIds: string[] = [];
  let includedAdjustment: ScaledDecimal = { value: 0n, scale: 0 };
  let excludedTotal: ScaledDecimal = { value: 0n, scale: 0 };

  for (const component of components) {
    if (!component || typeof component !== 'object' ||
        typeof component.id !== 'string' || !component.id.trim()) {
      throw new Error('Invalid operation amount component');
    }
    if (knownIds.has(component.id)) throw new Error(`Duplicate operation amount component id: ${component.id}`);
    knownIds.add(component.id);
    if (!kindIsSupported(component.kind)) {
      throw new Error(`Invalid operation amount component kind: ${component.id}`);
    }
    if (typeof component.amount !== 'string') {
      throw new Error(`Invalid amount component decimal: ${component.id}`);
    }
    const amount = parseDecimal(component.amount, `component ${component.id}.amount`);
    if (amount.value < 0n) throw new Error(`Negative operation amount component: ${component.id}`);

    const treatment = policy.componentTreatment[component.id];
    if (!['ADD', 'SUBTRACT', 'EXCLUDE'].includes(treatment)) {
      throw new Error(`Missing or invalid commercial treatment for component: ${component.id}`);
    }
    const signedAmount = treatment === 'SUBTRACT' ? negate(amount) : amount;
    if (treatment === 'EXCLUDE') excludedTotal = add(excludedTotal, amount);
    else includedAdjustment = add(includedAdjustment, signedAmount);

    if (component.allocations !== undefined) {
      if (!Array.isArray(component.allocations) || component.allocations.length === 0) {
        throw new Error(`Invalid item allocations for component: ${component.id}`);
      }
      let allocatedTotal: ScaledDecimal = { value: 0n, scale: 0 };
      const allocationItemIds = new Set<string>();
      for (const allocation of component.allocations) {
        if (!allocation || typeof allocation !== 'object' ||
            typeof allocation.itemId !== 'string' || !allocation.itemId.trim() ||
            typeof allocation.amount !== 'string') {
          throw new Error(`Invalid item allocation for component: ${component.id}`);
        }
        if (!itemIds.has(allocation.itemId)) {
          throw new Error(`Unknown item in component allocation: ${component.id} -> ${allocation.itemId}`);
        }
        if (allocationItemIds.has(allocation.itemId)) {
          throw new Error(`Duplicate item allocation: ${component.id} -> ${allocation.itemId}`);
        }
        allocationItemIds.add(allocation.itemId);
        const allocatedAmount = parseDecimal(allocation.amount, `component ${component.id}.allocation`);
        if (allocatedAmount.value < 0n) {
          throw new Error(`Negative item allocation: ${component.id} -> ${allocation.itemId}`);
        }
        allocatedTotal = add(allocatedTotal, allocatedAmount);
        if (treatment === 'EXCLUDE') {
          itemExcludedAmounts.set(
            allocation.itemId,
            add(itemExcludedAmounts.get(allocation.itemId)!, allocatedAmount),
          );
        } else {
          const previous = itemAdjustments.get(allocation.itemId)!;
          itemAdjustments.set(allocation.itemId, add(
            previous,
            treatment === 'SUBTRACT' ? negate(allocatedAmount) : allocatedAmount,
          ));
        }
      }
      if (allocatedTotal.value !== rescale(amount, allocatedTotal.scale) ||
          amount.value !== rescale(allocatedTotal, amount.scale)) {
        throw new Error(`Component allocations do not equal component amount: ${component.id}`);
      }
    } else {
      unallocatedComponentIds.push(component.id);
    }
  }

  for (const componentId of Object.keys(policy.componentTreatment)) {
    if (!knownIds.has(componentId)) {
      throw new Error(`Commercial treatment references unknown component: ${componentId}`);
    }
  }

  const itemSubtotal = [...itemSubtotals.values()].reduce(add, { value: 0n, scale: 0 });
  const composed = add(itemSubtotal, includedAdjustment);
  const declared = parseDecimal(operation.grossAmount, 'operation.grossAmount');
  const difference = add(composed, negate(declared));
  const itemResults = [...itemSubtotals.entries()].map(([itemId, subtotal]) => {
    const adjustment = itemAdjustments.get(itemId)!;
    const excluded = itemExcludedAmounts.get(itemId)!;
    const itemComposed = add(subtotal, adjustment);
    const scale = Math.max(subtotal.scale, adjustment.scale, excluded.scale, itemComposed.scale);
    return {
      itemId,
      itemSubtotal: format(rescale(subtotal, scale), scale),
      allocatedComponentAdjustment: format(rescale(adjustment, scale), scale),
      excludedComponentAmount: format(rescale(excluded, scale), scale),
      composedCommercialAmount: format(rescale(itemComposed, scale), scale),
    };
  });
  const scale = Math.max(
    itemSubtotal.scale, includedAdjustment.scale, excludedTotal.scale,
    composed.scale, declared.scale, difference.scale,
  );

  return {
    itemSubtotal: format(rescale(itemSubtotal, scale), scale),
    includedComponentAdjustment: format(rescale(includedAdjustment, scale), scale),
    excludedComponentsTotal: format(rescale(excludedTotal, scale), scale),
    composedCommercialTotal: format(rescale(composed, scale), scale),
    declaredGrossAmount: format(rescale(declared, scale), scale),
    difference: format(rescale(difference, scale), scale),
    reconciled: difference.value === 0n,
    items: itemResults,
    unallocatedComponentIds,
  };
}
