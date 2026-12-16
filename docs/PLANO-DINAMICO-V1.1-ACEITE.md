# Plano Dinâmico V1.1 — aceite inicial

Os documentos 00–07 foram conferidos. Os testes abaixo exercitam funções puras com dados fictícios. A integração considera os lançamentos vigentes após correções e exclusões e deverá selecionar quais registros contam para cada meta.

| Cenários | Evidência nesta etapa |
|---|---|
| T01, T02, T19–T22, T25–T31, T33–T35, T37 | Asserções unitárias da apuração, redistribuição, data de execução, descarga, limites de quantidade e isolamento lógico. T29 recebe explicitamente os três meses abertos. T30 testa o cálculo e aguarda integração com a descarga oficial. T31 considera execução em 2026 registrada em 2027. T34 e T35 recebem os saldos por parâmetro e aguardam validação no servidor. |
| T32 | Testes unitários distinguem meta nula, zero, em execução e concluída. A consolidação de indicadores ainda será integrada. |
| T12–T14, T16, T18 e T19 | Há ensaio SQL da base da etapa anterior, com cobertura parcial e sem homologação V1.1 no esquema completo. |
| T03–T11, T15, T17, T23, T24, T36, T38–T44 | Aguardam as integrações operacionais, de segurança e documentais. |

O fechamento é calculado localmente a partir da quantidade de meses encerrados. A atualização de um exercício fechado exige informar as cotas já arquivadas e recalcula apenas os indicadores, preservando as cotas. Ainda falta ligar o cálculo ao calendário e aos eventos transacionais, implementar reabertura de saldo no mês corrente por alteração de meta e reprocessar cronologicamente os eventos físicos com sinalização de conflitos.

A camada documental depende da conferência dos anexos oficiais e das planilhas reais. A ativação deverá preservar originais, versões e vínculos históricos e exigir validação humana. Demandas físicas pendentes permanecem ativas, e critérios técnicos de recuperação e indicadores por periodicidade dependem dos anexos. A etapa ainda requer o esquema completo isolado, testes concorrentes e homologação antes de publicação.
