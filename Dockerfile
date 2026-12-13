FROM node:22-bookworm-slim

ENV NODE_ENV=production
ENV PORT=8080
ENV HOME=/tmp

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     libreoffice-writer libreoffice-calc libreoffice-impress \
     fonts-liberation fonts-noto-core \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts
COPY server ./server

USER node
EXPOSE 8080
CMD ["node","server/index.js"]
