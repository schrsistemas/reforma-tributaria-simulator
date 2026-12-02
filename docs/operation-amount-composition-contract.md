# Operation Amount Composition Contract

**Status:** additive domain input contract; taxable-base treatment remains unresolved and is not implemented by the generic calculator.

## Purpose

Keep commercial amounts distinct from tax conclusions. The operation carries:

- `grossAmount`: gross amount reported by the source operation/document;
- `items`: item-level quantities and unit prices;
- `amountComponents`: operation-level commercial adjustments reported separately.

These values are not interchangeable. The engine must not infer the taxable base from `grossAmount`, nor automatically add or subtract freight, insurance, discounts or other components.

## Component contract

Each optional `amountComponents[]` entry contains:

| Field | Meaning |
|---|---|
| `id` | Unique identifier within the operation |
| `kind` | `FREIGHT`, `INSURANCE`, `DISCOUNT` or `OTHER` |
| `amount` | Non-negative decimal amount |
| `source` | `ERP`, `FISCAL_DOCUMENT` or `MANUAL` |
| `description` | Optional descriptive label |
| `sourceReference` | Optional reference to the originating record |

Discounts are represented as positive magnitudes with `kind=DISCOUNT`; do not encode their sign by supplying a negative amount. This avoids double-negation and keeps the commercial meaning explicit.

## Current engine behavior

The generic IBS/CBS scenario engine currently:

1. validates `grossAmount` as a non-negative decimal;
2. validates component identifiers, kinds, sources and non-negative amounts;
3. calculates its demonstration `taxableBase` from the sum of `quantity × unitPrice`;
4. does not apply operation-level components to that base;
5. does not require the item sum, components and `grossAmount` to reconcile.

A mismatch is not automatically an error because the contract does not yet define the source-document composition rules, rounding stage, allocation between items, or legal treatment of each component.

## Required work before fiscal application

A production tax-base model must define, per document model and applicable legal rule:

- which components participate in the document's commercial total;
- which components participate in each tax's base;
- whether component values are allocated to items or remain at operation level;
- treatment of discounts, freight, insurance, returns and other charges;
- calculation order and rounding precision;
- source evidence, legal provision, effective dates and RuleSet version;
- reconciliation tolerances and failure behavior.

These decisions must be sourced from official legislation, regulations and current technical layouts. The generic calculator must remain explicit about unsupported cases rather than applying a universal commercial convention.

## Compatibility

`amountComponents` is optional. Existing operations remain valid without it. No database migration, API publication, or deployment is implied by this domain contract.

## Explicit commercial reconciliation utility

The domain package exposes `composeFiscalOperationAmounts(operation, policy)`. It is a commercial arithmetic utility, not a tax-base resolver.

The caller must provide an explicit `componentTreatment` entry for every component ID:

- `ADD`: add the positive component amount to the item subtotal;
- `SUBTRACT`: subtract the positive component amount;
- `EXCLUDE`: retain the component in the reported excluded total, without applying it to the composed total.

No treatment is inferred from `kind`. Missing instructions and instructions for unknown component IDs are rejected. The function uses integer arithmetic with `BigInt`, preserves the maximum input decimal scale, and does not round intermediate values.

The result reports item subtotal, included adjustment, excluded total, composed commercial total, declared gross amount, and the signed difference (`composedCommercialTotal - declaredGrossAmount`). `reconciled` is true only when that difference is exactly zero. It does not mutate the operation, rewrite `grossAmount`, or produce a taxable base.

This utility supports explicit ERP/document reconciliation experiments while keeping legal tax treatment outside the commercial composition policy.

## Item-level component allocation

A component may optionally declare `allocations[]`, each containing an existing `itemId` and a non-negative decimal `amount`. Allocation is explicit: no proportional or equal distribution is inferred.

When allocations are supplied:

- at least one allocation is required;
- each item may appear only once per component;
- every referenced item must belong to the operation;
- allocation amounts must sum exactly to the component amount, without rounding;
- an allocation mismatch is rejected.

The composition result now includes an `items[]` breakdown with each item's source subtotal, allocated included adjustment, allocated excluded amount, and composed commercial amount. Components without allocations remain operation-level and are listed in `unallocatedComponentIds`; they are not distributed across items.

This remains commercial traceability only. The allocation does not establish whether a value belongs to the IBS or CBS taxable base.

## Independent IBS/CBS commercial scenarios

The domain package exposes `composeIndependentTaxBaseScenarios(operation, policies)`. It evaluates two independent component-treatment policies, one for IBS and one for CBS, and returns each commercial composition with its own policy ID, version and source reference.

Each scenario is marked `COMMERCIAL_SCENARIO_ONLY`. The returned amount is not represented as a legally determined taxable base, does not apply rates or reductions, and is not passed to `calculateTax()`. This deliberately prevents an experimental commercial treatment from silently becoming a production tax rule.

The IBS and CBS policies must both be supplied. Each must identify a policy ID, version and source reference, and must explicitly define the treatment of every operation component through the underlying composition utility. Different policies may produce different amounts. A missing policy or incomplete provenance fails closed.

Before this output can feed an official tax calculation, a separately approved RuleSet contract must define the legal treatment, applicable document model, item-level allocation, effective period, source provision and calculation sequence for each tax. The current API is for side-by-side scenario analysis and traceability only.
