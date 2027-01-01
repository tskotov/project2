# Game server + built page in one small image. Build: docker build -t square-go .
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Page (with typecheck) and the server compiled to plain JavaScript
RUN npm run build && npm run build:server

FROM node:22-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    MAPS_DIR=/app/maps \
    STATIC_DIR=/app/dist
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY maps ./maps
USER node
EXPOSE 8080
CMD ["node", "dist-server/index.js"]
