# Fiscal Classification Contract — Proposal

**Status:** proposed; not an approved production tax model  
**Scope:** domain contract and normative-source traceability for IBS/CBS classification  
**Research baseline:** 2026-12-02  
**Effective implementation:** none implied by this document

## 1. Purpose

The domain model must distinguish three concerns:

1. **Operation facts** supplied by the ERP or fiscal document (item, NCM/NBS where applicable, location, document model, operation date).
2. **Fiscal classification** selected for the operation (CST, cClassTrib and applicable classification-specific indicators).
3. **Normative parameters** resolved from a versioned source package (rates, reductions, credits, legal references and validity).

A classification code is not itself a tax calculation. The engine must not infer a rate, reduction, credit, taxable base or document-field requirement from a label or from a partial code.

## 2. Normative evidence inspected

The Portal Nacional da NF-e was checked on 2026-12-02. Its current Informes Técnicos listing identifies **Informe Técnico 2025.002 v1.71**, published on **2026-10-30**, as the vigente document. The current table listing identifies the **cClassTrib spreadsheet as v1.71**, published on 2026-10-30, and the **cCredPres spreadsheet as v1.70**, published on 2026-10-01.

| Source | Evidence used | Engineering consequence |
|---|---|---|
| Portal Nacional da NF-e — Informe Técnico 2025.002 v1.71 | Current technical note, published 2026-10-30; its change history records updates to cClassTrib and cCredPres tables | Importer must bind each table to its own source version; do not assume all tables share one version |
| Portal Nacional da NF-e — cClassTrib table listing | Current listed version is IT 2025.002 v1.71, published 2026-10-30 | cClassTrib v1.60 is historical, not the current baseline |
| Portal Nacional da NF-e — cCredPres table listing | Current listed spreadsheet is associated with IT 2025.002 v1.70, published 2026-10-01 | cCredPres version must be independently tracked; do not label it v1.71 without an official artifact showing that |
| Lei Complementar 214/2025, compiled text | Statutory framework for IBS, CBS and IS | Legal basis references must point to specific provisions, not only to the law as a whole |

**Version correction:** an earlier draft of this contract referenced cClassTrib/cCredPres v1.60 as the current baseline. That is superseded by the official listing checked on 2026-12-02. Use cClassTrib v1.71 and cCredPres v1.70 as the current listed baselines until a newer official table is published.

The official portal listing is evidence of the current publication/version labels, but the actual XLSX files have **not yet been retrieved and checksum-verified in this repository**. No classification rows have been imported. Before importing, retrieve each actual official file and preserve its checksum, publication date, source version and retrieval timestamp. Do not use third-party mirrors as the authoritative ingestion input.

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

1. Retrieve the official table/document from the Portal Nacional da NF-e or its explicitly referenced official distribution portal.
2. Preserve the exact original artifact and compute SHA-256.
3. Record source URL, retrieval timestamp (UTC), publication date, technical-note version, table version, original filename, MIME type and checksum.
4. Parse into a staging dataset without changing the source artifact.
5. Validate workbook sheets, headers, cell types, unique codes, references, date ranges and cross-table relationships.
6. Compare with the previous official version and produce a machine-readable diff (added, changed, removed rows and changed fields).
7. Require review of additions, changes, removals and legal references.
8. Publish an immutable RuleSet version only after validation and approval.
9. Keep previous source artifacts, parsed snapshots and RuleSet versions addressable for historical recalculation.

No automated import may silently overwrite a published version. A changed checksum for an unchanged version label must be treated as a source-integrity conflict and require review.

## 5. Source artifact manifest

Each imported table must have an immutable manifest record with at least:

- `sourceId`: stable identifier for the official publisher/table family;
- `sourceUrl`: exact download URL used;
- `retrievedAt`: UTC timestamp;
- `publishedAt`: publisher's publication date;
- `technicalNote`: e.g. IT 2025.002;
- `technicalNoteVersion`: e.g. 1.71;
- `tableId`: e.g. cClassTrib or cCredPres;
- `tableVersion`: independently declared table version;
- `fileName` and `mediaType`;
- `sha256`: digest of the original bytes;
- `parserName` and `parserVersion` once parsing exists;
- `recordCount` and validation report reference once validation exists.

The manifest must not replace the original artifact. Parsed rows must retain a stable link to the manifest and source row/sheet. A hash alone is not sufficient provenance if the original file cannot be retrieved.

### 5.1 Current integrity-capture CLI

The repository now provides `scripts/normative-artifact-manifest.mjs`. It reads a local artifact as raw bytes and emits a JSON manifest with byte length and SHA-256. It does not parse spreadsheets, validate fiscal rows, download files, or publish RuleSets. The emitted `parserStatus` is deliberately `NOT_PARSED`.

Example after manually downloading the XLSX from the official portal:

```bash
node scripts/normative-artifact-manifest.mjs \\
  --file ./artifacts/cclasstrib-v1.71.xlsx \\
  --table cClassTrib \\
  --version 1.71 \\
  --technical-note "IT 2025.002" \\
  --technical-note-version 1.71 \\
  --published-at 2026-10-30 \\
  --source-url "https://www.nfe.fazenda.gov.br/PORTAL/EXACT-DOWNLOAD-URL" \\
  --retrieved-at 2026-12-02T12:00:00Z
```

The URL above is a placeholder and must be replaced by the exact URL used to download the file. The CLI only accepts HTTPS URLs on an allow-list of official fiscal-document hosts. It does not trust a version label as proof of file authenticity; reviewers must compare the artifact with the official publication and retain the original bytes.

Automated tests are in `scripts/normative-artifact-manifest.test.mjs` and use synthetic bytes strictly as test fixtures, never as normative data.

### 5.2 Official Conformidade Fácil JSON API capture

The SVRS Conformidade Fácil service list publishes these production endpoints:

- cClassTrib: `https://cff.svrs.rs.gov.br/api/v1/consultas/classTrib`
- cCredPres: `https://cff.svrs.rs.gov.br/api/v1/consultas/credPresumido`

The service documentation states that access uses mutual TLS with an ICP-Brasil X.509 certificate. The portal's API notice recommends no more than one GET per day per company; do not poll in a loop or add an automatic high-frequency schedule.

The repository provides `scripts/fetch-normative-table.mjs` to capture the raw JSON response. It selects only the two fixed official endpoints, requires a local client certificate and private key, uses HTTPS mutual TLS, a 20-second timeout and a 5 MiB response cap, rejects non-200 responses, redirects and non-JSON content, verifies JSON syntax, preserves exact response bytes, and writes a sidecar SHA-256 manifest. It does not transform rows, infer fiscal rules or publish a RuleSet.

Example for the currently listed cClassTrib version:

```bash
node scripts/fetch-normative-table.mjs \
  --table classTrib \
  --version 1.71 \
  --published-at 2026-10-30 \
  --technical-note-version 1.71 \
  --cert ./private/consumer-certificate.pem \
  --key ./private/consumer-private-key.pem \
  --out ./artifacts/cclasstrib-v1.71.json
```

For cCredPres, use `--table credPresumido --version 1.70 --published-at 2026-10-01 --technical-note-version 1.70` and a distinct output path. Version and publication metadata are operator-supplied from the official portal listing; the response is not treated as proof of those labels. Review the downloaded response and manifest against the portal before approving it as a source artifact.

The API capture requires a valid client certificate. No certificate is embedded in the repository, and the API has not been called from this implementation environment. Therefore no real SVRS JSON artifact or digest is claimed as captured. The official static XLSX download remains a separate source artifact and is not replaced by this API response.

Tests in `scripts/fetch-normative-table.test.mjs` validate argument configuration, fixed-host/HTTPS restrictions, mTLS option forwarding, successful JSON transport, rejection of redirects/non-200 responses, content-type enforcement, response-size limits, request timeout, artifact/manifest integrity, no-overwrite behavior, rollback and concurrent publication. The HTTPS transport is injected only in tests so response handling can be exercised with deterministic mocks. These tests do not prove connectivity, certificate acceptance or the live response schema.

#### Publication behavior and recovery

The CLI stages the JSON and its manifest as temporary files in the destination directory, then publishes each destination with a no-overwrite hard link. If publishing the manifest fails after the JSON link was created, the CLI attempts to remove the JSON link created by that invocation. Existing destination files are never intentionally overwritten, and concurrent publishers targeting the same pair cannot both claim the same destination names.

This is a two-file publication protocol with rollback, **not a filesystem transaction**. A forced process termination or machine failure between the two link operations can leave one destination without its pair. On restart, the operator must treat an artifact without its sidecar manifest (or a manifest without its artifact) as incomplete, preserve it for investigation, and not import it. The current CLI does not perform automatic orphan recovery or overwrite an existing destination. Use a new versioned output path after reviewing/removing incomplete files manually.

The tests cover successful pair publication, collision with an existing artifact, collision with an existing manifest (including rollback), and concurrent attempts. They are filesystem tests using temporary directories; they do not validate power-loss durability or network-filesystem semantics.

## 6. Explicit non-goals

This proposal does not:

- declare any tax rate or reduction;
- assert that a CST/cClassTrib combination is valid for every document model;
- implement tax-base rules, credits, special regimes or destination allocation;
- replace legal review;
- certify the current generic IBS/CBS calculator as production-ready;
- treat a third-party mirror, CSV export or manually copied table as an official source artifact.

## 7. Official sources

- Portal Nacional da NF-e — Documentos / Diversos: https://www.nfe.fazenda.gov.br/PORTAL/listaConteudo.aspx?tipoConteudo=%2FNJarYc9nus%3D
- Portal Nacional da NF-e — Informes Técnicos: https://www.nfe.fazenda.gov.br/PORTAL/listaConteudo.aspx?tipoConteudo=hXzemuyNHW4%3D
- Informe Técnico 2025.002 v1.71 — publication listed on 2026-10-30 (official portal listing above).
- Lei Complementar 214/2025 (Planalto): https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm

## 8. Approval gate

Before implementing the full classification model, review and approve:

- exact document models and operation scenarios in scope;
- source table artifacts and versions to import;
- the normalized schema and preservation of original source rows;
- the legal-review process for table diffs;
- unsupported and ambiguous scenario behavior;
- historical recalculation and migration policy.
