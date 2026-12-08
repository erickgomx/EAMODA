import type { EamodaDatabase } from '@/domain/entities/types';
import type {
  ClockPort,
  EamodaRepositoryPort,
  IdGeneratorPort,
} from '@/application/ports/EamodaRepositoryPort';

const STORAGE_KEY = 'eamoda_state_v1';

function cloneDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }
}

export class PrefixedIdGenerator implements IdGeneratorPort {
  private seq = 0;

  next(prefix: string): string {
    this.seq += 1;
    const rand = Math.random().toString(36).slice(2, 7);
    return `${prefix}_${Date.now().toString(36)}_${this.seq}_${rand}`;
  }
}

export class LocalEamodaRepository implements EamodaRepositoryPort {
  private state: EamodaDatabase;
  private listeners = new Set<(state: EamodaDatabase) => void>();
  private hydratedFromStorage = false;

  constructor(private readonly createSeed: () => EamodaDatabase) {
    this.state = cloneDeep(createSeed());
  }

  hydrateBrowserStorage(): void {
    if (typeof window === 'undefined' || this.hydratedFromStorage) return;
    this.hydratedFromStorage = true;

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as EamodaDatabase;
        if (parsed && Array.isArray(parsed.stores) && parsed.config) {
          this.state = parsed;
          this.notify();
        }
      } else {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Ignore storage quota/corrupt JSON in restricted browser modes
    }

    window.addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const incoming = JSON.parse(event.newValue) as EamodaDatabase;
        if (incoming && Array.isArray(incoming.stores)) {
          this.state = incoming;
          this.notify();
        }
      } catch {
        // Ignore malformed cross-tab payload
      }
    });
  }

  getState(): EamodaDatabase {
    return this.state;
  }

  transact<T>(updater: (draft: EamodaDatabase) => T): T {
    const draft = cloneDeep(this.state);
    const result = updater(draft);
    this.state = draft;
    this.persist();
    this.notify();
    return result;
  }

  resetToSeed(): EamodaDatabase {
    this.state = cloneDeep(this.createSeed());
    this.persist();
    this.notify();
    return this.state;
  }

  subscribe(listener: (state: EamodaDatabase) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private persist(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore private mode errors
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
