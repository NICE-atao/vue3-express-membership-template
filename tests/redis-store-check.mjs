/**
 * Redis 限流存储层验证（tests/redis-store-check.mjs）
 *
 * 本机没有 Redis 也能验证 Redis 路径：内置一个最小 RESP 协议 mock 服务器，
 * 实现 ratelimit.js 用到的全部命令（INCR/PEXPIRE/PTTL/EXISTS/SET PX/DEL/PING/INFO）。
 *
 * 验证项：
 *   1. REDIS_URL 指向可用服务 → createLimiterStore 返回 redis 存储
 *   2. hit() 限流语义：窗口内超 max 被拒，窗口过期后重置
 *   3. loginFail/loginLocked/loginReset：10 次失败触发锁定，重置后解锁
 *   4. REDIS_URL 指向不可达地址 → 自动回退 memory 存储（服务可启动）
 *
 * 用法：npm run test:redis
 */
import net from "node:net";
import { pathToFileURL } from "node:url";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RATELIMIT_MOD = pathToFileURL(path.join(__dirname, "..", "server", "ratelimit.js")).href;

let pass = 0;
let fail = 0;
const ok = (name, cond, detail = "") => {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}${detail ? "  [" + detail + "]" : ""}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${detail ? "  [" + detail + "]" : ""}`);
    process.exitCode = 1;
  }
};

// ---------- 最小 RESP mock 服务器 ----------
function startMockRedis() {
  /** @type {Map<string, {value: string, expireAt: number | null}>} */
  const store = new Map();
  const now = () => Date.now();
  const live = (k) => {
    const e = store.get(k);
    if (!e) return null;
    if (e.expireAt !== null && e.expireAt <= now()) {
      store.delete(k);
      return null;
    }
    return e;
  };

  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);

    // 解析一条 RESP 命令（数组 of bulk strings）；不完整返回 null
    function parseCommand() {
      if (buf.length < 6 || buf[0] !== 0x2a) return null; // '*'
      let pos = 0;
      const readLine = (p) => {
        const idx = buf.indexOf("\r\n", p, "latin1");
        return idx === -1 ? null : buf.slice(p, idx).toString("latin1");
      };
      // 数组头
      let line = readLine(pos);
      if (line === null) return null;
      const count = parseInt(line.slice(1), 10);
      pos += line.length + 2;
      const args = [];
      for (let i = 0; i < count; i++) {
        const h = readLine(pos); // $len
        if (h === null) return null;
        const len = parseInt(h.slice(1), 10);
        pos += h.length + 2;
        if (buf.length < pos + len + 2) return null;
        args.push(buf.slice(pos, pos + len).toString("utf8"));
        pos += len + 2;
      }
      buf = buf.slice(pos);
      return args;
    }

    const reply = (s) => sock.write(s);

    function exec(args) {
      const [cmd, ...rest] = args;
      const c = cmd.toUpperCase();
      switch (c) {
        case "HELLO": {
          // ioredis v5 连接时发送 "HELLO 3" 协商 RESP3 协议。
          // 必须回 RESP3 map 类型（%前缀），否则握手卡死。
          // 后续回复仍可用 :/$/+ 格式（两种协议下解析一致）。
          const pairs = [
            ["server", "redis"],
            ["version", "7.0.0-mock"],
            ["proto", ":3"],
            ["id", ":42"],
            ["mode", "standalone"],
          ];
          let out = "%" + pairs.length + "\r\n";
          for (const [k, v] of pairs) {
            if (v.startsWith(":")) out += `$${k.length}\r\n${k}\r\n${v}\r\n`;
            else out += `$${k.length}\r\n${k}\r\n$${v.length}\r\n${v}\r\n`;
          }
          return reply(out);
        }
        case "PING":
          return reply("+PONG\r\n");
        case "INFO":
          return reply(
            "$" +
              Buffer.byteLength("# Server\r\nredis_version:7.0.0-mock\r\n") +
              "\r\n# Server\r\nredis_version:7.0.0-mock\r\n"
          );
        case "AUTH":
        case "SELECT":
        case "CLIENT":
          return reply("+OK\r\n");
        case "QUIT":
          reply("+OK\r\n");
          return sock.end();
        case "INCR": {
          const k = rest[0];
          const e = live(k);
          const cur = e ? parseInt(e.value, 10) : 0;
          if (Number.isNaN(cur)) return reply("-ERR value is not an integer\r\n");
          const next = cur + 1;
          store.set(k, { value: String(next), expireAt: e ? e.expireAt : null });
          return reply(":" + next + "\r\n");
        }
        case "PEXPIRE": {
          const k = rest[0];
          const e = live(k);
          if (!e) return reply(":0\r\n");
          e.expireAt = now() + parseInt(rest[1], 10);
          return reply(":1\r\n");
        }
        case "PTTL": {
          const e = live(rest[0]);
          if (!e) return reply(":-2\r\n");
          if (e.expireAt === null) return reply(":-1\r\n");
          return reply(":" + (e.expireAt - now()) + "\r\n");
        }
        case "EXISTS": {
          let n = 0;
          for (const k of rest) if (live(k)) n++;
          return reply(":" + n + "\r\n");
        }
        case "SET": {
          const k = rest[0];
          let expireAt = null;
          for (let i = 1; i < rest.length - 1; i++) {
            if (rest[i].toUpperCase() === "PX") expireAt = now() + parseInt(rest[i + 1], 10);
          }
          store.set(k, { value: rest[1], expireAt });
          return reply("+OK\r\n");
        }
        case "DEL": {
          let n = 0;
          for (const k of rest) if (store.delete(k)) n++;
          return reply(":" + n + "\r\n");
        }
        default:
          return reply("+OK\r\n");
      }
    }

    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      let args;
      while ((args = parseCommand())) exec(args);
    });
    sock.on("error", () => {});
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

// ---------- 主流程 ----------
const captured = { warn: [], log: [] };
const logger = {
  warn: (m) => captured.warn.push(String(m)),
  log: (m) => captured.log.push(String(m)),
  error: (m) => captured.warn.push(String(m)),
};

const { server: mock, port } = await startMockRedis();
console.log(`[mock-redis] 已启动: 127.0.0.1:${port}\n`);

const { createLimiterStore } = await import(RATELIMIT_MOD);

// --- 1. Redis 路径 ---
process.env.REDIS_URL = `redis://127.0.0.1:${port}`;
const redisStore = await createLimiterStore(logger);
ok("1. REDIS_URL 可用时返回 redis 存储", redisStore.kind === "redis", `kind=${redisStore.kind}`);

// --- 2. hit() 限流语义 ---
const WINDOW = 500;
const MAX = 3;
const results = [];
for (let i = 0; i < 5; i++) results.push((await redisStore.hit("test:key", WINDOW, MAX)).allowed);
ok(
  "2. 窗口内第 4 次起被限流",
  JSON.stringify(results) === JSON.stringify([true, true, true, false, false]),
  results.map((r) => (r ? "Y" : "N")).join("")
);
await new Promise((r) => setTimeout(r, WINDOW + 150));
const afterExpiry = await redisStore.hit("test:key", WINDOW, MAX);
ok("3. 窗口过期后计数重置", afterExpiry.allowed === true);

// --- 3. 登录锁定语义 ---
const email = "lock@test.com";
ok("4. 初始未锁定", (await redisStore.loginLocked(email)) === false);
for (let i = 0; i < 10; i++) await redisStore.loginFail(email);
ok("5. 失败 10 次后触发锁定", (await redisStore.loginLocked(email)) === true);
await redisStore.loginReset(email);
ok("6. 登录成功后解锁", (await redisStore.loginLocked(email)) === false);

await redisStore.close();

// --- 4. Redis 不可达 → 回退内存 ---
captured.warn.length = 0;
process.env.REDIS_URL = "redis://127.0.0.1:1"; // 端口 1 必拒绝连接
const fallback = await createLimiterStore(logger);
ok(
  "7. Redis 不可达时回退 memory 存储",
  fallback.kind === "memory",
  `kind=${fallback.kind}`
);
ok(
  "8. 回退时输出警告日志",
  captured.warn.some((w) => w.includes("回退") || w.includes("失败")),
  captured.warn[0]?.slice(0, 60) || "(无)"
);
// 回退后的存储仍可用
const fbHit = await fallback.hit("fb", 1000, 1);
const fbHit2 = await fallback.hit("fb", 1000, 1);
ok("9. 回退存储限流可用", fbHit.allowed === true && fbHit2.allowed === false);
await fallback.close();

// --- 5. 未设置 REDIS_URL → 默认内存 ---
delete process.env.REDIS_URL;
const mem = await createLimiterStore(logger);
ok("10. 未配置 REDIS_URL 默认 memory", mem.kind === "memory");
await mem.close();

mock.close();
console.log(`\nPASS: ${pass}  FAIL: ${fail}`);
if (fail === 0) console.log("=== Redis 存储层验证全部通过 ===");
process.exit(fail === 0 ? 0 : 1);