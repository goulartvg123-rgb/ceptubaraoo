# Regressão completa da candidata 038/039

A execução foi feita em PostgreSQL 17 descartável, reconstruído do catálogo de homologação, e em Chromium local. A suíte de navegador foi repetida em uma cópia da revisão, com os seletores atualizados e sem as alterações locais de `entrada.html`. Os perfis de navegador foram simulados. O único teste direto no serviço compartilhado conferiu a recusa de uma consulta sem login, sem gravar dados.

## Banco e numeração

Foram exercitados os 17 arquivos SQL de teste, excluindo os scripts de limpeza de ambientes. Dos arquivos versionados, 16 passaram. A suíte versionada de ajustes do Plano Dinâmico falhou na preparação do cenário, pois tentava incorporar carga sem registrar a carga inicial. A variante local preexistente, com a carga inicial, passou. O problema da preparação já constava na validação anterior do Plano Dinâmico e a alteração local foi preservada.

A corrida com duas conexões nativas e operadores distintos gerou os sequenciais 001 e 002 para a mesma equipagem. Também passaram emissão pelo operador vinculado, identificação do administrador presencial, reenvio idempotente, recusa de operador sem vínculo, promoção preservada no histórico, devoluções por operadores distintos, perda documentada e integração de descautela, inspeção e Plano Dinâmico.

## Impressão

A ficha de 3 itens saiu em uma página A4 paisagem. A de 48 saiu em quatro, cada uma com 12 linhas e com cabeçalho institucional, número e títulos das colunas repetidos. As quatro assinaturas aparecem na última folha. O QR vinculado à ficha foi decodificado do PDF na homologação específica. Os exemplos da pasta foram gerados com dados fictícios.

O TC07 continua parcial. O contador e a unicidade foram verificados, mas o sistema não possui uma operação de cancelamento para executar o ciclo. A publicação e o aceite do fluxo com conta real seguem pendentes.

A rodada final confirmou 59 de 59 testes no Chromium e 22 de 22 testes unitários. As correções são restritas a asserts e dados de preparação dos testes de navegação, histórico e acervo. A lógica do aplicativo permaneceu intacta nesta rodada.
