/**
 * PM2 多实例配置（非 Docker 部署路线，与 docker-compose 二选一）
 *
 * 使用步骤：
 *   1. 构建前端：npm run build（用任意静态服务器/Nginx 托管 dist/）
 *   2. 准备环境变量（PM2 不会自动读 .env，需先注入 shell 环境）：
 *      - Linux:   set -a; source .env; set +a; pm2 start deploy/ecosystem.config.cjs
 *      - Windows: Get-Content .env | ForEach-Object {
 *                   if ($_ -match '^\s*([^#=#]+?)\s*=\s*(.*)\s*$') {
 *                     [Environment]::SetEnvironmentVariable($matches[1], $matches[2])
 *                   } }; pm2 start deploy/ecosystem.config.cjs
 *      必填：JWT_SECRET（≥32 位）/ ADMIN_PASSWORD；多实例必填：REDIS_URL
 *   3. 持久化：pm2 save && pm2 startup
 *
 * 多实例说明：
 *   - instances=4：4 个工作进程共享 3001 端口（cluster 模式）
 *   - 限流/登录锁定必须走 Redis（REDIS_URL），否则各进程独立计数 = 配额 ×N
 *   - SQLite 已启用 WAL + busy_timeout，多进程共享单文件安全（中小流量）
 */
module.exports = {
  apps: [
    {
      name: "jingling-api",
      cwd: __dirname + "/../server",
      script: "index.js",
      node_args: "--no-warnings",
      instances: 4, // 按 CPU 核数调整
      exec_mode: "cluster", // cluster：多进程共享端口
      env: {
        NODE_ENV: "production",
        PORT: 3001,
        TRUST_PROXY: "1", // 前面有 Nginx 反代时信任 X-Forwarded-For
        // JWT_SECRET / ADMIN_PASSWORD / REDIS_URL / SMTP_* 等
        // 由 shell 环境注入（见上方步骤 2），不要写死在本文件
      },
      max_memory_restart: "300M", // 内存兜底（应用层已有 Map 清理，这里是双保险）
    },
  ],
};