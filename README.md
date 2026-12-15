# 精靈學院 RioLU.443 - 全栈官网（Vue 3 + Vite + Node.js）

参考「精靈學院（RioLU.443）」风格制作的全球网络中继服务官网，包含**营销官网 + 会员中心 + 订单支付**完整功能。

- **前端**：Vue 3 + Vite + vue-router（营销页 + 登录/注册/会员中心）
- **后端**：Node.js + Express + SQLite（用户鉴权 / 套餐 / 订单 / 模拟支付）

## 项目结构

```
默认项目/
├── index.html                 # 前端入口（Vite）
├── package.json               # 前端依赖
├── vite.config.js             # Vite 配置（含 /api 代理到后端）
├── dist/                      # 前端构建产物
│
├── server/                    # ★ 后端 API
│   ├── package.json           # 后端依赖
│   ├── index.js               # Express 服务 + 所有路由
│   ├── db.js                  # SQLite 数据库（内置 node:sqlite）+ 建表 + 种子套餐
│   ├── auth.js                # 密码哈希(scrypt) + JWT + 鉴权中间件
│   ├── ratelimit.js           # ★ 限流/登录锁定存储层（内存默认 / Redis 可插拔，多实例共享）
│   ├── content.js             # ★ 官网内容管理（Hero/FAQ 默认值 + 校验 + 读写）
│   ├── coupons.js             # ★ 优惠券校验 + 抵扣计算
│   ├── referral.js            # ★ 邀请码生成 + 返佣比例计算
│   ├── mailer.js              # ★ 邮件发送（SMTP 可配，未配置时开发模式）
│   └── data.db                # SQLite 数据文件（自动创建）
│
├── tests/                     # ★ 测试套件（详见下方「测试」章节）
│   ├── run-all.mjs            # 功能回归入口（npm test）
│   ├── e2e-core.mjs           # 核心业务端到端
│   ├── e2e-features.mjs       # 功能/安全回归端到端
│   ├── security-audit.mjs     # ★ 深层攻击模拟（npm run test:security）
│   ├── fuzz.mjs               # ★ 模糊测试：随机畸形输入轰炸（npm run test:fuzz）
│   └── redis-store-check.mjs  # ★ Redis 限流存储层验证（npm run test:redis）
│
├── deploy/                    # ★ 多实例部署演练（详见 deploy/DEPLOY.md）
│   ├── DEPLOY.md              # 部署指南（Docker Compose / PM2 两条路线 + HTTPS + 检查清单）
│   ├── docker-compose.yml     # Nginx + API ×N + Redis 编排
│   ├── Dockerfile             # API 镜像（非 root + 健康检查）
│   ├── nginx.conf             # 边缘配置（TLS/静态托管/反代）
│   ├── api-locations.conf     # /api 反代公共片段（边缘限流 + 真实 IP 传递）
│   └── ecosystem.config.cjs   # PM2 多实例配置
│
└── src/                       # ★ 前端源码
    ├── main.js                # 应用入口
    ├── App.vue                # 根组件（router-view + 全局 SVG 渐变）
    ├── style.css              # 全局样式
    ├── api/client.js          # API 请求封装（自动带 token + 角色）
    ├── composables/useAuth.js # 登录状态管理（含角色）
    ├── composables/useSiteContent.js # ★ 站点内容/设置响应式状态（动态官网）
    ├── router/index.js        # 路由 + 守卫（含管理员守卫）
    ├── directives/reveal.js   # 滚动显现指令
    ├── utils/format.js        # 格式化工具（状态/时间/金额）
    ├── data/site.js           # 官网文案数据
    ├── layouts/
    │   └── AdminLayout.vue    # 管理后台布局（侧边栏）
    ├── pages/
    │   ├── HomePage.vue       # 营销首页
    │   ├── LoginPage.vue      # 登录
    │   ├── RegisterPage.vue   # 注册（支持 ?ref= 邀请码）
    │   ├── DashboardPage.vue  # 会员中心（套餐/订单/优惠券/邀请返佣）
    │   ├── TicketsPage.vue    # 我的工单列表
    │   ├── TicketDetailPage.vue # 工单会话
    │   └── admin/             # ★ 管理后台页面
    │       ├── DashboardPage.vue  # 仪表盘
    │       ├── UsersPage.vue      # 用户管理
    │       ├── OrdersPage.vue     # 订单管理
    │       ├── PlansPage.vue      # 套餐管理
    │       ├── CouponsPage.vue    # 优惠券管理
    │       ├── TicketsPage.vue    # 工单管理（列表）
    │       ├── TicketDetailPage.vue # 工单处理（回复/关闭）
    │       ├── CommissionsPage.vue # 返佣记录
    │       ├── LogsPage.vue       # 操作日志（审计）
    │       ├── ExportPage.vue     # 数据导出（CSV）
    │       ├── ContentPage.vue    # 官网内容（Hero/FAQ 编辑）
    │       └── SettingsPage.vue   # 站点设置
    └── components/            # 12 个组件（Navbar/Hero/Stats/.../NoticeBar/Icon）
```

## 快速开始

需要**两个终端**分别启动前后端：

```bash
# 终端 1：启动后端 API（端口 3001）
cd server
npm install        # 首次
npm run dev        # 或 npm start

# 终端 2：启动前端（端口 5173）
npm install        # 首次
npm run dev
```

然后访问 **http://localhost:5173**

> 前端 `/api` 请求会通过 Vite 代理自动转发到后端 `http://localhost:3001`，无需额外配置跨域。
>
> 可选：把根目录 `.env.example` 复制为 `.env` 并按需修改（后端启动脚本会自动加载，不配置也能以开发模式运行）。

## 功能清单

### 营销官网（`/`）
导航栏、Hero 主视觉、数据统计、服务特色、设备支持、流媒体应用、套餐展示、FAQ、CTA、页脚。

### 会员中心
- **`/register`** 注册（邮箱 + **验证码** + 密码，scrypt 加密存储；支持 `?ref=邀请码` 建立邀请关系）
  - 验证码 10 分钟有效、同一邮箱 60 秒冷却、消费型（用后即废）
  - 未配置 SMTP 时进入**开发模式**：验证码直接在页面展示并可一键填入
  - 可用环境变量 `EMAIL_CODE_DISABLED=1` 关闭验证码要求
- **`/login`** 登录（JWT，7 天有效期）
- **`/dashboard`** 会员中心（需登录）：
  - 订阅状态卡片（是否生效、当前套餐、支付时间、**到期时间与剩余天数**，≤7 天黄色预警）
  - 套餐购买（下单 → 模拟支付 → 订阅生效，**续费自动顺延到期时间**），支持**优惠券**抵扣（输入券码实时试算）
  - 订单历史（订单号、套餐、金额、优惠、状态、时间、去支付）
  - **邀请返佣**：专属邀请码 + 邀请链接一键复制、受邀人数、累计佣金、佣金明细
  - **账号安全**：修改密码
- **`/reset`** 忘记密码：邮箱验证码重置
- **`/tickets`** 我的工单（需登录）：提交问题、查看客服回复、追加对话

### 管理后台（`/admin`，需管理员角色）
- **仪表盘**：用户数 / 订单数 / 累计营收 / 近 7 天新增 / 待处理工单 / 最近订单
- **用户管理**：搜索、分页、设为管理员/降权、启用/禁用账号
- **订单管理**：按状态筛选、标记已支付 / 退款 / 取消
- **套餐管理**：新增 / 编辑 / 下架套餐（弹窗表单）
- **优惠券管理**：创建（立减/折扣、门槛、限次、有效期）、停用/启用
- **工单管理**：查看用户工单、回复、关闭/重新打开
- **返佣记录**：全站返佣流水 + 累计发放统计
- **操作日志**：注册/登录、下单支付、后台管理等关键操作的审计记录（按动作/关键词筛选，只增不删）
- **数据导出**：用户/订单/返佣/工单四类数据一键导出 CSV（UTF-8 带 BOM，Excel 直接打开）
- **官网内容**：★ 编辑首页 Hero 文案（标题/副标题/按钮）、FAQ 列表（增删/排序），保存后官网实时生效
- **站点设置**：网站名称（导航栏实时显示）、客服邮箱、站点公告（非空时首页顶部显示公告横幅）
- **权限系统**：admin / user 角色分离，管理员接口二次校验数据库实时角色

> **默认管理员账号**：`admin@example.com` / `admin123456`
> ⚠️ 首次登录后请立即修改密码；生产环境请通过环境变量 `ADMIN_EMAIL` / `ADMIN_PASSWORD` 自定义。

### 路由守卫
- 未登录访问 `/dashboard`、`/admin` → 自动跳转登录页
- 非管理员访问 `/admin` → 自动跳转会员中心
- 已登录访问 `/login`、`/register` → 自动跳转会员中心

## API 接口

### 用户 / 订单（前台）
| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| GET | `/api/health` | 健康检查 | 否 |
| POST | `/api/auth/send-code` | 发送注册验证码 `{email}` | 否 |
| POST | `/api/auth/register` | 注册 `{email, password, code, ref?}` | 否 |
| POST | `/api/auth/login` | 登录 `{email, password}` | 否 |
| POST | `/api/auth/change-password` | 修改密码 `{currentPassword, newPassword}` | 是 |
| POST | `/api/auth/forgot-code` | 发送重置验证码 `{email}`（防枚举：始终返回成功） | 否 |
| POST | `/api/auth/reset-password` | 重置密码 `{email, code, newPassword}` | 否 |
| GET | `/api/auth/me` | 当前用户信息（含角色） | 是 |
| GET | `/api/plans` | 套餐列表 | 否 |
| GET | `/api/settings` | 站点设置 | 否 |
| GET | `/api/content/home` | 官网首页内容（Hero/FAQ，后台可编辑） | 否 |
| POST | `/api/orders` | 创建订单 `{planId, couponCode?}` | 是 |
| GET | `/api/orders/mine` | 我的订单 | 是 |
| POST | `/api/orders/:id/pay` | 支付订单（**模拟**，触发返佣/券次数+1） | 是 |
| POST | `/api/orders/:id/cancel` | 取消订单 | 是 |
| POST | `/api/coupons/check` | 优惠券试算 `{code, planId}` | 是 |
| GET | `/api/referrals/mine` | 我的邀请码/佣金/明细 | 是 |
| GET | `/api/tickets` | 我的工单列表 | 是 |
| POST | `/api/tickets` | 创建工单 `{subject, body}` | 是 |
| GET | `/api/tickets/:id` | 工单详情 + 消息 | 是 |
| POST | `/api/tickets/:id/reply` | 工单回复 | 是 |

### 管理后台（需管理员角色）
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/admin/stats` | 仪表盘统计 |
| GET | `/api/admin/users` | 用户列表（搜索/分页） |
| PATCH | `/api/admin/users/:id` | 修改用户角色/状态 |
| GET | `/api/admin/orders` | 订单列表（筛选/分页） |
| PATCH | `/api/admin/orders/:id` | 修改订单状态 |
| GET | `/api/admin/plans` | 全部套餐 |
| POST | `/api/admin/plans` | 新增套餐 |
| PUT | `/api/admin/plans/:id` | 编辑套餐 |
| DELETE | `/api/admin/plans/:id` | 下架套餐 |
| GET | `/api/admin/settings` | 读取设置 |
| PUT | `/api/admin/settings` | 保存设置 |
| GET | `/api/admin/content/home` | 读取官网内容 |
| PUT | `/api/admin/content/home` | 保存官网内容（Hero/FAQ） |
| GET | `/api/admin/coupons` | 优惠券列表 |
| POST | `/api/admin/coupons` | 创建优惠券 |
| PUT | `/api/admin/coupons/:id` | 编辑优惠券 |
| DELETE | `/api/admin/coupons/:id` | 停用优惠券（软删除） |
| GET | `/api/admin/commissions` | 返佣记录（分页） |
| GET | `/api/admin/tickets` | 工单列表（筛选/分页） |
| GET | `/api/admin/tickets/:id` | 工单详情 + 消息 |
| POST | `/api/admin/tickets/:id/reply` | 客服回复 |
| PATCH | `/api/admin/tickets/:id` | 关闭/重开工单 |
| GET | `/api/admin/audit-logs` | 操作日志（动作/关键词筛选、分页） |
| GET | `/api/admin/export/:type` | 导出 CSV（users / orders / commissions / tickets） |

## 数据库

使用 Node.js 内置的 `node:sqlite`（零外部依赖），数据保存在 `server/data.db`。

**表结构**：
- `users`：id, email, password_hash, created_at
- `plans`：id, name, price, period, desc, features(JSON), featured, badge, active
- `orders`：id, user_id, plan_id, amount, status(pending/paid/cancelled), created_at, paid_at

首次启动会自动创建表并写入 3 个默认套餐。

## 接入真实支付

当前 `POST /api/orders/:id/pay` 是**模拟支付**（直接标记为已支付）。接入真实支付（支付宝/微信/Stripe）时：

1. 在该路由中调用支付平台 API 创建支付单，返回支付参数（二维码/跳转链接）给前端；
2. 实现支付平台的**异步回调（webhook）**接口，确认到账后再执行订单状态更新；
3. 前端 `DashboardPage.vue` 的 `buyPlan` / `payOrder` 改为展示支付二维码或跳转支付页。

需要搜索 `server/index.js` 中标注 `模拟支付` 的注释定位修改点。

## 扩展功能说明

本模板内置的通用业务能力及二次开发入口：

| 功能 | 说明 | 调整方式 |
|------|------|----------|
| 真实支付 | 当前为模拟支付（标记已支付） | `server/index.js` 搜索「模拟支付」注释定位接入点 |
| 优惠券 | 立减/折扣、门槛、限次、有效期 | 后台「优惠券管理」；规则在 `server/coupons.js` |
| 邀请返佣 | 注册绑定邀请关系，订单支付后按比例返佣 | 返佣比例用环境变量 `REFERRAL_RATE`（默认 0.1）；逻辑在 `server/referral.js` |
| 工单客服 | 用户提交工单、客服回复、关闭/重开 | 消息表结构在 `server/db.js`，可按需加附件字段 |
| 官网内容 | Hero/FAQ 后台编辑实时生效 | 新增内容块见 `server/content.js` 头部注释 |

佣金目前仅记账展示（`commissions` 表），如需「余额抵扣购物」或「提现」，可在支付/订单流程中基于该表扩展。

## 生产部署

```bash
# 前端构建
npm run build          # 输出到 dist/

# 后端
cd server && npm start
```

- 前端 `dist/` 可部署到 Nginx / CDN / 静态托管（需配置 history 路由回退到 index.html）
- 后端 `server/` 部署到 Node.js 服务器（PM2 / Docker 等），并设置环境变量 `JWT_SECRET`
- 生产环境务必：配置 HTTPS、替换 `JWT_SECRET`、使用真实数据库（如 PostgreSQL/MySQL）

### 环境变量一览

| 变量 | 作用 | 默认 |
|------|------|------|
| `JWT_SECRET` | JWT 签名密钥 | 开发默认值（生产必改） |
| `PORT` | 后端端口 | 3001 |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | 初始管理员账号 | admin@example.com / admin123456 |
| `CORS_ORIGIN` | 跨域白名单（逗号分隔） | 留空 = 全部放行（仅开发用） |
| `REFERRAL_RATE` | 返佣比例 | 0.1（10%） |
| `EMAIL_CODE_DISABLED` | 设为 1 关闭注册验证码 | 关闭（即需要验证码） |
| `SMTP_HOST` 等 | 邮件发信配置（见 `server/mailer.js` 头部注释） | 未配置 = 开发模式 |

## 安全说明

- 密码使用 scrypt 加盐哈希存储，绝不存明文；支持**修改密码**与**邮箱验证码重置密码**
- JWT 鉴权，token 存于 localStorage；**用户端接口实时查库校验状态**——被禁用的账号立即掉权，无需等 token 过期
- **改密/重置密码后旧 token 全部作废**（token 版本号机制），被盗 token 无法继续使用
- 管理员接口二次校验数据库实时角色，防止越权
- 订单/工单等操作均校验所属用户，防止越权
- **防暴力破解**（多层）：
  - 接口限流：登录/注册/发验证码/改密/券码试算/建工单/**创建订单**等按 IP 限流
  - **账号锁定**：同一账号连续 10 次密码错误 → 临时锁定 15 分钟（防代理池撞库）
  - **验证码防猜**：同一验证码连续错 5 次自动作废
  - **计时均衡**：登录/注册接口对「账号不存在/已存在」与正常路径返回相同耗时，防邮箱枚举侧信道；忘记密码接口对不存在邮箱施加随机延迟混淆
- **IP 获取防伪造**：仅在 `TRUST_PROXY=1`（部署于可信反向代理后）时才信任 `X-Forwarded-For`，否则用 TCP 对端地址——防止伪造 IP 绕过限流
- **限流/锁定存储可插拔**（`server/ratelimit.js`）：默认进程内存；设置 `REDIS_URL` 后切换 Redis 共享计数——多实例部署时配额与账号锁定跨进程一致，攻击者无法靠分散流量绕过；Redis 故障自动回退内存（fail-open，不阻断业务）
- **CSV 导出防公式注入**：以 `= + - @` 开头的单元格自动加单引号前缀，防 Excel DDE 攻击
- 验证码回显（devCode）仅在开发模式生效；生产环境（`NODE_ENV=production`）下未配置 `JWT_SECRET` 或**密钥短于 32 位**（弱密钥可被离线爆破）直接拒绝启动
- 全局兜底限流（300 次/分钟/IP）+ 统一错误处理（不泄露堆栈，4xx 状态码透传）
- 安全响应头（nosniff / X-Frame-Options / Referrer-Policy / CSP `default-src 'none'`）；CORS 默认放行，生产用 `CORS_ORIGIN` 收紧
- **资源耗尽防护**：内存限流桶与登录锁定记录定期清理（防海量假邮箱撑爆内存）；验证码表定期清理已用/过期记录；设置项长度上限 2000 字符；审计日志可选 `AUDIT_RETENTION_DAYS` 保留策略
- ⚠️ 生产环境务必：设置 `NODE_ENV=production`、配置随机 `JWT_SECRET`（≥32 位）、配置 SMTP 发信、启用 HTTPS

## 测试

```bash
# 先启动后端（另开终端）：cd server && npm run dev
npm test        # 依次运行 tests/ 下两个端到端测试套件（49 项断言）
```

测试完全自包含（用户现场注册），覆盖：注册验证码、密码管理、优惠券、邀请返佣、工单、
订阅到期、限流、禁用掉权、操作日志、CSV 导出。需要后端在 `http://localhost:3001` 运行。

### 深层安全审计（攻击模拟）

```bash
npm run test:security   # 82 项主动攻击模拟、4 批次（建议重启后端后运行，限流桶需干净）
```

以攻击者视角对运行中的服务发起真实攻击并验证防御，覆盖：

| 批次 | 类别 | 攻击手段 |
|------|------|---------|
| A–D | JWT 伪造 | alg=none 降级、错误密钥签名、篡改 payload 提权、默认密钥伪造、生产无密钥/弱密钥拒启 |
| E–H | 注入与越权 | SQLi（登录/搜索/券码）、XSS 存储回显、路径穿越、空字节注入、跨用户工单/订单/支付 IDOR、普通用户访问管理接口、批量赋值提权（role/id 注入） |
| I–K | 业务逻辑与限流 | 优惠券 max_uses 绕过（创建-支付窗口）、停用券继续抵扣、邮箱大小写变体刷号、同订单并发支付、限量券并发抵扣、伪造 X-Forwarded-For 绕过限流 |
| L–S | 侧信道/污染/耗尽 | 注册接口计时侧信道（邮箱枚举）、登录 timing 侧信道、原型污染载荷、超深嵌套 JSON、HTTP 参数污染、设置项超长值、CSP 头、生产弱密钥拒启 |

另含静态检查：git 历史密钥扫描、依赖漏洞库（OSV）核对。

### 模糊测试（随机畸形输入轰炸）

```bash
npm run test:fuzz       # 默认 1500 请求 / 并发 8
FUZZ_REQUESTS=5000 FUZZ_CONCURRENCY=16 npm run test:fuzz   # 加大剂量
```

与定向攻击模拟不同，这是「无差别乱打」：随机字段类型、畸形 JSON、超长/特殊字符、
随机路径参数、随机认证头，验证服务在任意输入下**不崩溃、不挂起、不返回 5xx**。
自带隔离环境（独立端口 + 独立数据库 + 放宽限流），不干扰开发服务器，结束后自动清理。
曾借此发现并修复：空 body/数组 body 下单 500、数字密码绕过长度校验致 scrypt 崩溃、
套餐/优惠券字段未类型转换入库等问题（统一 `asStr/asInt/asFiniteNum` 入参加固）。

### Redis 限流存储层验证

```bash
npm run test:redis      # 10 项断言，内置 RESP mock，无需真实 Redis
```

验证限流/登录锁定存储层在 Redis 与内存两种实现下的语义一致，以及
「REDIS_URL 不可达时自动回退内存、服务照常启动」的 fail-open 兜底。

## 部署

生产级**多实例**部署（Nginx TLS/边缘限流 → API ×N → SQLite WAL 共享库 + Redis 共享限流）
的完整演练指南见 **[deploy/DEPLOY.md](deploy/DEPLOY.md)**，含：

- Docker Compose（推荐）与 PM2 裸机两条路线
- HTTPS 证书配置（Let's Encrypt / 自签）
- 多实例下限流为何必须走 Redis、SQLite WAL 的适用边界
- 上线安全检查清单与数据备份方法

```bash
# 快速演练（Docker）
cd deploy && cp ../.env.example .env   # 填写 JWT_SECRET(≥32位)/ADMIN_PASSWORD
docker compose up -d --build --scale api=3
```