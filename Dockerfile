# 종로 야장 월드 - Docker 이미지
# 빌드:  docker build -t jongno-yajang-world .
# 실행:  docker run -d -p 3000:3000 --env-file .env --name jyw jongno-yajang-world

# 1단계: 프론트엔드 빌드
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install --include=dev
COPY . .
RUN npm run build

# 2단계: 실행 이미지 (운영 의존성만)
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "server/index.js"]
