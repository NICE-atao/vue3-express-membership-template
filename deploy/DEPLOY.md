# 多实例部署演练指南

本文档演示如何把模板部署为**生产级多实例架构**：Nginx（TLS/边缘限流）→ API ×N → SQLite（WAL 共享库）+ Redis（共享限流/锁定）。

两条路线二选一：**Docker Compose**（推荐，环境一致性好）或 **PM2**（裸机/已有 Node 环境）。

---

## 0. 架构总览

```
                        ┌────────────────────────────────────┐
  用户 ──HTTPS──▶ Nginx │ :80/:443  TLS 终结 + 边缘限流        │
                        │  /        → dist/ 静态前端           │
                        │  /api/    → 反向代理（X-Forwarded-*）│
                        └───────────────┬────────────────────┘
                                        │ http://api:3001
                     ┌──────────────────┼──────────────────┐
                     ▼                  ▼                  ▼
                ┌─────────┐       ┌─────────┐       ┌─────────┐
                │ api ×1  │       │ api ×2  │       │ api ×N  │  cluster/多副本
                └────┬────┘       └────┬────┘       └────┬────┘
                     │  共享 SQLite（WAL + busy_timeout）│
                     │◀────────────────┴────────────────▶│
                     │  共享 Redis（限流/登录锁定/配额）    │
                     └────────────▶ redis:6379 ◀─────────┘
```

**为什么多实例必须配 Redis？**
模板默认用进程内存做限流与登录锁定。单进程没问题；多进程时每个进程独立计数，
攻击者把请求分散到 N 个实例即可绕过 N 倍配额，撞库锁定也会失效。
设置 `REDIS_URL` 后计数/锁定全部走 Redis，跨进程一致。
Redis 连不上时自动回退内存并打印警告（fail-open，不阻断服务）。

---

## 1. 通用准备（两条路线都要做）

### 1.1 生成强密钥

```bash
# JWT_SECRET：必须 ≥32 位（生产环境短于 32 位服务会拒绝启动）
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 1.2 准备 .env（项目根目录）

```ini
NODE_ENV=production
JWT_SECRET=<上一步生成的 96 位 hex>
ADMIN_EMAIL=admin@your-domain.com
ADMIN_PASSWORD=<强密码，不要用默认值>
CORS_ORIGIN=https://your-domain.com
TRUST_PROXY=1
REDIS_URL=redis://127.0.0.1:6379        # PM2 路线；Compose 路线由编排注入
AUDIT_RETENTION_DAYS=90
# SMTP（可选，但生产强烈建议配置：否则找回密码不可用）
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=465
SMTP_USER=noreply@your-domain.com
SMTP_PASS=<SMTP 密码>
```

### 1.3 构建前端

```bash
npm install
npm run build        # 生成 dist/
```

---

## 2. 路线 A：Docker Compose（推荐）

### 2.1 启动

```bash
cd deploy
# .env 在上一级目录；Compose 会自动读取 deploy/.env 或项目根 .env？
# —— 不会。Compose 只读「compose 文件所在目录」的 .env，所以：
cp ../.env .env        # 或手动在 deploy/.env 写 JWT_SECRET / ADMIN_PASSWORD

docker compose up -d --build          # 单实例
docker compose up -d --build --scale api=3   # 演练：3 个 API 实例
```

### 2.2 验证多实例

```bash
docker compose ps                       # api 应有 3 个副本且 healthy
docker compose logs api --tail 20       # 每个实例应打印「使用 Redis 共享限流」
curl http://localhost/api/health        # 经 Nginx 代理的健康检查
```

**验证限流跨实例生效**（演练核心）：对同一 IP 连续打登录接口，
无论请求被 Nginx 轮询到哪个实例，超过配额即 429——说明计数走了共享 Redis。

### 2.3 配置 HTTPS 证书

**方式一：Let's Encrypt（生产，需域名解析到服务器）**

```bash
# 首次：先用 certbot 签发（standalone 模式临时占用 80）
docker run --rm -p 80:80 -v certbot-certs:/etc/letsencrypt \
  certbot/certbot certonly --standalone -d your-domain.com \
  --agree-tos -m you@your-domain.com --non-interactive

# 证书落到 deploy/certs/（Compose 已挂载该目录）
mkdir -p certs
docker run --rm -v certbot-certs:/etc/letsencrypt -v "${PWD}/certs:/out" alpine \
  cp /etc/letsencrypt/live/your-domain.com/fullchain.pem /out/fullchain.pem
docker run --rm -v certbot-certs:/etc/letsencrypt -v "${PWD}/certs:/out" alpine \
  cp /etc/letsencrypt/live/your-domain.com/privkey.pem /out/privkey.pem
```

然后编辑 `deploy/nginx.conf`：取消 443 server 块注释、改 `server_name`，
`docker compose restart nginx`。建议再加 certbot 自动续期（cron 或容器）。

**方式二：自签证书（本地演练/内网）**

```bash
mkdir -p certs
openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
  -keyout certs/privkey.pem -out certs/fullchain.pem \
  -subj "/CN=localhost"
```

（浏览器会提示不受信任，属预期；生产必须用受信任证书。）

### 2.4 数据备份

```bash
# SQLite 在线备份（WAL 模式下安全）
docker run --rm -v jingling_api-data:/data -v "${PWD}/backup:/out" alpine \
  cp /data/data.db /out/data-$(date +%F).db
```

建议每日 cron + 异地存储。Redis 数据（限流计数）丢了无妨，无需备份。

---

## 3. 路线 B：PM2（裸机/已有 Node 环境）

```bash
# 1. 安装 Redis（以 Ubuntu 为例）
sudo apt-get install -y redis-server && sudo systemctl enable redis-server

# 2. 构建前端并用 Nginx 托管 dist/（配置参照 deploy/nginx.conf，
#    把 proxy_pass 改为 http://127.0.0.1:3001，server_name 改为你的域名）

# 3. 注入环境变量并启动（见 ecosystem.config.cjs 顶部说明）
set -a; source .env; set +a
pm2 start deploy/ecosystem.config.cjs   # 默认 4 实例 cluster
pm2 save && pm2 startup                 # 开机自启

# 4. 验证
pm2 ls                    # 4 个 jingling-api 进程 online
pm2 logs jingling-api     # 每进程应打印「使用 Redis 共享限流」
```

滚动更新：

```bash
git pull && npm install && npm run build
pm2 restart jingling-api --update-env   # cluster 模式逐进程重启，不中断服务
```

---

## 4. 上线检查清单

- [ ] `NODE_ENV=production`（验证码不回显；无 JWT_SECRET 或 <32 位拒绝启动）
- [ ] `JWT_SECRET` ≥32 位随机字符串，且**未**提交进 git
- [ ] `ADMIN_PASSWORD` 已改强密码（或登录后立即在后台修改）
- [ ] `TRUST_PROXY=1` 且服务确实位于 Nginx 之后（直接暴露公网时切勿开启，否则可伪造 XFF 绕限流）
- [ ] `CORS_ORIGIN` 收紧为实际域名
- [ ] SMTP 已配置并实测找回密码全流程
- [ ] HTTPS 证书有效 + HSTS 开启
- [ ] 多实例时 `REDIS_URL` 已配置且日志显示「使用 Redis 共享限流」
- [ ] `AUDIT_RETENTION_DAYS` 按合规要求设置（防磁盘写满）
- [ ] 数据库备份 cron 已配置并**演练过恢复**
- [ ] 跑一遍测试确认环境无回归：`npm test && npm run test:security`

---

## 5. 已知边界与演进方向

| 项 | 现状 | 更大规模时 |
|----|------|-----------|
| 数据库 | SQLite（WAL + busy_timeout，单机多进程安全） | 高并发/多机 → 迁移 PostgreSQL（模板 SQL 均为标准语法，迁移成本低） |
| 会话 | 无状态 JWT + token_version（改密即全失效） | 已满足多实例，无需粘滞会话 |
| 文件/日志 | 控制台 + SQLite | 接集中式日志（PM2 logrotate / Docker logging driver） |
| 支付 | 模拟支付（搜索「模拟支付」接入点） | 接入真实支付后记得校验回调签名 |
| 限流存储 | Redis INCR 固定窗口 | 需要精确滑动窗口 → Redis Lua 脚本或 express-rate-limit + rate-limit-redis |

> SQLite 多实例的适用边界：单台机器、多个 Node 进程、中小流量（数千 QPS 以下读写混合）。
> 跨机器共享 SQLite 文件（NFS 等）**不可行**——那种场景请直接上 PostgreSQL。