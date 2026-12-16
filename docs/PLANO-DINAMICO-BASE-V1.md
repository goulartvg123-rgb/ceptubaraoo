# Plano Dinâmico de Manutenção V1.0

A base de lançamentos de rotina cobre Bailey e Portada Leve. Ela reutiliza equipagens, componentes e permissões existentes. O lançamento registra a data de execução e o responsável autenticado, sem exigir vínculo a um cadastro nominal de equipe.

A RPC `registrar_rotina_plano_dinamico` registra inspeções e intervenções de rotina. Cada correção cria uma revisão vinculada ao lançamento anterior. O operador pode corrigir a própria cadeia e o administrador da equipagem pode corrigir cadeias do seu escopo. Repetir o mesmo identificador com os mesmos dados devolve o registro original. Uma tentativa de corrigir uma revisão que já foi substituída exige atualizar a referência antes de reenviar.

A tabela fica no esquema privado, com RLS e acesso de cliente apenas pela RPC. A rotina reutiliza a trava de equipagem para verificar novamente a autorização após aguardar gravações concorrentes. O cenário SQL exercita a autorização, a preservação do original, o reenvio e a rejeição de revisão desatualizada. A migração e o cenário passaram em PostgreSQL local com PGlite e um esquema mínimo compatível. Ainda falta testar no esquema completo de um ambiente isolado e executar operações concorrentes em sessões independentes.

## Limites desta etapa

A base ainda não está conectada à interface nem aos módulos de carga, cautela, evidências e cálculo. Ela registra a quantidade submetida, sem lançar recuperação, alteração impeditiva, inservibilidade ou movimento de estoque. Os efeitos sobre metas e saldos serão homologados com o motor e as integrações. O teste local cobre partes de T12, T13, T14, T16, T18 e T19. A rejeição de uma revisão desatualizada não substitui o cenário concorrente T24.

A próxima entrega deve calcular as metas e os saldos por componente, periodicidade e exercício. A redistribuição que depende de limiar, arredondamento ou mês corrente, bem como o tratamento de exercício encerrado, continua pendente de definição.
