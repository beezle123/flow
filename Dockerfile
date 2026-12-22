FROM node:22-alpine
WORKDIR /app
COPY index.html styles.css manifest.webmanifest icon.svg apple-touch-icon.png server.js ./
COPY js ./js
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
CMD ["node", "server.js"]
