# API 服务镜像（构建上下文 = server/ 目录，见 docker-compose.yml）
# 本地演练/生产通用；多实例共享数据卷与 Redis（见 DEPLOY.md）
FROM node:24-alpine

WORKDIR /app

# 先装生产依赖（利用 Docker 层缓存：代码变更不重装依赖）
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

ENV NODE_ENV=production \
    PORT=3001

EXPOSE 3001

# 安全：以非 root 用户运行（镜像内置 node 用户）
USER node

# 健康检查：用 node 自带 fetch 探测（alpine 无 curl/wget）
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--no-warnings", "index.js"]