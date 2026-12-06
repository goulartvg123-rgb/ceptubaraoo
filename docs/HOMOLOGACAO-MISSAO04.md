# Missão 04 · Saneamento e preparação do piloto Bailey

Sistema CEP Tubarão em `homologacao-integrada`, banco `gestao-equipagens-dev`. A referência verificada foi `d3a9e3b`, com 41 RPCs, 71 registros de auditoria, seis equipagens, zero materiais ou contas HML e zero RPCs públicas executáveis anonimamente ou com `SECURITY DEFINER`. A execução de referência havia sido aprovada. [GitHub Actions 47654733931](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/runs/47654733931)

## Fonte oficial e legado

A navegação entre materiais, manutenção, cautelas, histórico e acervo mantém a equipagem escolhida quando autorizada no destino. A preferência de navegação em `sessionStorage` não concede acesso. As consultas e gravações oficiais continuam no Supabase. O painel privado do piloto abre o formulário original de capacidade Bailey e retira os caminhos de edição local duplicados. O arquivo HTML original e a planilha foram preservados. Administração Geral ou da Bailey pode exportar os registros locais do navegador para revisão privada, sem gravação ou exclusão no Supabase.

| Função | Armazenamento ou fonte no legado | Fonte integrada e destino |
| --- | --- | --- |
| Material-carga e conferência | Planilha embutida, estoque `bailey-stock-v12-v1`, `pontes-v3` e estoque central IndexedDB `bailey-central-v6` | Material-carga e conferências no Supabase. Nenhum dado histórico local virou saldo oficial. Revisar exportações antes de reconciliar. |
| Calendário, metas e execução | Módulos embutidos, `bailey-manutencao-metas-v1` e estado central | Manutenção preventiva e histórico no Supabase. Eventos locais exigem revisão documental para evitar duplicação. |
| Cautelas, devoluções e manutenção de retorno | Estado central IndexedDB e códigos QR locais | Cautelas/devoluções e ocorrências integradas. Nenhuma cautela legada foi reemitida. |
| Capacidade e cenários | Motor v12 embutido, planilha privada e preferências locais, incluindo `bailey.saved-capacity.v1` | Simulação temporária no motor original. Comparação oficial usa saldos do Supabase mais o mapa controlado. Gravação local da capacidade como destaque operacional foi retirada do piloto. |
| Empregos e missões | Estado local `pontes-v3` | Registros de missão no acervo integrado. Migrar apenas registros revisados e identificados. |
| Galpões e anotações | Estado local `pontes-v3` | Exportados para triagem. Cadastro institucional de galpões e classificação das anotações dependem dos responsáveis. |
| Acervo técnico e relatórios | Arquivos embutidos, planilha e dados do navegador | Acervo privado e relatórios dos módulos integrados. Documentos provisórios mantêm indicação. O arquivo original permanece no acervo privado. |

## Prévia da carga e aptidão

A `Carga_NOV26` foi confirmada como fonte documental para Bailey, condicionada ao recorte da equipagem e dos locais sob responsabilidade do CEP Tubarão. A prévia privada real foi gerada fora do repositório. Ela contém origem, revisão indicada, linha, nomenclatura, valores documentais, modelos M1/M2, divergências, lacunas de localização e candidatos a vínculo com o motor. Não foi gerado lote operacional porque a aba não identifica o local nem traz código oficial por material.

| Classificação da prévia | Linhas |
| --- | ---: |
| Candidatas Bailey com M1/M2 coerentes, pendentes de confirmação do local | 22 |
| Indicam Bailey, com divergência documental ou sem separação de modelo | 25 |
| Equipagem a confirmar | 11 |
| Outra equipagem identificada | 1 |

Gere novamente com `python3 scripts/prever-carga-bailey.py /acervo/privado/bailey.xlsx /acervo/privado/previa`. O script recusa saída dentro do Git. Para outras equipagens, converter a fonte oficial para uma lista privada com `codigo`, `nome`, `carga` e `modelo` opcional, preservando em separado documento, revisão, local e linha de origem. Comparar com o catálogo vigente e revisar duplicidades antes da aprovação. O módulo de carga presumida valida a lista, usa chave por equipagem/código e rejeita colisão ou alteração de conteúdo no reenvio.

A carga documental, o saldo apto e o registro de conferência são independentes. A origem presumida permanece identificada mesmo depois de contar quantidades. A estimativa imediata sinaliza saldo de origem presumida quando ele entra no modelo mapeado no motor. Requer decisão de negócio a forma de contabilizar **quanto ainda está presumido** após várias saídas, devoluções, recuperações e inspeções parciais. Proposta: registrar inspeção técnica por material/lote e condição, com quantidade, responsável, referência documental e data; validar saldo elegível na mesma transação; distinguir unidades aptas avaliadas das presumidas; definir se saídas consomem primeiro o lote avaliado, o presumido ou exigem seleção. Manter a origem documental original no histórico.

O motor v12 permaneceu privado e original; o piloto conserva somente simulação independente, Capacidade de Referência e Capacidade Operacional Imediata. A tabela privada `gestao.historico_capacidade` reserva cenário, data, resultado anterior e novo, origem, movimento, responsável, versões de motor e mapa. Tem RLS e sem acesso direto para os papéis da aplicação. Nenhum gatilho ou RPC grava histórico real. A ativação exige mapa, saldo, versão do motor e procedimento de validação aprovados.

## Acesso e documentos

| Regra | Implementação e decisão restante |
| --- | --- |
| Público | Entrada e páginas públicas, ativos Bailey e documentos privados atrás de autenticação e autorização. |
| Visitante autenticado | O esquema atual só grava papéis de operador e administrador por equipagem. Usuários sem atribuição veem pedidos próprios. Consulta interna de cautelas para visitantes exige concessão explícita de leitura e decisão sobre campos permitidos. |
| Operador | Operações no escopo. Saldo oficial e ações administrativas de outra equipagem recusados pela API. |
| Administração de equipagem | Ações administrativas e correções documentadas no escopo. Geração de QR é administrativa. |
| Administração Geral | Consulta e gestão global aprovadas nas rotinas existentes. Há RPCs cuja regra atual também permite operação global; perdas exigem atribuição específica. Definir quais operações exigem uma nomeação operacional adicional antes de retirar ou ampliar papéis. |
| Identidades em cautelas | O documento mantém conta autora, recebedor, entregador e autorizador em campos distintos. A emissão atual deriva o autorizador da conta militar vinculada; a devolução deriva o recebedor dessa conta. Decidir se haverá aceite por participante, indicação formal com trilha ou assinatura externa. |
| Repasse e inativação | Transferência geral segue restrita à rotina autorizada; o ensaio de reversão anterior permanece documentado. Substituição de administrador e inativação com preservação da fotografia cadastral seguem nos módulos aprovados. Modelos documentais oficiais ainda dependem de validação. |

O QR de identificação usa UUID da equipagem, chave fixa do módulo e, quando aplicável, UUID do material cadastrado. A leitura revalida a permissão e confirma que o material pertence à equipagem consultada. O link abre o módulo e destaca o material. Os quantitativos ficam fora da URL. A câmera física segue pendente de aceite em campo. Grupo de materiais exige catálogo que vincule um identificador permanente ao grupo, sem deduzir a composição de contagens, nomes ou linhas do XLSX. Material identificado significa item do catálogo; patrimônio individual serializado depende de levantamento.

## Resistência, dados e evidências

| Cenário | Resultado |
| --- | --- |
| Reenvio simultâneo da carga | Duas requisições idênticas reaproveitaram o cadastro. Mesmo código com quantidade diferente recebeu conflito. |
| Cautelas de 8 contra saldo de 10 | Uma aceita e uma recusada. |
| Devoluções de 5 contra cautela de 8 | Uma aceita e uma recusada. |
| Perda e devolução de 2 contra pendência de 3 | Uma aceita e uma recusada. |
| Recuperações de 2 contra ocorrência de 3 | Uma aceita e uma recusada. |
| Saldo após os ensaios concorrentes | Apto 6 e carga 10. |
| Revogação enquanto a gravação aguardava | Duas sessões SQL concorrentes. A alteração de papel segurou a equipagem. A gravação iniciou vendo papel de operador, aguardou o bloqueio e foi recusada após a revogação. |
| Revogação na mesma sessão | O JWT continuou autenticado, mas consulta e reenvio da carga negados com HTTP 403. |
| Resposta perdida após solicitação de gravação | O cenário Playwright simulado preservou a chave de idempotência, conforme Missão 03. A concorrência real de carga comprovou reuso sem duplicação. |

As limpezas específicas em `supabase/tests/limpar_hml_missao04.sql` e `supabase/tests/limpar_hml_fila_missao04.sql` foram verificadas em rollback e aplicadas aos lotes autorizados de testes. Os gatilhos de auditoria permaneceram ativos. Somente os bloqueios de edição necessários à remoção exata foram suspensos dentro da transação e reativados antes do commit. Nenhum inventário legítimo foi importado.

## Hospedagem protegida

- Instalar Node 22 LTS e rodar `npm ci --omit=dev`. Configurar `CEP_SUPABASE_URL`, `CEP_SUPABASE_PUBLISHABLE_KEY` (somente chave publicável), `CEP_PRIVATE_DIR`, `HOST`, `PORT` e, se necessário, `CEP_LOG_REQUESTS=1`. Sem configuração Supabase explícita, o servidor usa o projeto de desenvolvimento documentado. O browser recebe a mesma origem e chave publicável usadas pelo servidor.
- Executar atrás de HTTPS com proxy institucional e limites de conexão. Para nó único, manter o Node em loopback. Montar a pasta privada fora da aplicação, com leitura apenas para o usuário do serviço. Colocar lá `bailey.html`, a planilha e, quando aprovado, `mapa-bailey.json`. Arquivos privados são autorizados no Supabase por sessão ativa.
- Alternativa em contêiner. Executar `docker build -t cep-tubarao:REV .` e publicar a porta apenas no proxy. Rodar sem root, com volume privado somente leitura e permissões compatíveis com o usuário Node. O contexto do build tem lista explícita de arquivos. Em rede com CA institucional, passar `--secret id=cep_npm_ca,src=/caminho/ca.pem` ao build. Para conexões de execução via proxy corporativo, montar a CA separadamente e configurar `NODE_EXTRA_CA_CERTS` conforme a infraestrutura.
- Usar `GET /saude` para verificar o processo. O monitoramento funcional do piloto também deve testar login, rota privada, autorização e saldos, pois a saúde do processo não comprova acesso ao Supabase. Com log habilitado, respostas 5xx geram evento sem token ou caminho solicitado. Acompanhar erros no proxy e no Supabase.
- Antes de trocar versão, registrar commit, imagem, ambiente e migração. Gerar backup privado dos dados e arquivos e validar restauração em ambiente isolado. Publicar atrás do proxy, validar e reverter o aplicativo à imagem anterior se houver falha. Mudanças de banco exigem plano próprio de reversão e checagem de compatibilidade; retornar a imagem não reverte migrações.
- Priorizar infraestrutura institucional. Alternativas e limitações de baixo custo constam no [relatório anterior](HOMOLOGACAO-MISSAO03.md#hospedagem-e-remoção-da-exposição-legada). Nenhuma contratação ou publicação foi feita. A validação temporária com dados fictícios foi conduzida por navegador com respostas simuladas e pelo lote isolado autenticado do Supabase.

## Exposição anterior

A superfície a inventariar inclui a raiz do Pages legado, o antigo `index.html` com registros técnicos embutidos, `Motor_Bailey_Editavel_v12.xlsx` e artefatos anteriores no histórico Git. Verificar a raiz do Pages legado, os caminhos conhecidos de arquivos e versões do repositório que continham ativos legados. Guardar cópia legítima privada, inventário de URLs e hashes, com acesso restrito. Com autorização, retirar o Pages pelo painel do GitHub e decidir a visibilidade do repositório. Avaliar reescrita coordenada de histórico apenas depois do backup e aprovação, incluindo branches, tags, PRs e caches. Forks, clones e downloads anteriores podem persistir. Verificar novamente URLs, raw, cópias conhecidas e permissões de acesso após as medidas. Nenhuma dessas alterações foi executada nesta missão.

## Piloto e aceite

1. Aprovar hospedagem protegida e revisar exposição residual.
2. Confirmar identidade, sessão e permissões da conta administrativa de piloto.
3. Receber documentos oficiais e confirmar locais e equipagem Bailey abrangidos.
4. Gerar prévia privada, validar modelo e código, resolver divergências e aprovar lote por escrito.
5. Lançar o lote como apto presumido, verificar carga, saldo operacional e indicação de conferência pendente.
6. Validar mapa e separação M1/M2. Comparar capacidade de referência e imediata em casos oficiais.
7. Cadastrar e vincular militares por autorização. Conceder permissões por função e equipagem.
8. Executar conferência, cautela, devolução e manutenção controladas. Conferir QR por câmera, auditoria e modelo documental.
9. Registrar aceite antes de operar e expandir para as demais equipagens somente com fonte, permissões e regras próprias aprovadas.

## Pendências por responsabilidade

- **Grupo A · técnica:** revisão de itens legados exportados quando houver arquivo de origem, integração futura de grupos permanente após cadastro definido, ampliação das regressões após validar o mapa e instrumentação da geração de histórico quando for liberada. O piloto testado não depende desses registros para abrir os módulos.
- **Grupo B · documentos e informações:** confirmar locais/linhas Bailey, resolver 25 inconsistências, aprovar códigos e modelos do mapa, preparar fontes das demais equipagens, catálogo de grupos, documentos e comprovação da experiência de QR em campo.
- **Grupo C · decisões:** aprovar implantação e lote legítimo, selecionar hospedagem e orçamento, tratar exposição do Pages e histórico Git, validar papéis dos visitantes e do Administrador Geral, responsabilidades dos participantes de cautela, política de inspeção progressiva, modelo documental e ativação do histórico de capacidade.

## Versionamento

Migrações da missão: `20261206134504` reserva privada de histórico de capacidade e `20261206134740` bloqueio compartilhado da equipagem com rechecagem de permissão nas gravações. Os arquivos privados da prévia e os originais do motor ficam fora do repositório. [Commits](https://github.com/goulartvg123-rgb/ceptubaraoo/commits/homologacao-integrada/) · [Execuções da branch](https://github.com/goulartvg123-rgb/ceptubaraoo/actions/workflows/browser-tests.yml?query=branch%3Ahomologacao-integrada)

### Resultado local desta revisão

Passaram **27 cenários Playwright**, **2 testes unitários** e as suítes SQL transacionais de carga presumida e do ciclo integrado deixadas em rollback. O contêiner iniciou como usuário sem privilégios e com filesystem somente leitura, retornou 200 em `/saude` e 401 no arquivo privado sem sessão. O build local precisou da CA do proxy via segredo BuildKit e da propriedade correta do código para o usuário Node. A imagem foi verificada sem planilha privada, diretório SQL ou CA de build. O acesso publicado pelo proxy institucional, a política de logs do ambiente escolhido e a restauração de backup ainda precisam de ensaio no destino.

Verificação final do Supabase após limpar os lotes: seis equipagens, nenhum material ou conta HML, um Administrador Geral, 41 RPCs públicas, zero executáveis anonimamente ou com `SECURITY DEFINER`, nenhum histórico de capacidade real e 119 registros preservados de auditoria. O Advisor aponta 23 tabelas com RLS e sem política de acesso direto, incluindo a tabela reservada, e proteção contra senhas comprometidas indisponível na configuração atual do plano Free.
