# Implantação protegida e tratamento da exposição

## Execução

Use Node 22, host autorizado, proxy HTTPS e diretório privado fora da raiz servida. Configure `CEP_SUPABASE_URL` com a origem HTTPS, `CEP_SUPABASE_PUBLISHABLE_KEY` com a chave publicável, `CEP_PRIVATE_DIR` e `CEP_LOG_REQUESTS=1` no ambiente do serviço. Restrinja a leitura do diretório à identidade do serviço. Configure as origens e redirecionamentos permitidos no Supabase e faça o proxy encaminhar o cabeçalho Authorization. Preserve Cache-Control no proxy e remova cabeçalhos de credenciais dos logs.

```bash
npm ci --omit=dev
HOST=127.0.0.1 PORT=4173 node server.mjs
curl --fail http://127.0.0.1:4173/saude

docker build -t cep-tubarao:PILOTO .
docker run -d --name cep-piloto --read-only --restart unless-stopped \
  --env-file /caminho-privado/cep.env -e CEP_PRIVATE_DIR=/dados-cep \
  --mount type=bind,source=/caminho-privado/arquivos,target=/dados-cep,readonly \
  -p 127.0.0.1:4173:3000 cep-tubarao:PILOTO
docker logs --since 10m cep-piloto
```

Monte a subpasta `validacao-missao05` com os dois XLSX entregues no diretório privado. Na interface, a seção **Validação privada do piloto Bailey** do painel do Administrador Geral disponibiliza os arquivos após o servidor verificar a sessão ativa. Sob contêiner, conceda leitura ao UID do serviço por permissão restrita ou ACL. O bind local deve ficar atrás do proxy HTTPS. Monitore 5xx e verifique externamente saúde, TLS, sessão, downloads e revogação. O endpoint de saúde mede apenas o processo.

Antes da atualização, fixe a imagem e o SHA ativos e faça backup privado do banco mais objetos e arquivos, com manifesto e SHA-256. Use backup gerenciado quando contratado ou `pg_dump --format=custom --file=/destino-privado/cep.dump "$CEP_DATABASE_URL"` executado por administrador com URL injetada de forma privada. Preserve objetos dos buckets com ferramenta autorizada à parte. Valide o dump com `pg_restore --list /destino-privado/cep.dump` e restaure em alvo isolado e descartável com `pg_restore --exit-on-error --dbname="$CEP_RESTORE_URL" /destino-privado/cep.dump`. Verifique integridade, anexos e login no ambiente isolado antes de aprovar a estratégia. Para reversão da aplicação, reimplante a imagem anterior fixada, após conferir compatibilidade com as migrações. Reversão de banco exige janela, plano de recuperação e autorização administrativa.

| Alternativa | Custo mensal estimado | Segurança, persistência e manutenção |
| --- | --- | --- |
| Infraestrutura institucional disponível | Incremental a confirmar com TI, sem assinatura externa quando já houver capacidade | Controle de rede e retenção, disco/backup sob TI. Migração com imagem e diretório privado. |
| Render pago | Entrada Starter como referência de US$ 7/mês na consulta comercial, disco e banco à parte. Confirmar cotação. | HTTPS gerenciado. Arquivos privados precisam de volume ou armazenamento privado, backup independente. Baixa manutenção do processo. |
| Cloud Run | Variável por requisição, CPU, RAM, saída e armazenamento. Pode ficar na franquia com tráfego baixo, sujeito a cotação e regras de faturamento. | HTTPS gerenciado, filesystem efêmero. Exige armazenamento privado externo e identidade do serviço. A imagem permanece portável. |

Fontes comerciais para confirmação antes de contratação. [Render](https://render.com/pricing) · [Cloud Run](https://cloud.google.com/run/pricing)

## Exposição anterior

1. Copiar os arquivos legítimos para destino privado autorizado, com dono e permissão registrados. Verificar tamanho, SHA-256 e restauração de amostra. Registrar o inventário detalhado somente em ambiente privado.
2. Cruzar o histórico Git e os artefatos do Pages, registrando por arquivo SHA do blob, versões, caminhos históricos e domínios públicos. Incluir planilhas, ativos legados e documentos associados.
3. Com autorização, retirar o Pages e rever aliases e DNS. Confirmar pela interface do GitHub qual configuração e fonte estão ativas.
4. Avaliar tornar o repositório privado, incluindo impacto em permissões, forks, cache e CI. Caso se decida reescrever histórico, congelar alterações, arquivar cópia restrita, verificar todas as referências e coordenar com administradores e colaboradores. Solicitar remoção assistida de caches ao provedor quando aplicável.
5. Verificar externamente status dos caminhos e domínios, referências Git, forks, artefatos e buscadores. Clones, downloads e caches externos podem persistir. Registrar o risco residual e conduzir a liberação em endereço protegido após aceite.

## Sequência do piloto

Validar HTTPS, servidor, backups e conta administrativa. Conferir a fonte e assinatura do lote privado. Validar a prévia, atribuições de modelo e localização, e o mapa v12. Obter aprovação do lote antes da gravação. Após a importação autorizada, conferir saldos e origem presumida, comparar os dois resultados de capacidade com a planilha de referência, cadastrar militares e conceder papéis nominais. Fazer teste operacional restrito, revisar divergências e obter aceite antes de expandir às demais equipagens.
