---
name: imposto-seletivo
description: Pesquisa e analisa o Imposto Seletivo, seus bens e serviços alcançados, critérios de incidência, base, alíquotas e regras temporais com evidência oficial.
---

# Imposto Seletivo (IS)

## Escopo

Analisar incidência, contribuintes, momento do fato gerador, base de cálculo, alíquotas, classificação de produtos/serviços, hipóteses de não incidência, exportação, regimes e interação com IBS/CBS.

## Procedimento

1. Identificar produto/serviço com descrição técnica suficiente e classificação oficial disponível.
2. Fixar data, operação, origem/destino e participante.
3. Recuperar a norma legal e regulamentar vigente, incluindo anexos e tabelas de classificação.
4. Confirmar se o enquadramento depende de NCM, descrição, composição, finalidade ou outro critério legal.
5. Distinguir incidência do IS dos efeitos sobre IBS/CBS e de tributos legados durante a transição.
6. Registrar fonte, dispositivo, vigência e eventuais divergências de classificação.

## Regras de decisão

- Não enquadrar produto apenas por nome comercial.
- Não inferir NCM por semelhança textual.
- Não aplicar alíquota sem fonte e vigência verificadas.
- Se descrição/classificação for insuficiente, solicitar ficha técnica, NCM ou documentação pertinente.
- Cálculo somente via RuleSet e motor determinístico que implementem expressamente IS.

## Dependências

\`evidencia-legislacao-rag\`, \`calculo-fiscal-deterministico\` e, quando houver documento, \`documentos-fiscais\`.

## Limite de implementação

A implementação atual do \`@rts/tax-engine\` declara que não calcula IS. Esta Skill pode pesquisar e estruturar o enquadramento, mas não deve apresentar valor calculado como resultado do motor enquanto a cobertura determinística não existir.


## Atualizações normativas confirmadas (verificadas em 25/12/2026)

Fontes primárias: Portal Nacional da NF-e, CGIBS, DOU e comunicado conjunto
Receita Federal/CGIBS de 23/12/2026. Detalhe e links em
`docs/ATUALIZACOES-REFORMA-2026-12.md`.

- **NT 2026.013-RTC v1.00 + Informe Técnico 2026.004 v1.00** (Portal NF-e,
  18/12/2026): leiaute do Imposto Seletivo na NF-e/NFC-e. Campos novos em
  produção em **02/02/2027**; regras de validação em produção em
  **15/03/2027**; tabelas cClassTribIS/NCMIS em produção em **02/02/2027**.
  Leiaute, tabela, validação e cobrança têm vigências separadas — não fundir.
- **Cobrança só a partir de 01/03/2027**: acordo homologado no STF em
  21/12/2026 (ADIs 8.053/8.071), eficácia imediata, referendo do Plenário
  pendente (destaque levou ao plenário presencial, sem data). Até
  28/02/2027 seguem PIS/Cofins, IPI e IOF-Seguros; destaque de CBS/IBS é
  teste, sem recolhimento; destaque do IS só a partir de 01/03/2027.
- **Ato Conjunto RFB/CGIBS nº 27/2026** (22/12/2026, DOU 23/12/2026):
  obrigatoriedade de emissão no novo modelo a partir de **01/03/2027** para
  Simples Nacional não optante pelo regime regular, locações/cessões/
  arrendamentos, taxas condominiais e bens imateriais fora da lista do ISS
  e sem ICMS.
- Alíquota nenhuma é inferida daqui: CBS 10,4% e IBS 0,1% são os destaques
  de teste a partir de 01/01/2027 segundo o comunicado conjunto de
  23/12/2026; alíquotas do IS dependem da lei/tabela vigente por produto.
- **A validar**: NT 2026.011 v1.01 (eventos) foi relatada por fonte
  secundária em 24/12/2026, sem confirmação no Portal NF-e até 25/12/2026;
  não tratar como regra até sair a fonte primária.
