FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node . .
RUN mkdir -p /app/.data && chown node:node /app/.data
USER node
ENV HOST=0.0.0.0 PORT=3000 TRITHUC_DB=/app/.data/workspace.sqlite
EXPOSE 3000
VOLUME /app/.data
CMD ["node", "dev.mjs"]
