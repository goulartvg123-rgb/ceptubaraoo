# Homologação integrada — CEP Tubarão

## Ambientes
- Código: branch `homologacao-integrada` para alterações e testes; `main` permanece como versão publicada.
- Banco: o projeto Supabase existente `gestao-equipagens-dev` ainda NÃO é considerado isolado de produção. Não executar testes destrutivos nem criar contas fictícias nele até confirmar separação de dados e autenticação.
- Credenciais: nunca colocar senhas, tokens privados ou chaves service-role no GitHub.

## Critérios de aceite
1. Visitante acessa apenas conteúdo público.
2. Usuário autenticado chega à página principal; menu Administração só aparece se autorizado pelo servidor.
3. Administrador Geral consulta usuários/equipagens e designa administradores.
4. Administrador de equipagem aprova/recusa solicitações apenas da equipagem sob sua responsabilidade.
5. Operador acessa somente operações autorizadas.
6. Ações administrativas deixam registro auditável.
7. Calculadora Bailey preserva comportamento anterior.
8. Sessão expirada e acessos indevidos falham de modo seguro.

## Ciclo de validação
Implementar em branch → testar funções e permissões → testar navegação autenticada com contas de homologação → corrigir falhas → repetir → revisar → publicar após homologação.

## Pendências para execução
- Criar projeto Supabase de homologação separado ou demonstrar isolamento equivalente.
- Preparar dados fictícios e contas de teste sem reutilizar senha pessoal.
- Configurar execução automatizada do navegador e evidências de testes.
- Verificar os fluxos completos antes do merge.
