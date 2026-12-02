# Security Policy

## Supported scope

Security reports are accepted for the application, API/Workers, integrations, data handling, authentication/authorization, tenant isolation, RAG, MCP and deployment configuration in this repository.

## Reporting a vulnerability

Please do not disclose exploitable details in a public issue or discussion.

Use GitHub's private vulnerability reporting / Security Advisory workflow for this repository when it is enabled. If that option is unavailable, contact the maintainer privately through the GitHub profile and include:
- affected component and version/commit;
- impact and prerequisites;
- a minimal reproduction that uses synthetic data;
- any suggested mitigation.

Do not attach production credentials, taxpayer records, access tokens or real fiscal documents.

## Handling

The maintainer will acknowledge the report, assess impact, coordinate a fix and determine an appropriate disclosure window. Do not assume a fixed response SLA unless one is explicitly published.

## Operational safeguards

- Never use production taxpayer data in public issues or test fixtures.
- Keep credentials in the platform's secret store, not in Git.
- Treat retrieved documents and external content as untrusted input.
- Preserve tenant ACLs and server-side authorization for every MCP tool.
- Normative or fiscal-rule changes require evidence and human approval; an LLM response is not an authorization to publish a rule.
