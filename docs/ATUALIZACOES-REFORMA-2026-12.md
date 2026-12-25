# Atualizações da Reforma Tributária — dezembro de 2026

Verificado em 25/12/2026, somente em fontes primárias oficiais para regra:
Portal Nacional da NF-e, CGIBS, Diário Oficial da União e comunicado conjunto
Receita Federal/CGIBS. Fonte secundária entra só como alerta, marcada
"a validar". Nenhuma alíquota ou prazo foi inferido.

## Linha do tempo confirmada

| Data | Ato | Efeito |
|---|---|---|
| 14/12/2026 | NTs 2026.005 (Simples Nacional), 2026.006 (vinculação a pagamento/split payment) e 2026.008 (valor líquido), produção postergada pelo Ato Técnico Conjunto RFB/SUFIS/CGIBS nº 13/2026 | Leiautes em produção |
| 15/12/2026 | Ato Conjunto RFB/CGIBS nº 12/2026 (publicado no Portal NF-e) | Consolida emissão dos 18 DF-e da reforma |
| 18/12/2026 | NT 2026.013-RTC v1.00 + Informe Técnico 2026.004 v1.00 (Portal NF-e) | Imposto Seletivo na NF-e/NFC-e: campos e tabelas cClassTribIS/NCMIS em produção 02/02/2027; validações em produção 15/03/2027 |
| 21/12/2026 | STF homologa acordo (ADIs 8.053/8.071), eficácia imediata, referendo pendente | Cobrança de CBS, novas alíquotas do IBS e IS só em 01/03/2027; até 28/02/2027 regime vigente em 31/12/2026 |
| 22/12/2026 | Ato Conjunto RFB/CGIBS nº 24/2026 (DOU) | Habilitação para suspensão de CBS/IBS em exportação via comercial exportadora e agro in natura para industrialização/exportação |
| 22/12/2026 (DOU 23/12) | Ato Conjunto RFB/CGIBS nº 27/2026 | Emissão no novo modelo a partir de 01/03/2027: Simples Nacional não optante pelo regime regular, locações/cessões/arrendamentos, taxas condominiais, bens imateriais fora da lista do ISS e sem ICMS |
| 23/12/2026 | Comunicado conjunto Receita Federal/CGIBS (Ministério da Fazenda) | Cronograma de DF-e mantido (01/01, 15/02 e 01/03/2027); destaque CBS 10,4% + IBS 0,1% como teste até 28/02/2027, sem recolhimento; Simples puro sem destaque até 28/02/2027; destaque do IS só em 01/03/2027 |

Atos Conjuntos nº 15, 16, 17 e 18/2026 (recolhimento transitório jan–out/2027,
consignação, drawback e Reporto) seguem como registrados anteriormente;
interação do Ato nº 15 com o adiamento para 01/03/2027 continua **a validar**
— não parametrizar vencimento de jan/fev sem ato novo.

## Regras para o motor (versionadas por vigência)

1. Três vigências separadas, nunca fundidas: leiaute/tabela (02/02/2027),
   cobrança (01/03/2027) e validação/rejeição (15/03/2027).
2. Cenário por data da operação: até 28/02/2027, PIS/Cofins/IPI/IOF-Seguros
   vigentes e destaque CBS/IBS apenas informativo; a partir de 01/03/2027,
   cobrança dos novos tributos.
3. Simples Nacional puro: sem obrigatoriedade de emissão/destaque no novo
   modelo até 28/02/2027 (Ato nº 27/2026).
4. IS: enquadramento pela tabela cClassTribIS/NCMIS versionada; sem alíquota
   hardcoded e sem cálculo enquanto o motor não declarar cobertura de IS.
5. Referendo do STF pendente: a data de 01/03/2027 está em vigor, mas o
   desenho deve permitir reverter por configuração, não por código novo.

## A validar

- NT 2026.011 v1.01 (eventos da reforma, ondas 18/01/2027 e 05/04/2027):
  relatada por fonte secundária em 24/12/2026; sem confirmação no Portal
  NF-e até 25/12/2026. Não tratar como regra até a fonte primária.
- Ato Conjunto nº 22/2026 (laudo PcD/TEA para alíquota zero em automóveis):
  confirmado só em fonte secundária nesta verificação; conferir no DOU/CGIBS
  antes de virar regra do simulador.

## Fontes primárias

- Portal Nacional da NF-e (avisos de 18/12/2026 e 15/12/2026):
  http://www.nfe.fazenda.gov.br/portal/informe.aspx?ehCTG=false#142
- Ato Conjunto RFB/CGIBS nº 27/2026 (CGIBS):
  https://www.cgibs.gov.br/upload/arquivos/202612/23212123-ato-conjunto-rfb-cgibs-27pdf-261223-212048.pdf
- Ato Conjunto RFB/CGIBS nº 27/2026 (DOU):
  https://www.in.gov.br/web/dou/-/ato-conjunto-rfb/cgibs-n-27-de-22-de-dezembro-de-2026-752399106
- Ato Conjunto RFB/CGIBS nº 24/2026 (DOU):
  https://www.in.gov.br/web/dou/-/ato-conjunto-rfb/cgibs-n-24-de-22-de-dezembro-de-2026-752399055
- Comunicado conjunto Receita Federal/CGIBS, 23/12/2026 (Ministério da Fazenda):
  https://www.gov.br/fazenda/pt-br/canais_atendimento/imprensa/notas-conjuntas/comite-gestor-do-IBS-e-receita-federal-emitem-comunicado-conjunto-sobre-adiamento-da-reforma-tributaria

## Implementação no motor (25/12/2026)

`packages/domain/src/reforma-vigencias.ts`: calendário configurável
`REFORMA_CALENDAR_2026_12` (leiaute 02/02/2027, cobrança 01/03/2027
reversível por configuração com referendo pendente, validação
15/03/2027), `resolveReformaPhase(data, regime)` com destaque de teste
CBS 10,4% + IBS 0,1% até 28/02/2027 sem recolhimento, Simples puro sem
destaque até 28/02/2027 e IS sem alíquota hardcoded/sem cálculo, e
`buildTestHighlightRuleSet()` resolvível pelo `resolveRuleSet` existente.
Testes dourados por data em `reforma-vigencias.test.ts`.
