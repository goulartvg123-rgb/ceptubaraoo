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
