import postgres from 'postgres';

/**
 * The website's database connection (Supabase session pooler, port 5432, role app_runtime).
 * Not the transaction pooler (6543): it moved large results 40-70x slower (db/setup-runtime-login.mjs).
 * DATA_STORE=postgres turns it on; without it the site keeps using the JSON files, so switching back is one env change.
 */
export const USE_POSTGRES = process.env.DATA_STORE === 'postgres';

const globalForSql = globalThis as unknown as { _cchSql?: postgres.Sql };

/**
 * Waits before each new try when the pooler is full (about 5.5 s in all).
 * Connections close 5 s after their last query (idle_timeout), so places free up within that time.
 */
const POOL_FULL_WAITS_MS = [250, 750, 1500, 3000];

/**
 * The pooler refuses a new connection when all its places are taken (EMAXCONNSESSION, 2026-12-06:
 * a deploy empties the page cache and many servers start at once). It refuses before any query runs,
 * so trying again is safe for reads and writes alike.
 */
export function isPoolFull(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return e?.code === '53300' || /EMAXCONN|max clients reached/i.test(e?.message ?? '');
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function tryUntilPlace<T>(run: (attempt: number) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(attempt);
    } catch (err) {
      if (!isPoolFull(err) || attempt >= POOL_FULL_WAITS_MS.length) throw err;
      console.warn(`[db] pooler full, trying again in ${POOL_FULL_WAITS_MS[attempt]} ms (try ${attempt + 2})`);
      await wait(POOL_FULL_WAITS_MS[attempt]);
    }
  }
}

/**
 * Gives a query a retry when the pooler is full. A query only runs when awaited, so its then() is replaced:
 * the first try runs the query itself, later tries build it again from the same arguments.
 * A query used as a fragment inside another query is never awaited, so it is untouched.
 */
function withPoolRetry<T>(first: T, again: () => T): T {
  if (!(first instanceof Promise)) return first; // helpers such as sql(rows, 'col') build, they do not run
  const query = first as unknown as Promise<unknown> & { isRaw?: unknown };
  const firstThen = query.then;
  let settled: Promise<unknown> | undefined;
  const result = () =>
    (settled ??= tryUntilPlace((attempt) => {
      if (attempt === 0) return new Promise((resolve, reject) => firstThen.call(query, resolve, reject));
      const next = again() as unknown as Promise<unknown> & { isRaw?: unknown };
      next.isRaw = query.isRaw; // keep .raw() / .values()
      return next;
    }));
  Object.assign(query, {
    then: (onDone?: (value: unknown) => unknown, onFail?: (reason: unknown) => unknown) => result().then(onDone, onFail),
    catch: (onFail?: (reason: unknown) => unknown) => result().catch(onFail),
    finally: (onEnd?: () => void) => result().finally(onEnd),
  });
  return first;
}

/** The connection with a retry on a full pooler for queries, sql.unsafe and sql.begin. Inside a transaction (`tx`) nothing changes. */
export function retryOnFullPool(db: postgres.Sql): postgres.Sql {
  return new Proxy(db, {
    apply(target, thisArg, args) {
      const first = Reflect.apply(target, thisArg, args);
      return withPoolRetry(first, () => Reflect.apply(target, thisArg, args));
    },
    get(target, prop, receiver) {
      if (prop === 'unsafe') {
        return (...args: Parameters<postgres.Sql['unsafe']>) => withPoolRetry(target.unsafe(...args), () => target.unsafe(...args));
      }
      if (prop === 'begin') {
        // A refused connection fails before the transaction's callback runs, so the whole begin() can run again
        return (...args: unknown[]) => tryUntilPlace(() => (target.begin as (...a: unknown[]) => Promise<unknown>)(...args));
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

export function sql(): postgres.Sql {
  if (!globalForSql._cchSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATA_STORE=postgres needs DATABASE_URL (npm run db:runtime-login writes it to .env.local)');
    globalForSql._cchSql = retryOnFullPool(postgres(url, {
      // Prepared statements only work when the pooler keeps one session per client (session mode, 5432)
      prepare: !url.includes(':6543/'),
      // Supabase's session pooler allows 15 connections across all servers, and a burst on Vercel starts many servers.
      // One each, closed soon after use. So inside sql().begin() every query must use `tx`: a separate query would wait forever.
      max: 1,
      idle_timeout: 5,
      ssl: 'require',
      onnotice: () => {},
    }));
  }
  return globalForSql._cchSql;
}

export type Sql = postgres.Sql | postgres.TransactionSql;
