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
