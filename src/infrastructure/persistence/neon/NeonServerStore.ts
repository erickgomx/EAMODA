import { neon } from '@neondatabase/serverless';
import type { EamodaRepositoryPort } from '@/application/ports/EamodaRepositoryPort';
import { EamodaApplication } from '@/application/use-cases/EamodaApplication';
import type { EamodaDatabase } from '@/domain/entities/types';
import { DomainError } from '@/domain/errors/DomainError';
import {
  PrefixedIdGenerator,
  SystemClock,
} from '@/infrastructure/persistence/local/LocalEamodaRepository';
import { createGoianinhaSeed } from '@/infrastructure/seed/goianinhaSeed';

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

class InMemoryRepository implements EamodaRepositoryPort {
  private state: EamodaDatabase;

  constructor(initial: EamodaDatabase) {
    this.state = cloneDeep(initial);
  }

  getState(): EamodaDatabase {
    return this.state;
  }

  transact<T>(updater: (draft: EamodaDatabase) => T): T {
    const draft = cloneDeep(this.state);
    const result = updater(draft);
    this.state = draft;
    return result;
  }

  subscribe(): () => void {
    return () => {};
  }

  resetToSeed(): EamodaDatabase {
    this.state = cloneDeep(createGoianinhaSeed());
    return this.state;
  }
}

interface GlobalMemoryStore {
  version: number;
  payload: EamodaDatabase;
  idempotency: Map<string, unknown>;
}

const globalForStore = globalThis as unknown as {
  __eamodaServerMemoryStore?: GlobalMemoryStore;
};

function getFallbackStore(): GlobalMemoryStore {
  if (!globalForStore.__eamodaServerMemoryStore) {
    globalForStore.__eamodaServerMemoryStore = {
      version: 1,
      payload: createGoianinhaSeed(),
      idempotency: new Map<string, unknown>(),
    };
  }
  return globalForStore.__eamodaServerMemoryStore;
}

function getConnectionString(): string | undefined {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  return url && url.trim().length > 0 ? url.trim() : undefined;
}

let initializedInProcess = false;

async function ensureNeonInitialized(connectionString: string): Promise<void> {
  if (initializedInProcess) return;
  const sql = neon(connectionString);

  await sql`
    CREATE TABLE IF NOT EXISTS eamoda_state_store (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      version BIGINT NOT NULL DEFAULT 1,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS eamoda_idempotency_keys (
      key TEXT PRIMARY KEY,
      response JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS eamoda_audit_logs (
      id BIGSERIAL PRIMARY KEY,
      actor_id TEXT,
      action TEXT NOT NULL,
      target_id TEXT,
      metadata JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;

  const seedJson = JSON.stringify(createGoianinhaSeed());
  await sql`
    INSERT INTO eamoda_state_store (id, version, payload)
    VALUES (1, 1, ${seedJson}::jsonb)
    ON CONFLICT (id) DO NOTHING
  `;

  initializedInProcess = true;
}

/**
 * Ensures older snapshots loaded from DB always contain newer arrays.
 */
function normalizeDatabaseShape(raw: EamodaDatabase): EamodaDatabase {
  return {
    ...raw,
    paymentTransactions: raw.paymentTransactions ?? [],
    courierPayouts: raw.courierPayouts ?? [],
    lgpdConsents: raw.lgpdConsents ?? [],
    auditLogs: raw.auditLogs ?? [],
  };
}

export class NeonServerStore {
  static isNeonConfigured(): boolean {
    return Boolean(getConnectionString());
  }

  static async readSnapshot(): Promise<{ payload: EamodaDatabase; version: number }> {
    const conn = getConnectionString();
    if (!conn) {
      const mem = getFallbackStore();
      return { payload: cloneDeep(mem.payload), version: mem.version };
    }

    await ensureNeonInitialized(conn);
    const sql = neon(conn);
    const rows = (await sql`
      SELECT version, payload FROM eamoda_state_store WHERE id = 1
    `) as Array<{ version: string | number; payload: EamodaDatabase }>;

    const row = rows[0];
    if (!row) {
      const seed = createGoianinhaSeed();
      return { payload: seed, version: 1 };
    }

    return {
      payload: normalizeDatabaseShape(row.payload),
      version: Number(row.version),
    };
  }

  static async runAtomicMutation<T>(
    fn: (app: EamodaApplication) => T,
    audit?: { actorId: string; action: string; targetId?: string }
  ): Promise<{ result: T; snapshot: EamodaDatabase }> {
    const conn = getConnectionString();

    if (!conn) {
      const mem = getFallbackStore();
      const repo = new InMemoryRepository(mem.payload);
      const app = new EamodaApplication(
        repo,
        new SystemClock(),
        new PrefixedIdGenerator()
      );
      const result = fn(app);
      mem.payload = repo.getState();
      mem.version += 1;
      return { result, snapshot: cloneDeep(mem.payload) };
    }

    await ensureNeonInitialized(conn);
    const sql = neon(conn);
    const maxAttempts = 4;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const { payload, version } = await this.readSnapshot();
      const repo = new InMemoryRepository(payload);
      const app = new EamodaApplication(
        repo,
        new SystemClock(),
        new PrefixedIdGenerator()
      );

      // If fn throws DomainError or validation error, do not retry or persist
      const result = fn(app);
      const nextPayloadJson = JSON.stringify(repo.getState());

      const updated = (await sql`
        UPDATE eamoda_state_store
        SET payload = ${nextPayloadJson}::jsonb,
            version = version + 1,
            updated_at = now()
        WHERE id = 1 AND version = ${version}
        RETURNING version
      `) as Array<{ version: string | number }>;

      if (updated.length > 0) {
        if (audit) {
          try {
            const metaJson = JSON.stringify({ targetId: audit.targetId ?? null });
            await sql`
              INSERT INTO eamoda_audit_logs (actor_id, action, target_id, metadata)
              VALUES (${audit.actorId}, ${audit.action}, ${audit.targetId ?? null}, ${metaJson}::jsonb)
            `;
          } catch {
            // Audit log insert is best-effort and must not fail committed business state
          }
        }
        return { result, snapshot: repo.getState() };
      }
    }

    throw new DomainError(
      'RACE_CONFLICT',
      'Conflito simultâneo ao atualizar os dados. Tente novamente.'
    );
  }

  static async resetToSeed(): Promise<EamodaDatabase> {
    const seed = createGoianinhaSeed();
    const conn = getConnectionString();
    if (!conn) {
      const mem = getFallbackStore();
      mem.payload = cloneDeep(seed);
      mem.version += 1;
      mem.idempotency.clear();
      return cloneDeep(seed);
    }

    await ensureNeonInitialized(conn);
    const sql = neon(conn);
    const seedJson = JSON.stringify(seed);
    await sql`
      UPDATE eamoda_state_store
      SET payload = ${seedJson}::jsonb,
          version = version + 1,
          updated_at = now()
      WHERE id = 1
    `;
    return seed;
  }

  static async getIdempotentResponse<T>(key: string): Promise<T | null> {
    const conn = getConnectionString();
    if (!conn) {
      const mem = getFallbackStore();
      return (mem.idempotency.get(key) as T | undefined) ?? null;
    }

    await ensureNeonInitialized(conn);
    const sql = neon(conn);
    const rows = (await sql`
      SELECT response FROM eamoda_idempotency_keys WHERE key = ${key}
    `) as Array<{ response: T }>;
    return rows[0]?.response ?? null;
  }

  static async saveIdempotentResponse(key: string, response: unknown): Promise<void> {
    const conn = getConnectionString();
    if (!conn) {
      const mem = getFallbackStore();
      mem.idempotency.set(key, response);
      return;
    }

    await ensureNeonInitialized(conn);
    const sql = neon(conn);
    const json = JSON.stringify(response);
    await sql`
      INSERT INTO eamoda_idempotency_keys (key, response)
      VALUES (${key}, ${json}::jsonb)
      ON CONFLICT (key) DO NOTHING
    `;
  }
}
