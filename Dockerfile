FROM node:22-bookworm-slim
WORKDIR /app

COPY --chown=node:node package.json package-lock.json ./
RUN --mount=type=secret,id=cep_npm_ca \
    if [ -f /run/secrets/cep_npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/cep_npm_ca; fi; \
    npm ci --omit=dev --no-audit --no-fund

COPY --chown=node:node *.html *.js *.css server.mjs ./
COPY --chown=node:node manutencao/*.mjs ./manutencao/
COPY --chown=node:node docs/prototipo-visual/ ./docs/prototipo-visual/
COPY --chown=node:node assets/acervo-cep/ ./assets/acervo-cep/
ENV HOST=0.0.0.0 PORT=10000
USER node
EXPOSE 10000
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s \
  CMD node -e 'fetch("http://127.0.0.1:"+(process.env.PORT||10000)+"/saude").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))'
CMD ["node", "server.mjs"]
