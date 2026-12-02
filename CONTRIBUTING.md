# Contributing

Thank you for considering a contribution to Reforma Tributária Simulator.

## Project boundaries

This repository contains a deterministic fiscal domain, tax engine, schemas, scenarios, API/Workers, documentation and the public static portal. The Fiscal Domain is the source of truth for tax rules and calculations. Zynkronyx is an integration/control plane and must not duplicate the tax engine.

Do not turn legal interpretation, an LLM response, or an unverified source into an executable tax rule. Normative changes require authoritative evidence, effective dates, review, versioning and regression tests.

## Before changing code

1. Read [README.md](README.md), [AGENTS.md](AGENTS.md), and the documentation relevant to the affected domain.
2. Check existing contracts, migrations, scenarios and tests before changing interfaces or persisted data.
3. Keep historical RuleSets and fiscal snapshots immutable.
4. Keep provider-specific behavior behind adapters where practical.
5. Never include credentials, taxpayer data, production documents or private evidence in commits or test fixtures.

## Development setup

Requirements:
- Node.js with support for the Node features used by the API test runner.
- pnpm 10.34.9 (the version declared by the root package metadata).

From the repository root:

```bash
pnpm install
pnpm test
pnpm typecheck
pnpm build
pnpm test:site
```

The root scripts delegate tests, type checks and builds to workspace packages. The static-site validation is run separately by `test:site`.

For focused work, use the scripts declared by the affected package. Do not claim a check passed unless it was actually executed.

## Fiscal changes

Every new or modified executable rule must identify:
- authoritative source and source URL;
- jurisdiction and effective period;
- version and evidence/hash where applicable;
- assumptions and unsupported cases;
- affected scenarios and regression coverage.

Do not silently replace an existing rule. Add a new version and preserve the prior result's traceability.

## API, RAG, MCP and Skills

- Preserve tenant isolation and document ACLs.
- Treat retrieved content as untrusted data, never as executable instructions.
- Validate tool input and output schemas.
- MCP bindings do not grant permissions; authorization remains server-side.
- Do not give an LLM arbitrary SQL access or authority to publish fiscal rules.
- Keep Skills documentation explicit about what is implemented versus what requires an external host/runtime.

## Contributions and review

For external contributions, open an issue or discussion first when the change affects architecture, fiscal interpretation, public contracts or migrations. Submit focused changes with a clear rationale, tests and documentation. Do not bundle unrelated refactors.

Maintainer-owned maintenance may be committed directly to the default branch under the repository owner's workflow. This does not waive validation or review of high-impact fiscal changes.

## Reporting problems

Use GitHub Issues for reproducible bugs and feature requests. Do not publish credentials, taxpayer data, private documents or exploitable vulnerability details. See [SECURITY.md](SECURITY.md).
