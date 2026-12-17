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

## Integração do calendário

A migração `20261216234517_consulta_calendario_plano_dinamico.sql` cria a tabela privada de metas anuais e a consulta de lançamentos vigentes por equipagem, exercício e periodicidade. A cobertura mensal usa lançamentos de inspeção e as demais periodicidades usam intervenções. A consulta preserva a distinção entre meta nula e zero. A ausência de cotas arquivadas em exercícios encerrados é exibida explicitamente.

A página existente de manutenção mostra a execução do plano na grade e apresenta um quadro mensal ou anual de cotas e execuções. A agenda anterior continua disponível. Não há cadastro de meta anual nessa interface nesta etapa. As metas anuais não são copiadas das metas mensais legadas. A inicialização a partir da carga oficial, a atualização por alteração de carga e o arquivamento automático ainda precisam de integração transacional.

As duas migrações da base e a migração do calendário passaram em PostgreSQL local, junto com os cenários SQL de rotina e calendário. A base isolada foi reconstruída com as definições de equipagens, materiais, perfis e permissões obtidas em leitura do catálogo remoto e com as funções existentes de autorização. As estruturas periféricas foram simuladas. O projeto remoto não possui branch de desenvolvimento disponível e esta validação não equivale à restauração de todo o esquema. A consulta no navegador foi verificada com respostas simuladas. Não houve alterações no Supabase remoto.

## Inicialização de cobertura pela carga oficial

A migração `20261216235053_inicializar_cobertura_por_carga_oficial.sql` permite ao administrador da equipagem gerar as metas de inspeção mensal do exercício corrente pela tela de calendário. Cada meta criada aponta para o movimento documental de origem e registra sua criação na auditoria. A inicialização usa a última carga oficial anterior à virada do ano. Para um componente cadastrado no próprio exercício, usa a carga inicial e distribui a meta a partir do mês desse cadastro. A data usada é a de registro documental no banco, pois os eventos atuais de carga não têm um campo separado de vigência. A ação é idempotente e preserva metas existentes, inclusive zero. Sem registro de carga, a meta permanece sem configuração. As demais periodicidades dependem de demanda e não são inicializadas pela carga.

A migração e o cenário `plano_dinamico_cobertura.sql` passaram em PostgreSQL local com esquema de dependências. Passaram 17 testes unitários e dois cenários Playwright focados com RPC simulada. O teste de navegador confirmou a confirmação administrativa e a atualização do calendário. O cenário SQL conferiu autorização, data inicial, trilha, carga zero, escopo e reenvio.

Esta etapa entrega a inicialização pelo painel. A atualização de metas existentes por incorporação ou descarga, a abertura automática dos exercícios, o arquivamento e o reprocessamento físico são etapas separadas. Ainda falta a restauração de um esquema isolado completo para homologar o conjunto. O Supabase e o site remotos não receberam alterações.

## Alterações oficiais de carga

A migração `20261216235437_recalcular_metas_por_carga_oficial.sql` integra incorporações e descargas registradas depois da inicialização da meta. A incorporação aumenta a meta mensal sem criar demanda específica automaticamente. Na descarga, a ficha do material envia a declaração de parcelas da obrigação para as periodicidades aplicáveis. Na mensal, todo o lote descarregado pertence ao universo de cobertura. Nas demais, a quantidade vinculada é informada separadamente. A redução corresponde à parcela vinculada que ainda não foi atendida. A validação da carga, a declaração, a mudança de meta e a trilha são transacionais.

O calendário usa as revisões de meta para redistribuir o saldo a partir do mês do movimento, incluindo esse mês quando aberto. As execuções não são alteradas. Para o corte dentro do mês, a apuração usa datas civis e inclui as execuções do dia da alteração. A origem da data é o registro documental da carga.

Passaram 19 testes unitários, quatro cenários de navegador com respostas simuladas e o teste SQL do gatilho em esquema isolado de dependências. O cenário SQL cobre incorporação, rejeição de descarga sem parcelas e redução por periodicidade. O fluxo completo da RPC com a carga oficial ainda deve ser verificado no esquema completo. A retificação documental, o arquivamento anual automático e o reprocessamento físico histórico seguem fora desta entrega. Nenhuma migração foi aplicada remotamente.

## Virada anual

A migração `20261217000531_arquivar_exercicio_plano_dinamico.sql` preserva cotas, execução, déficit e excedente no fechamento. O corte é a meia-noite da virada no fuso America/Sao_Paulo. A rotina reconstitui a revisão e a decisão vigentes nessa data, mesmo quando roda depois. O calendário apresenta o fechamento arquivado ao lado dos indicadores recalculados por lançamentos retroativos.

A abertura automática considera equipagens que já tinham cobertura iniciada. Usa a carga oficial anterior à virada para criar a cobertura mensal do exercício corrente. Déficits, excedentes e execuções anteriores ficam no histórico. A rotina mantém cautelas, estoque, condição técnica e demandas físicas onde já são armazenados. As metas específicas dependem da futura integração de demandas e não são copiadas. Se a rotina ficar desativada durante um exercício inteiro, a próxima execução abre o exercício corrente e arquiva metas antigas existentes, sem fabricar metas para exercícios intermediários.

A rotina é privada e idempotente. A migração registra a tarefa diária `cep-plano-dinamico-virada-anual` às 03h15 UTC se o `pg_cron` estiver instalado. Se a extensão for ativada depois, registrar a mesma tarefa com `cron.schedule('cep-plano-dinamico-virada-anual','15 3 * * *','select gestao.virar_exercicio_plano_dinamico();')` sob a função de administração do banco. A migração não habilita a extensão.

O cenário SQL de virada passou em PGlite, com 280 registros no fechamento de meta 300, déficit 20, histórico atualizado para 290 por lançamento retroativo e novo ciclo com meta 300 sem execução herdada. O caso também verificou reenvio, ausência de meta específica copiada e preservação da carga oficial. Passaram 19 testes unitários e dois cenários Playwright direcionados. A tarefa real do pg_cron ainda deve ser verificada no ambiente isolado com o esquema completo. Nenhuma migração foi aplicada remotamente.

## Base documental e consulta no lançamento

A migração `20261217000946_versionar_procedimentos_plano_dinamico.sql` vincula cada revisão a um PDF oficial já catalogado no acervo privado. Reutiliza a autorização e os arquivos existentes. Cada documento é identificado por equipagem e código, e um lote é a configuração completa daquela revisão. Seus procedimentos são vinculados ao componente e à periodicidade, com referência documental e critérios opcionais. A prévia da API retorna erros por linha para componente inválido ou fora do escopo, periodicidade, referência textual faltante, conteúdo e duplicidade. A referência de página ou item ainda exige conferência do administrador com o original.

Registrar uma revisão não muda a consulta do operador. Só uma ativação administrativa explícita torna a revisão vigente. A ativação repetida não cria segunda decisão; revisão anterior, PDF, procedimentos e auditoria permanecem no banco. No formulário de manutenção, a consulta recolhível exibe a revisão vigente, o texto, os critérios e o link protegido para o original. A consulta continua limitada à equipagem autorizada.

O cenário SQL passou em PostgreSQL local com dependências reproduzidas. Conferiu prévia, rejeição de lotes inconsistentes, isolamento, revisão pendente, ativação, preservação do PDF e negação de ativação pelo operador. Passaram 19 testes unitários e dois cenários direcionados de navegador com respostas simuladas. Nenhum procedimento técnico real foi criado. Faltam a interface administrativa de cadastro, prévia e ativação, o vínculo imutável entre lançamento e versão utilizada, a validação dos anexos reais e os testes no esquema completo com PostgREST. Nenhuma migração foi aplicada remotamente.

## Revisão administrativa e vínculo histórico

Em Administração, **Documentos e procedimentos de manutenção** usa o PDF protegido já cadastrado no acervo. O administrador da equipagem envia a lista em JSON, confere os erros e a prévia, salva a versão em revisão, relê as linhas e confirma a ativação. O painel exibe as versões em revisão, vigentes e substituídas. A revisão de conteúdo pressupõe conferência humana com a fonte oficial.

Em Manutenção, **Rotina do Plano Dinâmico** consulta os procedimentos aplicáveis à data de execução. Havendo opções, o servidor exige a seleção de uma delas. Uma data sem versão aplicável admite um registro sem vínculo enquanto faltarem os anexos oficiais. A consulta usa o fim do dia da execução no fuso America/Sao_Paulo como limite de ativação. O vínculo aponta para a linha imutável do procedimento, que identifica a versão documental. Uma atualização do documento não muda o vínculo já registrado. O reenvio com o mesmo identificador e vínculo é idempotente, e uma tentativa de trocar o vínculo de um lançamento existente é rejeitada.

Passaram os testes SQL em PGlite para a persistência do vínculo, reenvio após ativação, omissão indevida e tentativa de usar revisão substituída. Três testes Playwright com RPC simulada cobriram a consulta, a revisão administrativa e o lançamento com versão selecionada. Ainda faltam a execução no esquema completo, a importação dos anexos reais e o vínculo em fluxos de intervenção e correção ainda não expostos na interface.

## Revisão da distribuição e da visualização das metas

| Regra | Situação verificada |
|---|---|
| Cobertura pela carga oficial | Em 2026 a Bailey tem 59 metas mensais, todas com início registrado em dezembro. O material foi cadastrado no sistema nesse mês. A distribuição usa os meses elegíveis do exercício, de modo que dezembro concentrou a cota. |
| Divisão inteira e recálculo | O motor usa divisão inteira, aplica as regras de excedente e déficit ao fechar cada mês e conserva cotas já encerradas. Incorporações e descargas documentadas ajustam metas vigentes. |
| Planejamento antecipado | O calendário mensal do exercício seguinte mostra uma projeção de janeiro a dezembro pela carga oficial atual, quando o exercício ainda não tem metas ou execuções. A consulta não grava metas e o total oficial é apurado na abertura. |
| Visualização | Gráfico horizontal com cota, execução e saldo por mês, e detalhamento por componente ao selecionar o mês. As abas Metas e Execuções incluem informações do Plano Dinâmico, além dos registros da agenda preventiva. |
| Virada anual | A migração de arquivamento administrativo retira o agendamento. Após a virada do ano, o administrador da própria equipagem seleciona o exercício encerrado e confirma o arquivamento. O sistema registra o responsável, conserva o histórico e gera as cotas iniciais do exercício seguinte a partir da carga oficial na virada. Execução, crédito e déficit anteriores permanecem no histórico. |
| Procedimentos e lançamentos | O Anexo A da Bailey está vigente com 61 vínculos. O banco guarda a versão usada e o histórico de correções. Até a data da revisão, a Bailey tinha zero lançamentos do Plano Dinâmico no ambiente experimental. |
| Integrações pendentes | Demanda física e metas específicas por periodicidade, retorno de missão, validação transacional de limites físicos históricos, decisão administrativa de inservibilidade, reprocessamento de saldo e relatórios gerenciais completos ainda exigem integração. |

## Intervenções com resultado e revisão na interface

O formulário **Rotina do Plano Dinâmico** registra resultados de intervenção na mesma transação que salva a rotina e seu vínculo documental. As quantidades recuperadas, mantidas em manutenção e indicadas para avaliação são independentes e sua soma não pode exceder a quantidade submetida. A indicação de possível inservibilidade e a recuperação de indisponível exigem foto e justificativa. O registro de resultado ainda não movimenta estoque, altera demanda ou abre uma decisão administrativa de inservibilidade. Essa integração física segue pendente.

A opção **Corrigir uma rotina registrada** lista revisões vigentes corrigíveis no exercício selecionado, com limite de 100 resultados. A correção exige justificativa e gera um novo registro com os resultados revisados. O procedimento originalmente usado pode ser mantido se a data, o componente e a periodicidade forem preservados. O lançamento anterior, seus resultados e o vínculo documental ficam disponíveis para auditoria. Uma restrição diferida impede que uma correção seja confirmada sem revisar os resultados da versão anterior.

A migração e o cenário de autorização, validação quantitativa e revisão passaram em PostgreSQL local com dependências reproduzidas. Três cenários Playwright passaram com RPC simulada. Em leitura, o Supabase remoto não apresentou branch isolada e o acervo não tinha PDFs oficiais cadastrados nas duas equipagens. Os anexos oficiais de manutenção também não estavam disponíveis nos arquivos da sessão. A validação no esquema completo e o cadastro dos PDFs reais continuam pendentes.
