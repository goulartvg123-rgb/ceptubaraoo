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
