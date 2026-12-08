# Missão 05 — Validação dirigida do piloto

**Estado em 08/12/2026:** candidato à validação do responsável. As três migrações desta missão foram aplicadas no Supabase de desenvolvimento. A Ponte Bailey aguarda aceite do lote, do mapa do motor e do ambiente protegido.

## Matriz de permissões

| Perfil | Regra prevista | Comportamento anterior | Correção e verificação | Decisão pendente |
| --- | --- | --- | --- | --- |
| Visitante público | Conteúdo público e acesso à entrada | A consulta operacional requeria sessão no servidor | Rotas dos novos XLSX devolvem 401 sem sessão. RPCs públicas continuam sem execução anônima. | — |
| Visitante autenticado | Solicitar acesso, consultar informações liberadas e simular nos limites aprovados | Solicita operação e vê seu pedido. Histórico detalhado e Bailey protegido exigem papel na equipagem. | A consulta de grupos também exige autorização. Histórico detalhado, identidade dos participantes e anexos seguem restritos. | Campos, escopo e retenção da visão reduzida do histórico. Definir as simulações que podem ser liberadas sem expor a planilha privada. |
| Operador | Registra conferência, manutenção e movimentos permitidos na própria equipagem | O papel permitia operação no escopo, sem edição da carga oficial. | Escopo validado pelas RPCs. Pode ler grupos da equipagem. Alteração de grupo, carga e permissões continua administrativa. Revogação bloqueia nova consulta. | Habilitação formal de inspeção técnica e critérios de confirmação dos participantes. |
| Administrador de equipagem | Administra inventário, permissões locais, documentação, perdas e auditoria no seu escopo | Podia executar as atribuições da equipagem. A administração geral também herdava os privilégios operacionais. | Permanece restrito ao escopo. Pode manter grupos e emitir seus QR Codes. Alterar configuração global foi recusado em SQL. | Validação documental das cautelas, perdas e retificações no piloto. |
| Administrador Geral | Configuração, designação, militares e auditoria global. Operação mediante atribuição expressa. | As funções privadas `pode_operar_equipagem` e `eh_administrador_equipagem` concediam operação global. Havia exceções explícitas nas cautelas. | Retirado o acesso implícito a materiais, saldos, conferências, preventiva, cautelas, acervo e arquivos Bailey que usam esses predicados. Ajustadas as exceções em `emitir_cautela` e `preparar_cautelas`. A nova `salvar_equipagem` permite criar e configurar a equipagem com código permanente. Administração, designações, auditoria e cadastro central preservados. | Giro formal de responsabilidade e verificação de contas reais no ambiente piloto. |

A interface acompanha o papel retornado pelo Supabase. Os controles efetivos ficam nas funções de banco. As funções públicas novas são invólucros de execução autenticada, com funções privilegiadas em esquema privado e validação de escopo. As tabelas de grupos têm RLS e acesso direto revogado para os papéis da aplicação.

## Conferência privada e motor Bailey

- `bailey-conferencia-privado.xlsx` apresenta 59 linhas da prévia e preserva os dados de origem em aba separada. Registra nomenclatura e código propostos, modelo, quantidade documental, quantidade física a confirmar, local, divergências, correspondência com o motor e decisão individual. A prévia indica 22 linhas candidatas coerentes, 25 divergentes, 11 com equipagem a confirmar e uma linha de outra equipagem.
- `bailey-mapa-privado.xlsx` apresenta 66 linhas de análise, cobrindo componentes do motor e lacunas documentais. As propostas permanecem sujeitas à conferência por modelo, código e origem. A aba de origem preserva as mesmas 59 linhas.
- Os dois arquivos são criados fora do repositório por `scripts/gerar-instrumentos-bailey.py`. No servidor protegido, a seção **Validação privada do piloto Bailey** do painel de Administração oferece os downloads ao Administrador Geral com sessão ativa. Arquivos ausentes resultam em 503. Não anexar planilhas à branch pública.
- Motor v12 e simulações independentes preservados. Capacidade de Referência usa carga documental. Capacidade Operacional Imediata usa saldo apto livre e permanece estimada quando há aptidão presumida. O histórico automático de capacidade real depende do mapa, inventário e cenários oficialmente aprovados.

## Proposta de inspeção progressiva

Manter a carga documental, a existência física registrada e a quantidade da última conferência como medidas separadas. A conferência quantitativa indica o número contado. O saldo físico se distribui entre apto livre presumido, apto livre confirmado, cautelado, em avaliação, em manutenção e inservível, conforme o registro operacional. Perdas ficam no histórico e fora da existência física. A origem da disponibilidade inicial permanece no livro de movimentos.

Cada lançamento técnico deverá incluir identificador idempotente, equipagem, componente, quantidade inspecionada, resultado discriminado, data, responsável, referência documental e observações. Sob bloqueio do saldo, transferir apenas a quantidade livre presumida inspecionada para os destinos definidos. Guardar o evento de forma auditável e corrigir por retificação explícita. A confirmação parcial deve preservar o restante presumido. Tratar material cautelado conforme sua condição na entrega e no retorno, após aprovação da regra. Conferência física e inspeção técnica são eventos distintos.

O modelo executável local em `scripts/simular-inspecao.mjs` confirma o caso fictício de 100 presumidas, 25 confirmadas e cinco destinadas à avaliação/manutenção, com 70 ainda presumidas e 95 livres. O protótipo não grava em banco. Consumo de saldo em cautela e autorização de inspetores estão no painel de decisões.

## Proposta documental de cautela

| Campo do documento provisório | Registro |
| --- | --- |
| Identificação da cautela | Identificador, equipagem, data, itens, quantidades e estado |
| Autor do lançamento | Conta autenticada, data e hora, vinculadas ao evento de auditoria |
| Participantes | Recebedor da cautela, entregador e autorizador, com identificação histórica registrada na emissão |
| Devolução | Data, itens, quantidade, condição, recebedor físico da devolução, autor da gravação e ocorrência técnica quando cabível |
| Evidência | Registro administrativo, confirmação individual ou assinatura externa conforme modalidade aprovada |
| Retificação | Referência ao documento anterior, justificativa, autor e data |

O documento vigente preserva snapshots dos participantes registrados na emissão. O recebedor físico em cada devolução é campo da proposta e ainda precisa de fluxo aprovado e implementação persistente. Identificação histórica não deve ser reconstruída de nomes atuais. O modelo fica marcado como provisório.

## QR Codes permanentes

Equipagem, módulo, grupo e material cadastrado têm endereços estáveis sem quantidades. O novo grupo usa UUID e permanece acessível após renomeação. A manutenção e a emissão são administrativas, com consulta restrita ao escopo. Unidade física individual requer cadastro e identificação física próprios. A [folha de ensaio fictícia](folha-qr-hml.html) permite testar contraste e leitura depois de impressa. O ensaio de câmera física permanece pendente.

## Evidências e limites

| Verificação | Resultado |
| --- | --- |
| Unitários | 4 aprovados, incluindo inspeção parcial e validação dos limites. |
| Playwright | 28 cenários aprovados. Fluxos de login, permissões, sessão expirada, navegação, saldos, cautela, calendário, acervo, regressão Bailey, QR e dispositivo móvel. As respostas de autenticação e operação no navegador são simuladas. A recusa anônima de materiais também é testada na Data API real. |
| Supabase real, SQL com rollback | `carga_presumida.sql`, `missao02.sql`, `fluxo_integrado_acesso.sql` e `missao05.sql`. Verificados acesso global e local, grupos, reenvio, revogação e regressão integrada. Os testes SQL reproduzem claims sob papel autenticado dentro da transação. |
| Concorrência | Evidência de sessões concorrentes da [Missão 04](HOMOLOGACAO-MISSAO04.md). Nesta missão, idempotência e revogação foram revalidadas em transação e navegador; a matriz anterior de duas conexões não foi repetida integralmente. |
| Node e Docker | Build bem-sucedido, contêiner somente leitura. Saúde 200, XLSX e mapa sem credencial 401, árvore Git 404. HTTPS, restauração institucional e acesso com sessão administrativa real dependem do ambiente escolhido. |
| Estado após os testes | Seis equipagens, zero materiais, 119 registros de auditoria preservados, zero contas HML encontradas e zero escritas fictícias persistentes desta missão. 45 funções públicas, zero SECURITY DEFINER no esquema público e zero funções públicas executáveis anonimamente. |

Migrações aplicadas em desenvolvimento: `20261208050627_separar_administracao_global_e_operacao`, `20261208050837_grupos_permanentes_identificacao` e `20261208050842_instrumentos_piloto_privados`. Os resultados do GitHub Actions e o commit correspondente podem ser verificados na [branch de homologação](https://github.com/goulartvg123-rgb/ceptubaraoo/tree/homologacao-integrada) e nas [execuções do workflow](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/workflows/browser-tests.yml?query=branch%3Ahomologacao-integrada).

O [procedimento de implantação e tratamento de exposição](IMPLANTACAO-PILOTO.md) cobre Node, contêiner, HTTPS, backups, reversão, hospedagem e critérios de liberação. O [painel de decisões](DECISOES-PILOTO.md) reúne as aprovações do responsável. Nenhum dado legítimo foi importado. O aceite do piloto permanece pendente.
