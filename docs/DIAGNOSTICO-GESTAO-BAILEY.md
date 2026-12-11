# Verificação da gestão da Ponte Bailey

A calculadora dependia do HTML privado local, ausente no Render. Quando o arquivo local existe, o servidor continua usando o motor original completo. O Render pode carregar uma interface de simulação independente que usa o interpretador e as fórmulas v12. O pacote contém somente os dados necessários ao motor, sem os saldos, as fotos ou o acervo do legado. A versão editável da planilha continua dependendo de instalação privada.

A última simulação independente aparece no Painel Geral na mesma sessão e conta. Sua execução e exibição não gravam registros de inventário nem de capacidade. Capacidade de Referência e Capacidade Operacional Imediata permanecem em aberto enquanto o mapa de componentes estiver incompleto. As equipagens sem motor validado conservam sua indicação de capacidade em aberto.

| Gestão | Verificação |
| --- | --- |
| Material-carga | A consulta real ao Supabase respondeu. O navegador validou listagem, cadastro simulado e origem presumida. |
| Conferências | A consulta real respondeu. O navegador validou registro parcial, divergência e reenvio com a mesma chave. |
| Manutenção | Consultas reais de preventiva e histórico responderam. O navegador validou metas por componente e recuperação corretiva com dados fictícios. |
| Cautelas e devoluções | A consulta real respondeu. O navegador validou emissão, devolução parcial alterada e acesso autorizado ao DIEx simulado. |
| Capacidade | Navegador validou motor v12, comparação com mapa fictício e exibição da última simulação no Painel Geral. Comparação real pendente de mapa. |
| Acervo e missões | A consulta real respondeu sem registros no escopo verificado. Separação de categorias e download de anexo foram testados com respostas simuladas. |
| Histórico e relatórios | Consultas reais de histórico e auditoria responderam. O navegador validou listagem. O painel da equipagem ganhou acesso ao histórico com opção de impressão. A impressão em si não foi verificada. |
| Administração e QR | Consultas reais de solicitações e grupos responderam. O navegador validou gestão de acesso, cadastro militar, auditoria e QR com controle de escopo. |
| Galpões | Visível no protótipo. Módulo próprio integrado indisponível na versão auditada. |

Foram aprovados 35 testes Playwright locais, incluindo a execução do motor completo em ambiente privado e do pacote de simulação, além de testes responsivos do protótipo. Os fluxos de escrita do navegador usam respostas simuladas. As consultas reais ao banco foram feitas sob o perfil autorizado em transação revertida. Uma sessão temporária criada e revertida verificou a leitura do pacote. A função bloqueou a leitura quando a sessão não foi informada e não concede execução a usuários anônimos.

A aprovação automática rejeitou a transferência integral do HTML legado para armazenamento persistente. Duas partes incompletas ficaram no banco, sem exposição pela rota. A remoção seletiva está pendente porque a confirmação da exclusão expirou.
