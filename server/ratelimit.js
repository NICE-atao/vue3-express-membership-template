/**
 * 限流 / 账号锁定存储层（可插拔）
 *
 * - 默认：进程内存（零依赖，单实例部署足够）
 * - 可选：设置 REDIS_URL 后使用 Redis —— 多实例部署时限流与账号锁定
 *   必须跨进程共享，否则攻击者把流量分散到 N 个实例即可绕过 N 倍配额
 * - 兜底：Redis 连接失败/运行中故障 → 自动回退/放行（fail-open），
 *   限流层自身的故障绝不允许拖垮主业务（宁可暂时不限流，不可拒绝服务）
 *
 * Redis 键设计（均带 TTL，无需手动清理）：
 *   rl:<keyPrefix>:<ip>   限流计数（INCR + PEXPIRE 滑动窗口起点）
 *   lf:c:<email>          登录失败计数
 *   lf:l:<email>          登录锁定标记（存在 = 锁定中）
 */

const LOGIN_MAX_FAILS = 10;
const LOGIN_LOCK_MS = 15 * 60_000;
const LOGIN_FAIL_WINDOW_MS = 15 * 60_000;
const LOGIN_FAILS_MAX_KEYS = 50_000; // 内存版总量上限：超限清空（失败安全 = 暂时解除锁定）

// ---------- 内存实现 ----------
function memoryStore(logger) {
  const buckets = new Map();
  const loginFails = new Map(); // email -> { count, lockedUntil }

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    for (const [k, v] of loginFails) {
      if (v.lockedUntil && v.lockedUntil <= now) loginFails.delete(k);
    }
    if (loginFails.size > LOGIN_FAILS_MAX_KEYS) loginFails.clear();
  }, 60_000);
  sweep.unref?.();

  return {
    kind: "memory",
    close() {
      clearInterval(sweep);
    },
    async hit(key, windowMs, max) {
      const now = Date.now();
      let b = buckets.get(key);
      if (!b || b.resetAt <= now) {
        b = { count: 0, resetAt: now + windowMs };
        buckets.set(key, b);
      }
      b.count++;
      return { allowed: b.count <= max, resetAt: b.resetAt };
    },
    async loginLocked(email) {
      const rec = loginFails.get(email);
      if (!rec) return false;
      if (rec.lockedUntil && rec.lockedUntil > Date.now()) return true;
      if (rec.lockedUntil) loginFails.delete(email); // 锁定已过期
      return false;
    },
    async loginFail(email) {
      const rec = loginFails.get(email) || { count: 0, lockedUntil: 0 };
      rec.count++;
      if (rec.count >= LOGIN_MAX_FAILS) {
        rec.lockedUntil = Date.now() + LOGIN_LOCK_MS;
        rec.count = 0;
      }
      loginFails.set(email, rec);
    },
    async loginReset(email) {
      loginFails.delete(email);
    },
  };
}

// ---------- Redis 实现 ----------
function redisStore(client, logger) {
  return {
    kind: "redis",
    async close() {
      try {
        await client.quit();
      } catch {
        /* ignore */
      }
    },
    async hit(key, windowMs, max) {
      const k = `rl:${key}`;
      const count = await client.incr(k);
      if (count === 1) await client.pexpire(k, windowMs); // 首次命中设置窗口
      const pttl = await client.pttl(k);
      const resetAt = Date.now() + (pttl > 0 ? pttl : windowMs);
      return { allowed: count <= max, resetAt };
    },
    async loginLocked(email) {
      return (await client.exists(`lf:l:${email}`)) === 1;
    },
    async loginFail(email) {
      const ck = `lf:c:${email}`;
      const count = await client.incr(ck);
      if (count === 1) await client.pexpire(ck, LOGIN_FAIL_WINDOW_MS);
      if (count >= LOGIN_MAX_FAILS) {
        await client.set(`lf:l:${email}`, "1", "PX", LOGIN_LOCK_MS);
        await client.del(ck);
      }
    },
    async loginReset(email) {
      await client.del(`lf:c:${email}`, `lf:l:${email}`);
    },
  };
}

/**
 * 按环境变量创建存储。REDIS_URL 未设置 → 内存；
 * 设置了但连不上 → 打印警告并回退内存（服务照常启动）。
 */
export async function createLimiterStore(logger = console) {
  const url = process.env.REDIS_URL;
  if (!url) return memoryStore(logger);

  let Redis;
  try {
    ({ default: Redis } = await import("ioredis"));
  } catch {
    logger.warn("[ratelimit] 已设置 REDIS_URL 但未安装 ioredis，回退到内存限流。安装：cd server && npm i ioredis");
    return memoryStore(logger);
  }

  const client = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 3000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    // 跳过握手后的 INFO 就绪检查：限流场景无需等待 Redis 完成 RDB/AOF 加载，
    // 且存储层本身是 fail-open 设计（Redis 未就绪时放行不影响主业务）
    enableReadyCheck: false,
    retryStrategy: () => null, // 首连失败不自动重试，由调用方决定回退
  });

  // 首连阶段的错误也要接住（否则 ioredis 打印 Unhandled error event）
  let initialWarned = false;
  client.on("error", (e) => {
    if (!initialWarned) {
      initialWarned = true;
      logger.warn(`[ratelimit] Redis 连接错误: ${e.message}`);
    }
  });

  try {
    await client.connect();
    await client.ping();
    logger.log(`[ratelimit] 使用 Redis 共享限流: ${url.replace(/\/\/[^@]*@/, "//***@")}`);
    return redisStore(client, logger);
  } catch (e) {
    try {
      client.disconnect();
    } catch {
      /* ignore */
    }
    logger.warn(
      `[ratelimit] REDIS_URL 连接失败（${e.message}），回退到内存限流。` +
        `注意：内存限流仅对本进程生效，多实例部署请修复 Redis 连接。`
    );
    return memoryStore(logger);
  }
}

export { LOGIN_MAX_FAILS, LOGIN_LOCK_MS };