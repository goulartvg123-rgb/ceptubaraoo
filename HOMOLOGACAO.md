# Homologação integrada — CEP Tubarão

## Decisão de ambiente (05/12/2026)
O usuário autorizou reutilizar o Supabase atual durante o desenvolvimento, pois o sistema ainda não está em operação, e remover somente os registros de teste antes da entrada em produção. **Não criar outro projeto Supabase por enquanto.**

- Código: trabalhar na branch `homologacao-integrada`; manter `main` como versão principal até homologação.
- Banco compartilhado de desenvolvimento: `gestao-equipagens-dev` (`motfcjpncjqrkdwvxihw`). Não assumir que todo registro existente é descartável.
- Inventário e documentos de conferência validados, contas reais e dados de referência devem ser preservados.
- Dados fictícios de homologação devem ser identificáveis de modo inequívoco, com inventário de IDs e roteiro de limpeza revisado antes de qualquer exclusão.
- Não usar senha pessoal ou armazenar segredos no repositório.

## Linha de base consultada em 05/12/2026
- Perfis: 1; equipagens: 6; solicitações de acesso: 0; permissões por equipagem: 0.
- Esses números são apenas a linha de base das quatro tabelas consultadas, não um inventário completo do banco.

## Critérios de aceite
1. Visitante acessa apenas conteúdo público.
2. Login conduz à página principal; Administração aparece no menu somente quando autorizada pelo servidor.
3. Administrador Geral consulta usuários e equipagens e designa administradores.
4. Administrador de equipagem aprova ou recusa solicitações apenas da própria equipagem.
5. Operador realiza apenas ações autorizadas.
6. Operações administrativas têm auditoria.
7. Calculadora Bailey mantém o funcionamento.
8. Sessão expirada e acessos indevidos falham com segurança.
9. Antes da produção, limpeza seletiva dos IDs de teste com conferência de integridade.

## Ciclo
Implementar em branch → testar SQL e permissões → testar navegação autenticada com contas fictícias → diagnosticar → corrigir → repetir → homologar → limpar dados de teste → publicar.

## Próximas ações
- Inventariar fluxos e tabelas antes de criar dados de teste.
- Configurar perfis fictícios e cenários identificáveis, sem comprometer dados reais.
- Integrar menu, fluxo de login e aprovação de operadores.
- Executar testes automatizados disponíveis e documentar limitações dos testes em navegador.

## Diretriz de execução integrada (05/12/2026)
- Prioridade: entregar funcionalidades de ponta a ponta; automação é instrumento de qualidade, não produto independente.
- Próximo bloco único: entrada -> página principal -> menu por permissão -> administração -> solicitação/aprovação de operadores.
- Trabalhar em ciclos de código + teste + diagnóstico + correção sem solicitar validação humana a cada ajuste técnico.
- Testes automáticos básicos não comprovam login real ou autorização; criar cenários autenticados sem credenciais pessoais e não afirmar homologação antes de executar.
- Preservar calculadora Bailey, registros legítimos e conta real de administrador.
- Reportar em cada entrega: arquivos/commits alterados, cenários executados e resultados, erros restantes, próxima entrega.
- Quando um bloqueio impedir testes, continuar partes independentes do desenvolvimento e registrar a causa específica.

## Entrega integrada de 05/12/2026

| Fluxo | Estado |
| --- | --- |
| Entrada pública, visitante, login e saída | Integrados com Supabase Auth. O login abre o painel principal. |
| Administração Geral e por equipagem | Menu autorizado pelo servidor. O Administrador Geral consulta usuários e designa administradores. O administrador da equipagem lista e decide os pedidos da sua equipagem. |
| Operadores | Solicitação e histórico individual. A aprovação concede acesso à equipagem. Solicitação pendente repetida retorna o mesmo pedido. |
| Material-carga e conferência física | Consulta ao saldo oficial, físico e apto. Registro parcial ou total, contagem e histórico de divergências. O registro da conferência não lança movimentação nem retifica a carga oficial. |
| Auditoria e relatórios | Consulta administrativa por equipagem para os eventos integrados e versão imprimível do histórico operacional. |
| Bailey | Motor v12 e planilha preservados. O painel de homologação mostra o legado Bailey a quem tem permissão Bailey ou é Administrador Geral. |
| Cautelas e devoluções | Emissão administrativa com participantes ativos vinculados à equipagem, devolução parcial ou integral por item, pendências e histórico. Uma devolução alterada gera ocorrência de manutenção. |
| Manutenção e disponibilidade | Consulta de ocorrências e bloqueios, transição de estados e registro de resultados quantificados. Recuperação recompõe o saldo apto pelos gatilhos existentes. A programação preventiva e a abertura manual de ocorrências estão pendentes. |
| Capacidade operacional | Calculadora Bailey preservada. A integração de componentes e saldos homologados do Supabase com o motor está pendente. |

O repositório e o pacote estático legado são públicos. O menu esconde o protótipo Bailey para contas sem permissão, mas os arquivos e as constantes embarcadas permanecem acessíveis pela URL ou pelo código-fonte. Antes de publicar uma versão operacional, separar os arquivos e dados internos do conteúdo público e servi-los após autorização. As consultas e as gravações novas do Supabase já aplicam escopo no servidor.

### Verificação

- `npm ci`, `npx playwright install chromium` e `npm run test:e2e`. A suíte inicia o servidor da própria branch localmente. Para usar Chromium instalado, defina `CEP_CHROMIUM`; em ambiente com proxy e CA corporativa, configure a CA no Node sem desabilitar a validação TLS.
- Doze cenários Playwright passaram. A suíte simula respostas para testar as transições do navegador e verifica contra a Data API real a recusa de consulta anônima.
- Três verificações no Chromium com Supabase real passaram. A primeira cobriu login, solicitação, aprovação, leitura após concessão, bloqueio HTTP 403 em outra equipagem e logout. A segunda registrou contagem parcial e consultou a divergência real de 10 esperado e 8 contado. A terceira confirmou o histórico operacional e a auditoria administrativa, com HTTP 403 para o operador.
- O SQL transacional em `supabase/tests/fluxo_integrado_acesso.sql` passou no banco de homologação. Verificou recusa, escopo de decisão e de leitura, auditoria, rejeição de conferência total incompleta, rejeição de item de outra equipagem, reenvio idempotente preservação da carga oficial, emissão administrativa, recusa acima do saldo apto, devolução acima da pendência, devolução alterada, transição de manutenção, resultado parcial e recomposição de disponibilidade.
- Migrações `20261205211726`, `20261205212314`, `20261205213301`, `20261205213642` e `20261205214022` aplicadas no Supabase de desenvolvimento.

### Dados fictícios e limpeza seletiva

- O teste SQL usa e-mails `cep-hml-…@example.invalid` e registros marcados `HML`, criados dentro de uma transação encerrada com `rollback`.
- O ensaio autenticado no navegador gravou duas contas, duas equipagens, dois perfis e permissões, uma solicitação, um material, uma carga, uma conferência e um item de conferência. O arquivo `supabase/tests/limpar_hml_navegador_20261205.sql` identifica o lote por chaves e valida os marcadores antes de remover registros. A limpeza deste lote foi ensaiada com rollback e executada em seguida. A verificação posterior encontrou seis equipagens, um perfil, zero solicitações, zero permissões e zero contas HML. A auditoria foi preservada.
- Para futuros lotes, use o arquivo como modelo e rode primeiro a transação de limpeza com `rollback`. Confira o inventário, os totais residuais e o gatilho ativo. Para efetivar a limpeza, execute a mesma transação com `commit` usando uma conta com privilégio sobre as tabelas. O script preserva a trilha de auditoria e encerra a transação inteira se houver vínculos inesperados. Use janela de manutenção para o bloqueio temporário da tabela de carga.
- Para novos ensaios, anote IDs e relacionamentos antes de criar dependências. Limpe nessa ordem os itens, seus documentos, os vínculos de permissão, os perfis e as contas fictícias. Nunca exclua por prefixo isolado.

### Roteiro para homologação geral

1. Abra `entrada.html` a partir da branch `homologacao-integrada`. Entre como visitante e confirme a navegação pública. Abra diretamente as páginas de administração e materiais em janela sem sessão e confirme a exigência de login.
2. Entre como Administrador Geral, confira a lista existente e designe uma conta de ensaio como administradora de uma equipagem fictícia. Confirme que o login abre a página principal e que a gestão aparece no menu.
3. Use outra conta de ensaio para solicitar operação em duas equipagens fictícias. Aprove um pedido e recuse o outro como os respectivos administradores. Confirme o histórico do solicitante, a ausência de decisão fora do escopo e a trilha de auditoria.
4. Entre como operador aprovado, confira os saldos, registre uma conferência parcial com divergência e tente finalizar uma conferência total com um item ausente. Valide os itens e os saldos antes e depois. Repita a consulta como conta sem acesso.
5. Vincule os perfis fictícios a militares ativos e conceda acesso à mesma equipagem. Como administrador vinculado, emita uma cautela fictícia com referência de documento. Registre devolução parcial e devolução alterada e confira cautelado, pendência e ocorrência gerada. Tente exceder o saldo e a pendência.
6. Consulte Histórico operacional como administrador e como operador, confira o escopo da auditoria e gere o PDF de ensaio. Na ocorrência fictícia, registre recuperação e inservibilidade e confira o saldo apto.
7. Com acesso Bailey, execute um cenário já conhecido no motor v12 e compare montagem e classe com a planilha. Teste sessão expirada e encerramento de sessão.
8. Antes do aceite final, conclua os fluxos operacionais pendentes, valide documentos e relatórios com casos do responsável, execute a limpeza seletiva e revise a exposição de ativos legados antes de publicar.

Após remover os dados fictícios, a tabela de materiais do Supabase ficou sem registros. A base Bailey legada continua no repositório. A entrada dos materiais legítimos no Supabase requer o vínculo entre os códigos e as equipagens, a referência de carga e o saldo inicial de cada material.

A emissão usa o militar associado à conta administrativa como autorizador. O registro de devolução usa o militar associado à conta que recebe o item. O formulário registra a referência do documento. A vinculação de militares a contas, os modelos oficiais de documentos e o aceite da regra de autorização ficam para validação do responsável.

## Missão 02 · 06/12/2026

| Módulo | Situação na branch de homologação |
| --- | --- |
| Entrada e administração | Painel após login, funções administrativas com invocadores públicos e autorização no esquema privado. |
| Material-carga | Cadastro e conferência comuns às seis equipagens. Incorporação, descarga e retificação do livro oficial. Ajustes físicos de entrada e saída do apto com documento, justificativa e auditoria. |
| Disponibilidade | Saldos por condição calculados a partir dos movimentos. Carga, físico, apto, cautelado, avaliação, manutenção, inservível e perdido aparecem separadamente. |
| Militares | Cadastro central, edição, inativação e vinculação pelo Administrador Geral. Novos documentos preservam a identificação dos participantes na data de registro. |
| Cautelas | Exibição prioritária de pendências, documento imprimível e histórico. Perda documentada com DIEx privado, limitada ao administrador designado para a equipagem. |
| Manutenção | Agenda anual com filtro mensal, periodicidades M/T/S/A, bloqueios, metas por componente, execuções e ocorrências manuais. As ocorrências corretivas e os resultados parciais continuam no Histórico operacional. |
| Bailey | Arquivos originais preservados fora da árvore pública atual. A comparação usa o mesmo motor v12 com os saldos de referência e imediato fornecidos por um mapa privado validado estruturalmente. |
| Acervo e missões | Registro de referências de missões, fotos, documentos, manuais, procedimentos e conhecimento prático. QR Code abre o registro por URL autenticada. O acervo guarda referências, com anexos do acervo geral ainda pendentes. |

### Servidor privado e exposição anterior

`server.mjs` serve uma lista explícita de arquivos públicos. O motor, a planilha e o mapa exigem token aceito pelo Supabase e permissão Bailey ou Administração Geral. O servidor retorna 401 sem sessão e 403 sem escopo. Arquivos privados são servidos com `Cache-Control: no-store` e ficam fora do checkout público.

Execute `npm ci` e `PORT=3000 CEP_PRIVATE_DIR=/caminho/privado node server.mjs` no ambiente protegido. Provisionar `bailey.html` e `bailey.xlsx` a partir do acervo privado da instituição. As cópias preservadas nesta sessão são byte a byte iguais ao legado anterior e ficaram em diretório privado do Cloud. Use `mapa-bailey.json` no mesmo diretório, com registros contendo `codigo` do Supabase, `linha` da referência do motor e `modelo` M1/M2. A comparação não grava saldo nem simulação. O histórico automático de capacidade fica condicionado à validação oficial do mapa, dos cenários e do inventário.

O GitHub Pages continua configurado para a branch pública `main`. Os artefatos antigos também estão em commits públicos. Remover arquivos da árvore de homologação não remove cópias antigas. O responsável precisa decidir o desligamento do Pages legado e o tratamento do repositório, histórico Git e eventuais cópias públicas antes da publicação do servidor protegido.

O Supabase Advisor deixou de apontar as cinco funções `SECURITY DEFINER` executáveis no esquema público. As tabelas operacionais privadas mantêm RLS sem acesso direto previsto. O Advisor continua indicando proteção contra senhas comprometidas desativada. A organização está no plano Free e esse controle nativo exige Pro ou superior. Nenhuma mudança de cobrança foi realizada.

### Inventários oficiais e documentos

Valide o arquivo privado com `node scripts/validar-inventario.mjs /caminho/privado/inventario.json`. O JSON é uma lista com `equipagem`, `codigo`, `nome`, `documento`, `justificativa`, `carga`, `fisico`, `apto`, `cautelado`, `avaliacao`, `manutencao`, `inservivel` e `perdido`. Use os códigos atuais das seis equipagens. A validação estrutural não grava no banco. Para condições diferentes de apto, associe cada saldo aos documentos e movimentos correspondentes antes do carregamento. Nenhum quantitativo oficial foi presumido.

O documento imprimível é um relatório de conferência, sujeito à validação do modelo institucional. Documentos antigos sem fotografia cadastral exibem indicação de identidade histórica indisponível. A consulta do calendário exibe referências fornecidas pelo administrador, sem criar procedimentos técnicos.

### Verificação e homologação

1. Rode `npm ci`, `npx playwright install chromium` e `npm run test:e2e`. Para testar localmente o motor original e a comparação, configure `CEP_PRIVATE_DIR`. Em CI, o fluxo de autorização é exercitado com conteúdo sintético.
2. Execute `supabase/tests/missao02.sql` e `supabase/tests/fluxo_integrado_acesso.sql` no banco de desenvolvimento. Eles usam transações revertidas com marcadores HML. Nenhuma alteração em conta legítima é persistida pelos testes.
3. Com contas de ensaio, confira cadastro militar, permissões e carga documental. Compare a carga, o físico e o apto antes e depois de um lançamento, cautela, devolução e perda. Compare a fotografia cadastral dos documentos depois de editar ou inativar um participante.
4. Registre metas e execuções em dois componentes e verifique que o excesso de execução de um não cobre o outro. Confira bloqueios de dias, abertura de ocorrência e atualização dos saldos após resultado técnico.
5. Após validar o mapa e o inventário Bailey, teste referência e capacidade imediata com casos da planilha original e com documento de conferência. Valide os demais motores somente quando houver literatura e regras próprias.
6. Valide a origem dos materiais e documentos, a política de acesso externa ao repositório e a versão imprimível. Use os QR Codes para testar navegação autenticada e confirme que links diretos mantêm os mesmos limites.

### Resultado registrado da Missão 02

- Commit funcional `682f2de` em `homologacao-integrada`. A atualização manteve `main` no commit verificado `137ba37`.
- Migrações aplicadas em `gestao-equipagens-dev`: `20261206113932`, `20261206114259`, `20261206114448`, `20261206114757`, `20261206115136`, `20261206115344` e `20261206115623`. O banco passou a expor 34 RPCs e zero funções `SECURITY DEFINER` no esquema público.
- Playwright local passou 18 de 18 cenários, incluindo viewport móvel de 390 px, cálculo Bailey com arquivo original e mapa fictício, acesso negado e sessão expirada. As transições de interface usam respostas simuladas. A negativa anônima da Data API consulta o Supabase real.
- O ensaio autenticado em Chromium confirmou no Supabase real login, consulta de manutenção e acervo, negativa de acesso ao cadastro militar, leitura do Bailey privado e encerramento de sessão.
- Os testes SQL da Missão 02 e do fluxo anterior passaram no banco real com rollback. A missão corrigiu uma referência ambígua aos limites do calendário, uma condição de corrida no formulário de militares e seletores Playwright que identificavam mais de um elemento.
- Os testes anteriores falharam na etapa Playwright da execução `47568308691`. O artefato histórico retornou HTTP 403 no download. A suíte atualizada passou no [GitHub Actions, execução 47647660087](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/runs/47647660087).
- A conta usada no ensaio real, seu perfil e sua permissão foram removidos pelo roteiro exato em `supabase/tests/limpar_hml_navegador_20261206.sql`, testado primeiro com rollback. Após a limpeza o banco tinha seis equipagens, um Administrador Geral, zero materiais, zero militares e zero contas HML. A auditoria foi mantida.

### Consulta privada de DIEx

A migração `20261206122747` permite consultar as perdas no documento da cautela e descarregar o PDF por autorização da equipagem ou Administração Geral. O servidor confere a equipagem real do anexo antes de retornar seu conteúdo. O teste SQL transacional passou para leitura autorizada e bloqueio de operador e de administrador fora da equipagem. A suíte Playwright passou 19 cenários e confirmou o download pela interface com resposta simulada.

## Missão 03 · Homologação técnica

O [relatório da Missão 03](docs/HOMOLOGACAO-MISSAO03.md) reúne a matriz de permissões, classificações, resultados do ciclo de material, capturas, impressão provisória, diagnóstico de segurança e roteiro de implantação. O servidor privado requer uma sessão Bailey ainda ativa. O acervo aceita anexo privado PDF, JPEG ou PNG por registro. A prévia de inventário aceita o catálogo atual como segundo arquivo e produz um hash de lote sem gravação. A planilha e o motor original permanecem no acervo privado.

## Carga documental com aptidão presumida

Em **Material-carga e conferências**, a administração escolhe a equipagem, abre **Lançar carga documental como saldo presumido** e informa o documento e um arquivo JSON privado. A lista contém objetos com `codigo`, `nome`, `carga` inteira e `modelo` opcional. Um arquivo representa uma única equipagem. A prévia mostra a quantidade de itens e o lançamento usa transação única. Reenviar o mesmo lote pela mesma conta reaproveita o cadastro. Códigos existentes de outra origem provocam recusa sem sobrescrever o inventário.

A carga documental é gravada como carga oficial. O mesmo quantitativo entra no saldo operacional como apto presumido, com movimentação identificada e conferência pendente. Operadores podem registrar ocorrências, devoluções e conferências conforme seu escopo. Uma ocorrência retira unidades do saldo apto assim que registrada. A conferência física registra a quantidade e as divergências. A origem presumida continua indicada, pois a conferência de quantidade não atesta a condição de uso. O Bailey identifica o comparativo que usa saldo de origem presumida como estimativa.

A planilha privada disponível contém a aba `Carga_NOV26` do motor Bailey. Nenhuma linha foi importada a partir dela sem confirmação de que é o documento-base autorizado. Não colocar os arquivos do inventário no GitHub.

## Missão 04 · preparação do piloto

O [relatório da Missão 04](docs/HOMOLOGACAO-MISSAO04.md) registra a navegação unificada, o destino do legado, a prévia privada Bailey, as disputas de saldo verificadas no Supabase, a preparação do contêiner e as decisões pendentes. A carga oficial ainda depende de aprovação do recorte e resolução das divergências. O motor v12 segue como simulador e comparador; nenhum histórico de capacidade real foi ativado.

## Missão 05 — Validação dirigida do piloto

A separação entre administração global e operação por equipagem está aplicada no banco de desenvolvimento. O piloto Bailey possui planilhas privadas de conferência e correspondência, grupos identificados por QR permanente e proposta testada de inspeção progressiva. Consulte o [relatório técnico da Missão 05](docs/HOMOLOGACAO-MISSAO05.md), o [procedimento de implantação](docs/IMPLANTACAO-PILOTO.md) e o [painel de decisões do responsável](docs/DECISOES-PILOTO.md). Os dados oficiais aguardam validação e aprovação de lote.
