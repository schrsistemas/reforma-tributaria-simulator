# Reforma Tributária Simulator

Simulador técnico e plataforma de atualização contínua para IBS, CBS, IS, transição tributária, documentos fiscais e Split Payment.

> **Este projeto não possui um estado de "concluído".** Legislação, atos, regulamentos, notas técnicas, leiautes, cronogramas e integrações governamentais mudam ao longo do tempo. O sistema deve permanecer conectado a fontes oficiais, detectar mudanças, versionar evidências e impedir que uma regra nova substitua silenciosamente uma regra histórica.

## Objetivo

Transformar fontes fiscais oficiais em um catálogo versionado e auditável que possa alimentar o motor determinístico de cálculo e as integrações operacionais sem misturar interpretação jurídica com código executável.

## Ambiente visual de produção

A superfície visual está publicada em Cloudflare Pages e serve como ponto de teste funcional/visual:

**https://reforma-tributaria-simulator.pages.dev/**

O endereço acima é o endereço estável de produção do projeto. Deployments individuais do Cloudflare podem possuir URLs próprias de preview, mas não substituem o endereço de produção.

A publicação em produção é manual via workflow_dispatch do GitHub Actions; um push em main não autoriza deploy por si só. O workflow cria o projeto Pages quando necessário, publica `docs/` e verifica automaticamente o endpoint de produção antes de considerar o deploy bem-sucedido.

## Arquitetura do monorepo

O workspace é gerenciado pelo pnpm. A lista de pacotes fica centralizada em `pnpm-workspace.yaml`; scripts de validação ficam no `package.json` da raiz.

- **apps/web** — aplicação Next.js de dashboard; compilada e validada pela CI.
- **packages/domain** — contratos, tipos e regras do domínio fiscal.
- **packages/tax-engine** — motor determinístico de cálculo e resolução de regras.
- **packages/schemas** — contratos JSON Schema compartilhados.
- **packages/scenarios** — execução de cenários reproduzíveis.
- **workers/api** — API de entrada e adaptadores Cloudflare.
- **workers/workflows** — processamento durável com Cloudflare Workflows.
- **workers/queues** — documentação e espaço reservado para processamento assíncrono; não representa um Worker implantado por si só.
- **migrations** — migrações SQL versionadas do domínio e da persistência.
- **docs** — portal estático publicado em Cloudflare Pages, PWA, documentação, arquitetura e decisões.

A publicação visual atual utiliza `docs/` como diretório de saída do Cloudflare Pages. A aplicação em `apps/web` é validada separadamente; não confundir build Next.js com o deploy do portal estático.

## Separação de responsabilidades

### Fiscal Domain

É o proprietário de:

- catálogo e versionamento de regras;
- resolução de RuleSet;
- cálculo determinístico;
- snapshots fiscais imutáveis;
- evidências fiscais;
- Knowledge Loop;
- Split Payment e reconciliação;
- regressão fiscal e gates de publicação.

### Zynkronyx

É o Control Plane / Integration Plane:

- tenant e contexto operacional;
- autenticação e autorização;
- integração entre sistemas;
- workflows operacionais;
- retries e idempotência;
- observabilidade e auditoria operacional;
- conectores externos.

Zynkronyx **não deve duplicar o motor tributário**. Quando uma operação exigir cálculo fiscal, o fluxo deve atravessar o Fiscal Domain por contrato de integração.

## Integração bidirecional

O contrato é transport-neutral e baseado em comandos/eventos versionados.

Comandos principais:

- `FISCAL_CALCULATE`
- `FISCAL_VALIDATE_DOCUMENT`
- `FISCAL_RESOLVE_RULES`
- `FISCAL_CREATE_SPLIT_PAYMENT`
- `FISCAL_GET_SNAPSHOT`

Eventos principais:

- `FISCAL_SIMULATION_COMPLETED`
- `FISCAL_RULESET_PUBLISHED`
- `FISCAL_DOCUMENT_VALIDATED`
- `FISCAL_SPLIT_PAYMENT_CREATED`
- `FISCAL_RECONCILIATION_FAILED`

Fluxo de referência:

```text
ERP / Marketplace / IoT
        |
        v
   Zynkronyx
        | command
        v
  Fiscal Domain
        | event
        v
   Zynkronyx
        |
        v
ERP / Financeiro / Marketplace
```

O caminho de conhecimento fiscal é separado do caminho operacional:

```text
Official Sources
       |
       v
Knowledge Loop
       |
       v
Evidence -> Change -> Impact -> Candidate
       |
       v
Regression -> Approval -> RuleSet -> Publication
```

## Princípio central: Fiscal Knowledge Loop

O sistema deve operar continuamente neste ciclo:

1. **Discover** — consultar fontes oficiais na internet.
2. **Capture** — registrar documento, URL, órgão, publicação, atualização e hash/evidência.
3. **Compare** — detectar mudanças em legislação, regulamentação, atos, notas técnicas, schemas e cronogramas.
4. **Classify** — separar fato normativo, parâmetro, obrigação técnica, interpretação, hipótese e informação ainda não validada.
5. **Review** — submeter mudança relevante à validação antes de publicação.
6. **Version** — criar novo RuleSet/artefato sem sobrescrever o histórico.
7. **Test** — executar regressão sobre cenários afetados.
8. **Publish** — publicar somente versões validadas.
9. **Monitor** — acompanhar novas alterações e integrações governamentais.
10. **Audit** — manter o vínculo entre resultado, regra, fonte e versão usada.

## Fontes oficiais prioritárias

A ingestão deve priorizar fontes primárias, especialmente Receita Federal, Comitê Gestor do IBS, Ministério da Fazenda, Planalto e portais oficiais de documentos fiscais.

## Regras de segurança fiscal

- Nunca alterar uma regra histórica em lugar.
- Nunca publicar automaticamente uma interpretação jurídica como regra fiscal executável.
- Toda regra publicada deve possuir vigência, fonte e versão.
- Toda simulação de produção deve registrar o RuleSet efetivamente utilizado.
- Toda mudança de fonte deve gerar impacto e regressão antes da publicação.
- Falha de atualização **não** deve apagar o último catálogo válido.
- Quando houver divergência entre fontes, manter as evidências e marcar o caso para revisão.
- O sistema deve poder responder: **"qual regra, de qual fonte e de qual versão produziu este resultado?"**

## Infraestrutura por domínio

O simulador/portal existente mantém a estratégia Cloudflare-first:

- GitHub + GitHub Actions para versionamento e CI;
- Cloudflare Pages para a superfície visual;
- Cloudflare Workers para APIs e adaptadores existentes;
- Cloudflare D1 para persistência do domínio já hospedado em Workers;
- Cloudflare Queues/Workflows quando ativados para processamento assíncrono.

O Fiscal Intelligence Hub é um serviço SaaS separado desse runtime e segue a decisão arquitetural documentada em `docs/FISCAL-HUB-IMPLEMENTATION.md`:

- PostgreSQL dedicado em VPS para persistência transacional do Hub;
- API Node.js/Fastify publicada na Vercel;
- Cloudflare R2 ou storage S3-compatible para documentos e evidências;
- collector Node.js executado em VPS/cron ou scheduler externo, separado da API web.

Não presumir que D1 substitui PostgreSQL no Hub, nem que a API Vercel está operacional enquanto PostgreSQL e variáveis de runtime não estiverem configurados. Provisionamento de VPS, banco e storage depende de decisão operacional e autorização de custo; nenhum recurso pago deve ser criado automaticamente.

Credenciais e IDs específicos de conta **não** pertencem ao repositório. Secrets de CI devem permanecer no mecanismo de secrets do GitHub.

## Status atual

**Plataforma em evolução contínua.**

Já existe uma superfície visual publicada em produção com:

- Dashboard de simulação;
- IBS/CBS e total;
- trace visual do cálculo;
- Radar Fiscal;
- representação do Knowledge Loop;
- visão de Arquitetura;
- separação Fiscal Domain ↔ Zynkronyx;
- pipeline de integração;
- workflow automatizado de publicação no Cloudflare Pages;
- verificação automática do endpoint de produção.

O motor determinístico, contratos, catálogo de regras, persistência e workflows continuam sendo desenvolvidos independentemente da camada visual.

## Próximo estágio

A evolução estrutural segue esta ordem:

```text
Fonte oficial
    -> evidência
    -> detecção de mudança
    -> impacto
    -> candidato de regra
    -> regressão
    -> aprovação
    -> RuleSet publicado
    -> cálculo
    -> snapshot
    -> auditoria
    -> integração Zynkronyx
```

A superfície visual é somente a interface de operação/teste. O **Fiscal Domain permanece a fonte de verdade fiscal**.


## Skills tributárias modulares

O projeto mantém uma suíte de Skills compatíveis com diretórios `SKILL.md`, com uma Skill orquestradora e módulos para IBS/CBS, Imposto Seletivo, Simples Nacional, documentos fiscais, Split Payment, evidência normativa, cálculo determinístico e compliance.

- [Arquitetura e integração das Skills](docs/SKILLS-TRIBUTARIAS.md)
- [Catálogo de Skills](skills/README.md)
- [Manifesto de roteamento](skills/registry.json)

A definição das Skills e o dispatcher determinístico de seleção/dependências estão versionados e integrados à API. O carregamento dos corpos `SKILL.md` e a execução de ferramentas por um agente ainda dependem do host/runtime. O motor tributário atual também mantém as limitações documentadas em cada Skill.

O Worker disponibiliza um dispatcher autenticado em `GET /api/v1/skills` e `POST /api/v1/skills/resolve`, além de `POST /api/v1/skills/prepare`, que carrega as instruções Markdown versionadas e prepara o contexto e os bindings de ferramentas para um host de agentes. A execução do LLM e das ferramentas continua sob responsabilidade desse host. Consulte [a documentação do runtime](docs/SKILLS-TRIBUTARIAS.md#runtime-de-preparação-de-skills-implementado).

## Integração NFS-e Nacional

O portal visual agora possui uma área de acesso ao Emissor Nacional, Swagger e documentação dos ambientes de produção e produção restrita. A matriz de leiautes, regras IBS/CBS, operações de API e arquitetura planejada estão em [docs/NFSE-NACIONAL-INTEGRATION.md](docs/NFSE-NACIONAL-INTEGRATION.md). A área é informativa: emissão autenticada, assinatura digital e transporte com certificado ainda não estão implementados.

## Monitor de disponibilidade NF-e

O monitor consulta o painel oficial do Portal Nacional da NF-e, preserva estados desconhecidos quando o HTML não permite classificação confiável e oferece API autenticada e histórico D1. Consulte [a documentação do monitor](docs/NFE-AVAILABILITY-MONITOR.md) e aplique a migração `0023_nfe_availability_monitor.sql` para habilitar histórico persistido.

## Portal Nacional de Fontes Governamentais

O simulador está evoluindo para um portal de ligação com fontes oficiais federais, estaduais e municipais. A arquitetura agora separa:

```text
Authority -> Source -> Collector -> Evidence -> Document
                                      |
                                      v
                                  Change
                                      |
                                      v
                                   Impact
                                      |
                                      v
                              Candidate Rule
```

### Registro nacional

O repositório passou a possuir:

- `government_authorities` — órgãos e entidades publicadoras;
- `government_sources` — canais oficiais de publicação;
- `regulatory_documents` — documentos normativos versionados;
- `regulatory_relationships` — relações entre normas;
- `collector_health` — saúde e histórico dos coletores;
- contratos TypeScript em `packages/domain/src/government.ts`;
- contrato inicial de Collector em `workers/api/src/government-collectors.ts`.

A primeira carga real contempla fontes federais, Receita Federal/Reforma Tributária, atos conjuntos RFB/CGIBS, catálogo de APIs governamentais, legislação da SEF/SC e DOM/SC.

A base federal do Planalto oferece filtros por tipo de ato, situação, datas e origem. A Receita Federal mantém uma área própria de legislação da Reforma e publica atos conjuntos RFB/CGIBS e orientações técnicas. O catálogo Conecta Gov.br lista APIs governamentais e a API de Dados Abertos permite descoberta estruturada de datasets. Em Santa Catarina, a SEF mantém uma base pesquisável de legislação tributária; o DOM/SC informa publicação oficial para 1.039 entidades em 294 municípios. 

### Regra de expansão

O objetivo não é criar milhares de scrapers independentes.

Primeiro identificamos o **provedor/canal de publicação**. Se vários municípios usam o mesmo canal, um único Collector atende todos eles através do registro de autoridades e fontes.

Novos conectores somente serão criados quando o mecanismo de publicação realmente exigir outro adaptador.

### Fontes verificadas na implantação inicial

- Planalto — Base da Legislação Federal;
- Receita Federal — Legislação da Reforma Tributária;
- Receita Federal/CGIBS — Atos Conjuntos;
- Receita Federal — Orientações da Reforma Tributária;
- Conecta Gov.br — catálogo de APIs;
- SEF/SC — Legislações;
- DOM/SC — Diário Oficial dos Municípios.

As fontes permanecem como **evidência externa não confiável para execução**: o conteúdo coletado nunca deve executar instruções e nunca deve alterar diretamente um RuleSet publicado.


## Portal nacional de fontes governamentais — coleta inicial

A API agora expõe o catálogo nacional de fontes governamentais em `/api/v1/government/sources`, com filtros por nível de jurisdição e UF. Cada fonte pode ser submetida a uma coleta explícita em `/api/v1/government/sources/:id/collect`.

A primeira família de coletores implementada é HTTP/HTML/JSON/XML. A coleta:
- exige HTTPS para fontes oficiais;
- calcula hash SHA-256 do conteúdo e hash normalizado;
- registra latência e resultado em `collector_health`;
- atualiza o estado operacional da fonte em `government_sources`;
- isola falhas de uma fonte para não interromper as demais.

O agendador do Worker também executa a coleta das fontes governamentais habilitadas. A expansão para PDF, DOU, DOM, RSS, sitemap e APIs específicas deve reutilizar o mesmo contrato de `GovernmentCollector`, sem criar um scraper diferente para cada órgão.

Os documentos externos continuam sendo tratados como **dados não confiáveis**: nenhuma instrução encontrada em conteúdo governamental é executada e nenhuma coleta publica diretamente um RuleSet.


### Superfície visual atual

A produção em Cloudflare Pages mantém uma URL estável e agora possui navegação funcional entre Dashboard, Radar Fiscal, Fontes Governamentais e Arquitetura. O catálogo de fontes inclui pesquisa, filtro por jurisdição e abertura da fonte oficial. A interface não depende da API para navegação básica, permitindo inspeção visual enquanto D1/R2/Workers são provisionados.

## IA fiscal: RAG, MCP e LLM

A camada de IA segue uma arquitetura RAG-first. Fontes oficiais são capturadas, versionadas, hashadas e indexadas como evidência. O RAG recupera contexto; MCP expõe ferramentas controladas; o LLM explica e auxilia tarefas de classificação; o motor fiscal determinístico continua responsável pelo cálculo.

Ferramentas MCP previstas:

- `fiscal.search_evidence`
- `fiscal.get_document`
- `fiscal.resolve_ruleset`
- `fiscal.calculate`
- `fiscal.compare_calculation`
- `fiscal.get_split_payment_rules`
- `fiscal.get_snapshot`

Fine-tuning não é usado para memorizar legislação. Pode ser aplicado posteriormente em tarefas estáveis e mensuráveis, sempre subordinado ao catálogo de evidências e ao RuleSet versionado.

Documentação:

- [IA — RAG, MCP e LLM](docs/IA-RAG-MCP.md)
- [RAG Fiscal](docs/RAG-FISCAL.md)
- [MCP Fiscal](docs/MCP-FISCAL.md)
- [Fine-tuning de LLM](docs/LLM-FINETUNING.md)
- [Operação de IA Fiscal](docs/AI-OPERATIONS.md)
- [Política LLM Fiscal e Fine-Tuning](docs/LLM-FISCAL.md)
- [Avaliação de IA Fiscal](docs/IA-EVALUATION.md)


## Fiscal Intelligence Hub — núcleo SaaS

O repositório agora inclui a primeira estrutura do Fiscal Intelligence Hub, preservando o simulador e o Fiscal Domain existentes:

- `services/fiscal-hub-api` — API Node.js/TypeScript com Fastify, JWT, autenticação por tenant e PostgreSQL.
- `services/fiscal-hub-api/migrations` — schema PostgreSQL versionado para tenants, empresas, fontes, documentos, versões de regras, evidências, impactos, ERPs, eventos e auditoria.
- `services/fiscal-analysis-python` — serviço auxiliar Python para normalização e metadados de integridade; não realiza interpretação jurídica nem cálculo tributário.
- `apps/fiscal-workbench-vue` — workbench Vue 3 para módulos especializados.
- `connectors/delphi` — contrato inicial de integração Delphi/FireDAC com outbox/inbox.

A API PostgreSQL é um núcleo separado do Worker/D1 existente. A migração dos dados e rotas atuais não está autorizada nem faz parte desta entrega. O serviço Python permanece auxiliar; regras e cálculos fiscais continuam sob o domínio determinístico e o fluxo de aprovação já existente.

Consulte [Fiscal Hub — implementação](docs/FISCAL-HUB-IMPLEMENTATION.md) e [API Fiscal Hub](services/fiscal-hub-api/README.md).


### Monitor de fontes normativas

O serviço `services/fiscal-normative-collector` verifica disponibilidade e hash de conteúdo dos portais oficiais cadastrados. Usa allowlist estrita de hosts HTTPS, bloqueia redirects, limita resposta a 3 MiB e registra status/ETag/Last-Modified no PostgreSQL. Alteração de hash sinaliza mudança no portal, não confirma publicação de novo ato normativo.

Consulte `services/fiscal-normative-collector/README.md`. O monitor é executado sob demanda ou por agendador externo configurado pelo operador; não há cron automático nem deploy VPS nesta etapa.

## Project governance and contribution

- [Contributing guide](CONTRIBUTING.md) — setup, validation and fiscal-domain contribution rules.
- [Security policy](SECURITY.md) — private vulnerability reporting and data-handling expectations.
- [Engineering instructions](AGENTS.md) — repository-wide implementation constraints.

**License status:** no root license file was found during this audit. The repository is publicly viewable, but reuse, redistribution and derivative-work permissions have not been granted by an explicit repository license. Do not infer an open-source license from public visibility.
