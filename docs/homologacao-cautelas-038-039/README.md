# Homologação dos Registros 038 e 039

## Diagnóstico e escopo

A ficha anterior era A4 retrato, usava referência digitada e tinha três campos de assinatura. A emissão era exclusiva do administrador da equipagem e aceitava a identificação manual do entregador. Já existiam cadastro militar, vínculo à conta, histórico dos recebedores, snapshots dos participantes e devoluções, perda documentada e QR de consulta protegida.

A regra confirmada foi emissão e entrega pelo operador vinculado, com identificação do administrador designado para autorização presencial. O fluxo de devoluções parciais e perdas foi preservado. O código não cria aprovação eletrônica nem cadastro adicional.

A migração `20261220160000_numerar_e_enriquecer_fichas_cautela.sql` configura prefixos, gera numeração transacional preservando UUIDs e referências antigas e usa a identificação militar já associada à sessão. A Administração Geral pode configurar o prefixo. O registro de inspeção vinculado à devolução fornece o identificador da conferência. Casos sem inspeção vinculada exibem traço. O sistema usa a quantidade oficial consultada na reimpressão. O Motor Bailey V12 e as regras de apuração do Plano Dinâmico foram preservados.

## PDFs demonstrativos

- `Ficha-exemplo.pdf` tem três itens em uma folha A4 paisagem.
- `Ficha-paginada-exemplo.pdf` tem 48 itens em quatro folhas. O cabeçalho institucional, número, QR Code, borda e cabeçalho de materiais se repetem. As assinaturas aparecem na última folha.
- O brasão é a imagem do modelo Word encaminhado. Os PDFs usam dados fictícios. A folha de estilo declara Times New Roman, seguida de fontes serifadas equivalentes conforme as fontes instaladas no computador que gera o PDF.

## Resultados dos 22 cenários

| ID | Resultado e prova |
|---|---|
| TC01 | Passou. Emissão Bailey com número final 001. |
| TC02 | Passou. Emissão seguinte final 002. |
| TC03 | Passou no alocador transacional. Portada inicia em 001 independentemente da Bailey. |
| TC04 | Passou no alocador com relógio controlado. Mudou a data e manteve a sequência do exercício. |
| TC05 | Passou no alocador. Novo exercício reinicia em 001. |
| TC06 | Passou. Duas conexões nativas, operadores diferentes e números 001/002, com espera por lock comprovada. |
| TC07 | Parcial. Contador persistente e único, sem rotina de liberação. O sistema atual não tem uma operação de cancelamento de cautela para ensaiar o ciclo completo. |
| TC08 | Passou no alocador. 999 foi seguido por 1000. |
| TC09 | Passou. Operador vinculado emitiu com a própria identificação de entrega. |
| TC10 | Passou. RPC negou emissão sem vínculo e o navegador exibiu a orientação. |
| TC11 | Passou. A ficha recebeu o snapshot do administrador designado. A assinatura é presencial. |
| TC12 | Passou. Cada devolução preservou o conferente autenticado. |
| TC13 | Passou. Promoção posterior preservou o posto antigo na cautela e no histórico. |
| TC14 | Passou. A sequência de devoluções reduziu a pendência de 10 para 5, com o número original. |
| TC15 | Passou. Devoluções registradas por dois operadores mantiveram suas identificações individuais. |
| TC16 | Passou. PDF de três itens em uma página sem linhas vazias. |
| TC17 | Passou no exemplo de 48 itens. Quatro folhas, cabeçalho e borda em todas, assinaturas na última. |
| TC18 | Passou no PDF e no Chromium local. QR lido do PDF e navegador abriu a ficha pelo UUID e equipagem em sessão simulada. |
| TC19 | Passou no SQL. Consulta da ficha por equipagem sem escopo foi negada. |
| TC20 | Passou. Consulta após devoluções parciais exibiu as quantidades atualizadas com o mesmo número; o PDF demonstrativo inclui devolução. |
| TC21 | Passou. Reenvio com o mesmo identificador devolveu o UUID original, sem consumir outro número. |
| TC22 | Passou no relógio controlado. 02:59:59 UTC ainda corresponde ao exercício anterior, e 03:00:00 UTC inicia o novo exercício. |

As consultas e emissões SQL de teste foram realizadas em PostgreSQL nativo isolado com dados temporários. Os ensaios Chromium usaram sessão e API simuladas. A migração permanece pendente no Supabase compartilhado e a revisão permanece sem publicação.
