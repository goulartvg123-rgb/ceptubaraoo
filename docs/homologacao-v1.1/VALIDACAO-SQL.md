# Segunda rodada de homologação do Plano Dinâmico

As migrações `20261220120000` e `20261220120100` foram aplicadas primeiro em PostgreSQL local em memória (PGlite), com dados fictícios. O recorte do esquema usado nesse primeiro ensaio inclui a cadeia de migrações do plano e as estruturas de apoio necessárias. O Supabase compartilhado foi usado somente para leitura.

| Caso | Resultado do ensaio SQL |
|---|---|
| T41 / E03 | Uma terceira equipagem aceitou uma rotina pelo mesmo RPC. O reenvio da rotina retornou o ID original, e a consulta retornou um lançamento. A conta sem escopo recebeu rejeição de leitura e de gravação. |
| T23 / E09 | O calendário retornou a meta de 30, a revisão vigente de 30 itens submetidos e 20 recuperados. O lançamento anterior não foi contado duas vezes. Uma leitura por outro operador da mesma equipagem foi aceita; ano, periodicidade e equipagem foram isolados. No navegador, esses valores geram cumprimento de 100% e recuperação de 66,67%. |
| T38–T40 e T44 | O ensaio documental rejeitou componente fora do escopo e referência ausente, manteve revisão em preparo fora da consulta vigente e preservou o vínculo histórico após ativar uma nova revisão. O operador consultou o procedimento e recebeu rejeição ao tentar ativar uma versão. |

A matriz de 17/12 e a rodada candidata anterior permanecem no CSV. A evidência desta rodada complementa aqueles resultados.

O ensaio foi repetido em uma reconstrução local do catálogo de `gestao` obtida por leitura do Supabase. Foram executadas as definições de 48 tabelas, 255 constraints, 9 índices adicionais, 6 views, 54 triggers, as rotinas expostas e as permissões executáveis relevantes. A autenticação foi representada por funções e sessões de teste, sem executar o serviço Auth ou o PostgREST. O T41 falhou no catálogo original com a restrição Bailey/Portada e passou depois da migração.

- As duas migrações e nove suítes SQL foram executadas com sucesso. Na suíte de incorporação e descarga, a revisão registrada no Git falhou porque faltava a carga inicial de 300 na preparação do teste. A variante local já existente, que inclui essa carga e ordena os eventos, passou. A variante local foi preservada separadamente.
- Também passaram 21 testes unitários e quatro testes selecionados no Chromium.
- Permanecem em aberto a integração física entre manutenção e cautela, os ensaios concorrentes com sessões independentes, os limites históricos incompletos, a validação documental da Portada e o aceite da ficha física. A candidata permanece sem publicação.

## Integração física e concorrência

As migrações `20261220131000` e `20261220131100` foram ensaiadas em PostgreSQL 17.12 nativo, em uma reconstrução isolada do catálogo com dados fictícios. O teste de concorrência usa dois processos `psql` com contas distintas e confirma a espera por bloqueio em `pg_stat_activity`.

| Cenário | Evidência desta rodada |
|---|---|
| T07 | 100 peças físicas e 100 em carga. Separação de 30 deixa 70 livres. Cautela de 80 é recusada. Operador libera 10 da demanda trimestral e a emissão de 80 passa. Permanecem 20 separadas, com zero lançamento de manutenção fictício. Reenvio não duplica a separação. |
| T24 | Uma sessão separa 80 de 100 peças e mantém a transação aberta. Uma sessão administrativa tenta cautelar 80 e espera pelo lock. Após o commit da primeira, a segunda falha com insuficiência de saldo. Permanecem 20 livres e 80 separados, sem cautela parcial. |
| T34 | Carga histórica de 300, depois ampliada para 340. Um lançamento retroativo de 301 é recusado. Lançamentos legítimos distintos de 300 na mesma chave são aceitos; o limite se aplica por lançamento. |
| Interface | Operador consegue liberar parte da demanda pela tela de cautelas e ver o novo saldo. O teste Chromium usa respostas simuladas. |

O limite histórico usa a carga oficial registrada até o fim da data de execução, no horário de Brasília. Se não houver carga comprovada na data, a nova gravação é rejeitada. Registros existentes são preservados para consulta.

Ainda estão em aberto o vínculo da descautela com inspeção e reativação (T04/T05), a baixa da demanda por recuperação e a decisão de inservibilidade (T08/T09/T15), o teto da demanda trimestral total (T35) e o reprocessamento e detecção de conflitos físicos retroativos (T43). A demanda apta separada nesta etapa é só uma parcela da demanda total. A candidata segue sem migração no Supabase compartilhado ou publicação.

## Descautela, inspeção e cobertura mensal

A migração `20261220140000` faz novas devoluções passarem por inspeção antes da destinação. O lote recebido fica em saldo separado, fora do estoque livre para cautelas. A inspeção destina toda a quantidade de uma vez, entre estoque livre, demanda apta por periodicidade ou avaliação impeditiva. Nesta última opção, foto e justificativa são exigidas e uma ocorrência corretiva é aberta sem movimentar duas vezes o saldo. O recebimento e a inspeção usam autor autenticado e identificadores idempotentes. Devoluções antigas são preservadas.

| Caso | Evidência |
|---|---|
| T04 | Carga 300, execução prévia 300, retorno 80 e 80 de demanda adicional. Meta 380, execução 300 e saldo 80. |
| T05 | Carga 300, execução prévia 150, retorno 80 e 30 de demanda adicional. Meta 330, execução 150 e saldo 180. |

O ensaio nativo confirmou os estoques antes e depois da inspeção, o bloqueio de visitante, a exigência de foto para um impedimento, a recusa de adicional superior ao lote e a proteção contra duplicidade. Os ajustes de cobertura integram a consulta do calendário e a rotina de arquivamento. Os testes unitários também confirmaram a distribuição em outubro aberto. O Chromium exercitou o novo fluxo com respostas simuladas.

Esta rodada não fecha a baixa da demanda existente por resultado de intervenção ou decisão de inservibilidade, o controle da demanda trimestral total e a reconciliação de eventos físicos retroativos. As migrações foram ensaiadas em PostgreSQL 17 isolado e aguardam publicação autorizada.
