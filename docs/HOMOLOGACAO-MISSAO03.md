# CEP Tubarão · Homologação técnica da Missão 03

**Ambiente** — branch `homologacao-integrada`, Supabase `gestao-equipagens-dev`. Referência inicial `7332b8d`, 14 commits à frente de `main`, 50 arquivos alterados, 13 migrações e 36 RPCs. O banco tinha seis equipagens, um perfil, nenhum material e nenhuma conta HML. A execução de referência `47649492380` estava aprovada. [Execução de referência](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/runs/47649492380)

A condição de candidata técnica depende dos itens listados abaixo. A homologação institucional, a liberação dos dados oficiais e a alteração da hospedagem seguem com o responsável.

## Mapa e classificação

| Módulo ou requisito | Classificação | Evidência e limite |
| --- | --- | --- |
| Entrada, visitante público e usuário autenticado sem atribuição | APROVADA | Playwright diferenciou entrada pública, pedido de acesso e menus autorizados. Visitante autenticado sem atribuição pode solicitar acesso e consultar o próprio histórico. O motor Bailey exige escopo próprio. |
| Administração Geral e por equipagem | APROVADA COM RESSALVAS | Designação, solicitação, aprovação e recusa cobertas por Playwright e SQL. O repasse do Administrador Geral foi exercitado pela rotina privada em transação revertida. A transferência pela interface depende de definição do fluxo institucional. |
| Material-carga, disponibilidade e conferência | APROVADA | O ciclo SQL validou carga, conferência, divergência, ajuste físico, cautela, devolução, manutenção, perda e descarga. A execução usou dados HML revertidos. |
| Cadastro de militares | APROVADA | Cadastro, vínculo, inativação e fotografia cadastral em documento exercitados em navegador simulado e SQL. |
| Cautelas, devoluções e perdas | APROVADA COM RESSALVAS | Emissão, retorno parcial/alterado, perda com DIEx e acesso protegido testados. Documento imprimível marcado como provisório. |
| Manutenção preventiva e corretiva | APROVADA COM RESSALVAS | Filtros mensal/anual, meta por componente, bloqueio, ocorrências e resultado misto cobertos. Periodicidades M/T/S/A existem no formulário e banco. As regras para manutenção extraordinária dependem de confirmação. |
| Bailey v12 e comparativo de saldos | APROVADA COM RESSALVAS | HTML e XLSX privados correspondem por SHA-256 ao legado. Cinco saídas do cenário salvo coincidiram com o motor. O teste conferiu mesmo cenário, carga 20 e apto 15 e ausência de alteração no estado local pelo comparativo. |
| Mapa Bailey oficial, demais motores e histórico automático de capacidade | DEPENDENTE DE VALIDAÇÃO HUMANA | Sem inventário oficial e mapa revisado, a integração permanece demonstrada com dados fictícios. O histórico automático de capacidade real não foi ativado. |
| Histórico operacional e auditoria | APROVADA COM RESSALVAS | Consulta por equipagem e consulta filtrada dos 100 eventos recentes pelo Administrador Geral. A trilha interna grava operações documentalmente relevantes. Retenção, extração integral e regras de inspeção ficam para validação institucional. |
| Missões, fotos, acervo e QR Codes | APROVADA COM RESSALVAS | Registros classificados, QR autenticado, PDF/JPEG/PNG privado de até 2 MiB por registro, com auditoria de metadados. Conteúdos e políticas de classificação/retenção dependem da instituição. Leitura por câmera física não testada. |
| Responsividade e impressão | APROVADA COM RESSALVAS | Computador 1440 px, tablet 834 px e celular 390 px com Chromium. A tabela de saldos tem rolagem própria. PDF de cautela provisória gerado no Chromium com dados sintéticos. |
| Simulação de importação | APROVADA | Validação sem gravação, totais por equipagem, inconsistências, detecção de duplicidade normalizada e identificador SHA-256 do lote. |
| Importação definitiva e validação de documentos | DEPENDENTE DE VALIDAÇÃO HUMANA | Exige as fontes atuais e reconciliação dos movimentos históricos. O fluxo de aplicação em lote e aprovação de produção não foi habilitado. |
| Servidor protegido e anexos | APROVADA COM RESSALVAS | Arquivos Bailey exigem JWT com sessão ativa e permissão vigente, respostas privadas não entram em cache. O teste real confirmou a recusa do mesmo token após logout. |
| Conteúdo institucional no Pages legado e commits públicos | REPROVADA | O Pages continua publicando `main` e as cópias antigas continuam no histórico público. A branch candidata usa servidor Node e arquivos privados externos ao checkout. |
| Homologação com equipamentos e dados legítimos | NÃO TESTADA | O cadastro real ainda não foi carregado. |

## Matriz de permissões verificadas

| Ação | Visitante público | Autenticado sem atribuição | Operador | Administrador da equipagem | Administrador Geral |
| --- | --- | --- | --- | --- | --- |
| Conteúdo público | Sim | Sim | Sim | Sim | Sim |
| Solicitar acesso e acompanhar | Requer conta | Próprio pedido | Próprio pedido | Decide apenas no seu escopo | Consulta global e designa responsáveis |
| Saldos, conferência, acervo e manutenção | Sem acesso | Sem acesso operacional | Equipagens atribuídas | Equipagem atribuída | Conforme as regras implementadas por RPC |
| Emitir cautela / devolver | Sem acesso | Sem acesso | Devolve quando vinculado a militar ativo | Emite e devolve quando vinculado | Emissão condicionada ao vínculo e retorno conforme política existente |
| Ajustar carga ou conceder papel | Sem acesso | Sem acesso | Negado pela API | Ajusta carga apenas no escopo. Concessão de operador conforme fluxo | Designa administrador e opera em RPCs com regra global explícita |
| Registrar perda | Sem acesso | Sem acesso | Negado | Equipagem administrada e DIEx obrigatório | Exige também a designação de administrador da equipagem |
| DIEx e auditoria | Sem acesso | Sem acesso | Sem acesso administrativo | Equipagem administrada | Acesso administrativo e auditoria geral |
| Cadastro militar e transferência geral | Sem acesso | Sem acesso | Sem acesso | Sem acesso global | Cadastro e vínculo. Repasse disponível na rotina privada verificada por SQL |

## Cenários e evidências

| Cenário | Esperado | Obtido |
| --- | --- | --- |
| Ciclo do material HML | Ajuste após divergência, movimentações separadas da carga oficial e regularização posterior | Carga inicial 20 e 18 aptos. Contagem 17, divergência −3 perante carga. Ajuste para 17 aptos. Cautela de 8. Retorno apto de 2 e alterado de 4. Resultado de 2 recuperados e 2 inservíveis. Perda de 2 e cautela finalizada. Descarga documental passou a carga para 18, mantendo o físico 15 e o apto 13. |
| Saldo e idempotência | Recusar saída indevida e impedir duplicação em reenvio | SQL comprovou recusas de saldo insuficiente, devolução acima da pendência e recuperação acima da ocorrência. Retorno repetido ficou em um lançamento. Playwright simulou interrupção de resposta e comprovou reuso da chave. |
| Concorrência e permissões | Solicitações repetidas geram um pedido; operador segue limitado | Cinco POSTs simultâneos por Auth e Data API reais retornaram o mesmo ID. A API negou materiais de outra equipagem, cadastro militar e mudança de permissões. Em outro ensaio real, duas saídas simultâneas de seis unidades disputaram saldo apto de 10. Uma foi gravada e outra recusada pelo banco. Duas entradas de uma unidade com a mesma chave foram contabilizadas uma vez. O saldo físico e o apto ficaram em 5 e a carga oficial permaneceu em 10. A concorrência de cautelas e devoluções simultâneas fica pendente de teste específico. |
| Acesso ao Bailey após logout | Token de sessão encerrada deve falhar mesmo no URL direto | Antes do logout o arquivo respondeu 200 e `no-store`. O mesmo JWT recebeu 403 após o logout. A porta pública de teste rejeita acesso anônimo e arquivos fora da lista permitida. |
| Arquivos Bailey e regressão | Mesmo original e mesmos resultados para o cenário salvo | Hashes dos dois originais coincidiram. Os campos E3, E9, E10, H21 e H24 coincidiram com os valores salvos no XLSX. O teste comparativo do motor usou quantidades diferentes e cenário idêntico. |
| Progresso de manutenção | Excesso de um componente não abate saldo do outro | Componente com meta 2 e execução 5 permaneceu cumprido em 2. O segundo componente manteve saldo 2. Bloqueio de agenda e ocorrência manual passaram. |
| Documentos e anexos | Preservar identidade e negar escopo indevido | Cadastro alterado e inativado preservou a identificação do documento. Anexo acervo aceitou reenvio idêntico e auditoria sem gravar o binário na trilha. Operador consultou anexo na própria equipagem, mas não pôde anexar. O DIEx recusou operador e administrador fora da equipagem. |
| Transferência geral | Proibir autotransferência e substituir autoridade | A rotina privada negou autotransferência. Em transação de ensaio, a autoridade original foi substituída, verificada e restaurada; o bloco terminou com rollback. |
| Importação simulada | Detectar duplicidade, divergência física e lotes repetidos | Dois testes unitários confirmaram inconsistências e hash determinístico com entrada reordenada. Nenhum cadastro real foi gravado. |

### Imagens e impressão

Capturas com respostas simuladas e registros exclusivamente fictícios. [Painel em computador](evidencias-missao03/computador-painel.png) · [Administração em computador](evidencias-missao03/computador-administracao.png) · [Materiais em tablet](evidencias-missao03/tablet-materiais.png) · [Manutenção em tablet](evidencias-missao03/tablet-manutencao.png) · [Cautelas em celular](evidencias-missao03/celular-cautelas.png) · [Acervo em celular](evidencias-missao03/celular-acervo.png) · [Cautela provisória em PDF](evidencias-missao03/cautela-provisoria-hml.pdf)

### Falhas e correções

- Um JWT ainda válido após o logout podia seguir abrindo o pacote privado. O servidor agora verifica a sessão no Supabase junto com a autorização Bailey.
- O acervo registrava referências sem guardar o arquivo. Agora associa um PDF, JPEG ou PNG por registro, valida tamanho e assinatura, e grava somente os metadados na auditoria.
- A abertura e a troca de filtro da auditoria podiam carregar a mesma linha duas vezes. A tela passou a aplicar apenas a resposta da consulta mais recente.
- O Administrador Geral consultava auditoria por equipagem sem consulta geral consolidada. A nova consulta filtra eventos e preserva os dados originais da trilha.
- No legado, mídia técnica, calendário Bailey, missões e anotações conviviam com os módulos integrados. O painel privado agora sinaliza as dependências de navegador. Registros feitos no protótipo Bailey continuam no armazenamento local; as funções integradas persistem pelo Supabase.
- Os códigos de inventário com variação de caixa e espaço escapavam da comparação exata. A simulação compara códigos NFC, em maiúsculas e sem espaços nas pontas, por equipagem, e aceita um catálogo existente para comparação.
- Na gaveta de saldos, as colunas a partir de manutenção ficavam fora do recorte nos tablets. A rolagem ficou identificável e acessível pelo teclado.
- A navegação principal e as telas operacionais exercitadas abriram nos três tamanhos. O servidor deixa fora da publicação as páginas e arquivos históricos de ensaio. O acervo legado interno e seus links não passaram por revisão item a item.

## Simulação, homologação e implantação

1. Receber o inventário atualizado e seus documentos por canal privado. Identificar a revisão e titular do documento. Converter para o esquema JSON de `HOMOLOGACAO.md`, mantendo cada equipagem, modelo e referência de origem.
2. Exportar do ambiente alvo a relação de pares `equipagem` e `codigo` por conta autorizada. Rodar `node scripts/validar-inventario.mjs INVENTARIO_PRIVADO.json CATALOGO_PRIVADO.json`. Guardar a prévia, o hash e a revisão do catálogo junto à aprovação. A comparação com o catálogo é opcional apenas em ensaios sem escrita.
3. Corrigir todo erro e validar os quantitativos por condição. Para cautelados, avaliação, manutenção, inservíveis e perdas, reconciliar o documento e o movimento original. Uma nova conferência prevalece mediante aprovação do responsável. O comando de simulação sempre mantém o banco intacto.
4. Aprovar explicitamente os documentos e o lote antes de qualquer carga real. Revalidar o catálogo para evitar colisões e iniciar pela equipagem piloto. O fluxo de produção deverá garantir uma transação por lote, unicidade do hash de importação, histórico/auditoria por material e prova de reenvio sem duplicação antes de habilitar gravação em lote.
5. Preparar cenários privados Bailey com `python3 scripts/preparar-regressao-bailey.py /acervo/bailey.xlsx > /caminho/privado/caso.json`. Rodar Playwright com `CEP_PRIVATE_DIR` e `CEP_BAILEY_REGRESSAO` apontando para a coleção e o caso. Repetir com planilhas salvas de cenários oficiais por modelo; comparar planilha e motor antes de habilitar capacidade real.
6. Na implantação piloto, instalar dependências com `npm ci`, usar Node LTS e iniciar `server.mjs` atrás de HTTPS. Provisionar arquivos Bailey fora da árvore pública, revisar CORS, limites de tráfego, backup e restauração do Supabase. Conferir conta, revogação e URL direta antes de liberar acesso.

### Hospedagem e remoção da exposição legada

| Opção | Custo e limites | Procedimento |
| --- | --- | --- |
| Infraestrutura institucional existente | Custo incremental pode ser zero se máquina, HTTPS e armazenamento privado já estiverem disponíveis. Requer responsável por atualizações e backups. | Hospedar Node atrás de proxy institucional e apontar `CEP_PRIVATE_DIR` para volume de leitura restrita. |
| Cloud Run | Cobrança por uso com franquias conforme região/modalidade. Armazenamento dos arquivos, tráfego e outros serviços podem cobrar à parte. | Usar contêiner com escala a zero, volume ou armazenamento autenticado e políticas de IAM. Validar custos previstos e orçamento antes da contratação. |
| Render Free para validação técnica | Instância web gratuita com 750 horas mensais por workspace, suspensão após 15 minutos de inatividade e sistema de arquivos efêmero. Adequada para ensaio sem arquivos institucionais persistidos localmente. | Usar o serviço apenas com arquivos fictícios ou uma origem privada autenticada. Para manter arquivos em disco, avaliar plano e volume pagos antes de decidir. |

[Cloud Run · preços](https://cloud.google.com/run/pricing) · [Render · limites do plano gratuito](https://render.com/docs/free)

Os 22 avisos de RLS sem políticas da verificação intermediária correspondem a tabelas protegidas sem regra de acesso direto, usadas pelo backend. A proteção contra senhas comprometidas continua desativada no plano Free. A mudança para Pro exige autorização. O tratamento da exposição antiga requer inventariar URLs e commits afetados, levar os arquivos legítimos para um acervo privado, autorizar a retirada do Pages e decidir sobre a visibilidade ou reescrita coordenada do histórico. Forks, clones e caches podem persistir após essas medidas.

### Registro de entrega

Migrações da missão: `20261206123718` sessão ativa Bailey, `20261206123929` anexos privados do acervo e `20261206124505` auditoria geral. Os testes SQL HML foram revertidos. O lote de concorrência foi removido por ID com ensaio prévio em rollback, via `supabase/tests/limpar_hml_missao03.sql`. A auditoria ficou preservada. O GitHub registra a revisão, os diffs e os resultados do fluxo de testes da branch. [Commits da branch](https://github.com/goulartvg123-rgb/ceptubaraoo/commits/homologacao-integrada/) · [GitHub Actions](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/workflows/browser-tests.yml?query=branch%3Ahomologacao-integrada)

Validação local final: **22 cenários Playwright**, **2 testes unitários** e os testes SQL no Supabase real. O banco terminou com 40 RPCs, zero executáveis por `anon`, zero `SECURITY DEFINER` públicas, seis equipagens, um perfil e um Administrador Geral, sem material ou conta de ensaio residual. A Data API respondeu HTTP 406 à tentativa anônima de selecionar o esquema `gestao`. O cenário do XLSX e a conta viva foram usados em verificações locais separadas, sem enviar conteúdo institucional como artefato de CI.

O commit funcional [`7276368`](https://github.com/goulartvg123-rgb/ceptubaraoo/commit/7276368) passou no [GitHub Actions 47651677168](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/runs/47651677168). O ensaio adicional de movimentos simultâneos gerou um lote isolado, identificado por material, equipagem, conta e movimentos em `supabase/tests/limpar_hml_movimentos_missao03.sql`.

A limpeza do lote adicional foi confirmada no banco. Permaneceram seis equipagens, um perfil, um Administrador Geral, zero materiais, zero contas HML, zero solicitações e zero permissões por equipagem. Os dois gatilhos de bloqueio de edição do livro de carga e dos movimentos permaneceram ativos.
