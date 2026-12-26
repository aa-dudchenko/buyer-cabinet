import { BlockList, isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import * as v from 'valibot';

const integer = (fallback: number, min: number, max: number) =>
  v.pipe(v.optional(v.pipe(v.string(), v.regex(/^\d+$/)), String(fallback)), v.transform(Number), v.minValue(min), v.maxValue(max));

const postgresUrl = v.pipe(
  v.string(),
  v.check((s) => /^postgres(ql)?:\/\//.test(s) && URL.canParse(s)),
);

const origin = v.pipe(
  v.string(),
  v.check((s) => URL.canParse(s) && /^https?:$/.test(new URL(s).protocol) && new URL(s).origin === s),
);

function isAddressOrSubnet(value: string): boolean {
  const [address = '', prefix, ...rest] = value.split('/');
  const family = isIP(address);
  if (family === 0 || rest.length > 0) return false;
  if (prefix === undefined) return true;
  if (!/^\d+$/.test(prefix)) return false;
  try {
    new BlockList().addSubnet(address, Number(prefix), family === 6 ? 'ipv6' : 'ipv4');
    return Number(prefix) > 0; // /0 — «верить всем», а это уже подделка любого адреса
  } catch {
    return false;
  }
}

const proxyList = v.pipe(
  v.string(),
  v.transform((s) => s.split(',').map((p) => p.trim()).filter(Boolean)),
  v.array(v.pipe(v.string(), v.check(isAddressOrSubnet))),
);
/** Число узлов — для площадок, где адреса прокси заранее не известны. */
const proxyHops = v.pipe(v.string(), v.regex(/^[1-5]$/), v.transform(Number));
const proxies = v.optional(v.union([proxyHops, proxyList]), '');

const Env = v.object({
  DATABASE_URL: postgresUrl,
  PUBLIC_ORIGIN: origin,
  HOST: v.optional(v.pipe(v.string(), v.minLength(1)), '127.0.0.1'),
  PORT: integer(8787, 1, 65_535),
  TRUSTED_PROXIES: proxies,
  LOG_LEVEL: v.optional(v.picklist(['debug', 'info', 'warn', 'error', 'silent']), 'info'),
  SESSION_TTL_HOURS: integer(24, 1, 720),
  MAX_LIVE_SESSIONS: integer(5000, 1, 1_000_000),
  DB_MAX_CONNECTIONS: integer(10, 1, 200),
  CLEANUP_INTERVAL_MINUTES: integer(60, 1, 1440),
  WEB_ROOT: v.optional(v.pipe(v.string(), v.minLength(1))),
});

export type Config = ReturnType<typeof loadConfig>;

export class ConfigError extends Error {}

/** Пустая строка — то же, что «не задано»: так ведут себя пустые переменные в compose. */
const withoutEmpty = (env: NodeJS.ProcessEnv) => Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));

/** Сообщение называет переменные, но не значения: в них бывают пароли. */
export function parseEnv<S extends v.GenericSchema>(schema: S, env: NodeJS.ProcessEnv): v.InferOutput<S> {
  const parsed = v.safeParse(schema, withoutEmpty(env));
  if (parsed.success) return parsed.output;
  const names = [...new Set(parsed.issues.map((issue) => String(issue.path?.[0]?.key ?? '?')))];
  throw new ConfigError(`Не заданы или неверны переменные окружения: ${names.join(', ')}. Образец — .env.example`);
}

export function loadConfig(env: NodeJS.ProcessEnv) {
  const e = parseEnv(Env, env);
  return {
    databaseUrl: e.DATABASE_URL,
    publicOrigin: e.PUBLIC_ORIGIN,
    host: e.HOST,
    port: e.PORT,
    trustedProxies: e.TRUSTED_PROXIES,
    logLevel: e.LOG_LEVEL,
    sessionTtlMs: e.SESSION_TTL_HOURS * 3_600_000,
    maxLiveSessions: e.MAX_LIVE_SESSIONS,
    dbMaxConnections: e.DB_MAX_CONNECTIONS,
    cleanupIntervalMs: e.CLEANUP_INTERVAL_MINUTES * 60_000,
    // src/ и dist/ лежат на одном уровне, поэтому путь верен и в разработке, и в сборке
    webRoot: e.WEB_ROOT ?? fileURLToPath(new URL('../../web/dist', import.meta.url)),
  };
}

const MigrationEnv = v.object({
  MIGRATION_DATABASE_URL: postgresUrl,
  APP_DB_ROLE: v.optional(v.pipe(v.string(), v.regex(/^[a-z_][a-z0-9_]{0,62}$/))),
});

export function loadMigrationConfig(env: NodeJS.ProcessEnv) {
  const e = parseEnv(MigrationEnv, env);
  return { databaseUrl: e.MIGRATION_DATABASE_URL, appRole: e.APP_DB_ROLE ?? null };
}
