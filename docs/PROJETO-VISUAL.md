# CEP Tubarão · proposta visual para aprovação

O [protótipo navegável](https://ceptubaraoo.onrender.com/prototipo-visual/) usa massa fictícia e simula os perfis de visitante, operador e administrador. Abra o botão **Configurações da conta** para alternar perfis. No celular, **Mais** abre o menu de módulos. A imagem de ponte é ilustrativa. O cabeçalho usa a versão transparente do brasão aprovada pelo responsável, preparada a partir do PDF de referência. As fotos institucionais aguardam seleção dos arquivos autorizados.

## Composição

A proposta usa a estrutura do Painel Geral e da visão Bailey das referências, com cabeçalho verde militar, menus oliva, filete dourado discreto e superfícies claras para leitura em campo. Indicadores exibem texto além de cor. A biblioteca em `prototipo-visual/visual.css` e `visual.js` centraliza navegação, cartões, tabelas, campos, botões, estados e diálogos.

| Tela de aprovação | Funcionalidade operacional existente preservada |
| --- | --- |
| Painel Geral e visão de equipagem | `index.html`, `menu-conta.js` e `navegacao-piloto.js`; autenticação, contexto de equipamento e menu conforme permissão. |
| Material-carga e conferências | `materiais.html/js`; saldos derivados, origem presumida, cadastros e conferências. |
| Manutenção | `preventiva.html/js`; calendário, metas por componente e ocorrências. |
| Capacidade | Motor Bailey v12 em arquivo privado e adaptador `bailey-integracao.js`; cenários de referência, imediata e simulação independente. |
| Cautelas | `cautelas.html/js`; emissões, devoluções, documentos e histórico. |
| Acervo e missões | `acervo.html/js`; categorias, registros e anexos sujeitos à permissão. |
| Administração | `administracao.html/js` e `solicitacoes.html/js`; usuários, militares, equipagens, permissões e auditoria. |
| Histórico e QR | `operacao.html/js` e `identificacao.html/js`; histórico, identificação e leitura sob autorização. |
| Galpões e relatórios | Atalhos de composição. A cobertura operacional e as funções legadas serão conferidas na integração. |

## Capturas

Cada coluna mostra a mesma interface em uma resolução representativa. As capturas podem conter rolagem vertical.

| Interface | Computador (1440 px) | Tablet (834 px) | Celular (390 px) |
| --- | --- | --- | --- |
| Painel Geral | [Abrir](evidencias-projeto-visual/computador-inicio.jpg) | [Abrir](evidencias-projeto-visual/tablet-inicio.jpg) | [Abrir](evidencias-projeto-visual/celular-inicio.jpg) |
| Ponte Bailey | [Abrir](evidencias-projeto-visual/computador-equipagem.jpg) | [Abrir](evidencias-projeto-visual/tablet-equipagem.jpg) | [Abrir](evidencias-projeto-visual/celular-equipagem.jpg) |
| Material-carga | [Abrir](evidencias-projeto-visual/computador-material.jpg) | [Abrir](evidencias-projeto-visual/tablet-material.jpg) | [Abrir](evidencias-projeto-visual/celular-material.jpg) |
| Manutenção | [Abrir](evidencias-projeto-visual/computador-manutencao.jpg) | [Abrir](evidencias-projeto-visual/tablet-manutencao.jpg) | [Abrir](evidencias-projeto-visual/celular-manutencao.jpg) |
| Capacidade operacional | [Abrir](evidencias-projeto-visual/computador-capacidade.jpg) | [Abrir](evidencias-projeto-visual/tablet-capacidade.jpg) | [Abrir](evidencias-projeto-visual/celular-capacidade.jpg) |
| Cautelas | [Abrir](evidencias-projeto-visual/computador-cautelas.jpg) | [Abrir](evidencias-projeto-visual/tablet-cautelas.jpg) | [Abrir](evidencias-projeto-visual/celular-cautelas.jpg) |
| Acervo técnico | [Abrir](evidencias-projeto-visual/computador-acervo.jpg) | [Abrir](evidencias-projeto-visual/tablet-acervo.jpg) | [Abrir](evidencias-projeto-visual/celular-acervo.jpg) |
| Administração | [Abrir](evidencias-projeto-visual/computador-admin.jpg) | [Abrir](evidencias-projeto-visual/tablet-admin.jpg) | [Abrir](evidencias-projeto-visual/celular-admin.jpg) |

## Aprovação e integração

- Validar hierarquia do painel, densidade das tabelas e navegação por toque.
- Indicar as fotografias institucionais autorizadas para publicação.
- Após aprovação, conectar a composição visual às páginas existentes e utilizar os resultados e estados efetivamente autorizados nas APIs. Validar alertas com links a registros reais e manter a distinção entre condições e origem presumida.
- O formulário de capacidade ilustra a composição. O motor v12 fica preservado e será conectado na fase de integração. O leitor QR e as rotas de documentos permanecem operacionais nas telas atuais.
- O protótipo requer aprovação visual antes de aplicar os estilos às telas em operação. A troca demonstrativa de perfil cobre apenas apresentação. A autorização real continua nos módulos existentes.

## Verificações

Testes Playwright do protótipo nas três larguras cobrem navegação, abertura e recolhimento de menus, filtros da tabela, detalhes, calendário, identificação de motor indisponível e bloqueio visual por perfil. Foi verificada a ausência de transbordamento horizontal da página e de requisições do protótipo ao Supabase. As tabelas usam contêiner próprio para rolagem. Os filtros têm rótulos, a navegação indica o item ativo e há atalho de teclado para o conteúdo. O acesso por tecnologia assistiva em campo será validado na fase de integração.

## Integração do layout aprovado

O painel autenticado e os módulos de materiais, cautelas, manutenção, histórico, acervo, administração, solicitações e identificação passaram a usar a navegação e o cabeçalho aprovados. As telas de entrada e visita pública mantêm a composição própria. O protótipo continua disponível como referência com dados fictícios.

As métricas do painel consultam as RPCs existentes dentro da equipagem autorizada. O contador de cautelas usa os registros retornados pelo histórico, com sinal de limite quando a consulta atinge o máximo da API. Dados inacessíveis ou indisponíveis recebem indicação de restrição ou ausência de resultado, sem serem confundidos com zero. O painel aponta para cautelas, ocorrências, metas, última conferência divergente e solicitações acessíveis ao perfil.

O cadastro e a gestão de materiais mantêm suas regras existentes. Os filtros operam sobre a tabela e o calendário anual e mensal usa programação, metas, execuções e bloqueios existentes. As duas capacidades continuam calculadas pelo Bailey v12, com os resultados apresentados lado a lado. Os arquivos privados do motor, mapa e planilhas precisam ser disponibilizados no servidor autorizado para uso real. Galpões permanecem no fluxo Bailey legado quando disponível. Relatórios existentes continuam no histórico. O QR Code mantém o fluxo de identificação; a captura pela câmera não foi adicionada nesta integração.

Não houve migração de banco, gravação de inventário nem ampliação de permissões para aplicar o layout.

O Painel Geral apresenta as capacidades de referência e imediata por equipagem visível à conta. Os resultados ficam em aberto enquanto não houver cálculo validado. O atalho Capacidade operacional abre uma página própria por equipagem; a Bailey reutiliza o motor v12 protegido. Os demais atalhos de Gestão usam a equipagem operacional autorizada e a página do respectivo módulo.
