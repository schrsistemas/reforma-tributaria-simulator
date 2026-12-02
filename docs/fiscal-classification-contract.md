# Fiscal Classification Contract — Proposal

**Status:** proposed; not an approved production tax model  
**Scope:** domain contract and normative-source traceability for IBS/CBS classification  
**Effective implementation:** none implied by this document

## 1. Purpose

The domain model must distinguish three concerns:

1. **Operation facts** supplied by the ERP or fiscal document (item, NCM/NBS where applicable, location, document model, operation date).
2. **Fiscal classification** selected for the operation (CST, cClassTrib and applicable classification-specific indicators).
3. **Normative parameters** resolved from a versioned source package (rates, reductions, credits, legal references and validity).

A classification code is not itself a tax calculation. The engine must not infer a rate, reduction, credit, taxable base or document-field requirement from a label or from a partial code.

## 2. Normative evidence inspected

| Source | Evidence used | Engineering consequence |
|---|---|---|
| Receita Federal — Legislação da Reforma Tributária | Lists EC 132/2023, LC 214/2025, LC 227/2026 and Decreto 12.955/2026 as regulatory milestones | Rules must identify the legal instrument and its version/publication context |
| Portal Nacional da NF-e — Informe Técnico 2025.002 v1.60 | Defines CST-IBS/CBS, cClassTrib, legal references, CBS/IBS regulation references, rate type, pRedIBS, pRedCBS and group indicators | Classification metadata and calculation parameters must be represented separately |
| Portal Nacional da NF-e — classification table listing | Identifies the cClassTrib table version associated with IT 2025.002 v1.60 and publication on 23/06/2026 | Table imports must retain source version and publication identity |
| Lei Complementar 214/2025, compiled text | Establishes the statutory framework for IBS, CBS and IS | Legal basis references must point to specific provisions, not only to the law as a whole |

The exact source URLs are recorded below. Before importing a table, retrieve the actual official file and preserve its checksum, publication date, source version and retrieval timestamp. This proposal does not embed a manually transcribed cClassTrib table.

## 3. Domain contract requirements

### 3.1 Classification identity

The future classification record must preserve, without lossy conversion:

- CST-IBS/CBS code;
- cClassTrib code;
- official short name and description;
- legal basis reference;
- source document and table version;
- publication and effective dates, when supplied by the source.

Do not derive cClassTrib by concatenating or truncating CST. The technical note describes a relationship between the first three digits, but the complete official code remains the authoritative identifier.

### 3.2 Calculation parameters

The resolved rule data must separately represent, when applicable and supported by the official table or legal source:

- rate type;
- IBS rate and CBS rate;
- pRedIBS and pRedCBS;
- cCredPres and the applicable credit parameters;
- indicators for required, optional or prohibited fiscal-document groups;
- legal references for each parameter.

An absent field is not equivalent to zero, false, exemption or permission. Preserve explicit source semantics and reject unsupported combinations.

### 3.3 Operation context

The operation input must be capable of carrying source facts without embedding tax conclusions:

- document model and schema version;
- operation date;
- item NCM/NBS or service classification where applicable;
- origin and destination jurisdiction facts;
- operation type and relevant party attributes;
- ERP-provided classification proposal, clearly distinguished from an engine-resolved classification.

The exact required fields depend on the document model and the official technical note. Do not make every field mandatory for every document type.

### 3.4 Resolution and traceability

Every calculation result must be reproducible from:

- operation input snapshot or immutable input reference;
- published RuleSet ID and version;
- source table/document version;
- selected CST and cClassTrib;
- matched rule IDs;
- legal provision references;
- engine version and rounding policy;
- warnings and unresolved classification conditions.

The resolver must fail closed when multiple published classifications or rules match, when required source data is missing, or when the source package is incomplete.

## 4. Import and publication lifecycle

Recommended lifecycle:

1. Retrieve the official table/document.
2. Preserve the original artifact and compute a cryptographic checksum.
3. Parse into a staging dataset without changing the source artifact.
4. Validate schema, unique codes, references, date ranges and cross-table relationships.
5. Compare with the previous official version and produce a machine-readable diff.
6. Require review of additions, changes, removals and legal references.
7. Publish an immutable RuleSet version.
8. Keep previous versions addressable for historical recalculation.

No automated import may silently overwrite a published version.

## 5. Explicit non-goals

This proposal does not:

- declare any tax rate or reduction;
- assert that a CST/cClassTrib combination is valid for every document model;
- implement tax-base rules, credits, special regimes or destination allocation;
- replace legal review;
- certify the current generic IBS/CBS calculator as production-ready.

## 6. Official sources

- Receita Federal — Legislação: https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/reforma-tributaria-do-consumo/legislacao/
- Portal Nacional da NF-e — Documentos: https://www.nfe.fazenda.gov.br/PORTAL/listaConteudo.aspx?tipoConteudo=%2FNJarYc9nus%3D
- Informe Técnico 2025.002 v1.60 (Portal Nacional da NF-e): https://www.nfe.fazenda.gov.br/portal/exibirArquivo.aspx?AspxAutoDetectCookieSupport=1&conteudo=jxTMMQeEVM8%3D
- Lei Complementar 214/2025 (Planalto): https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm

## 7. Approval gate

Before implementing the full classification model, review and approve:

- exact document models and operation scenarios in scope;
- source table artifacts and versions to import;
- the normalized schema and preservation of original source rows;
- the legal-review process for table diffs;
- unsupported and ambiguous scenario behavior;
- historical recalculation and migration policy.
