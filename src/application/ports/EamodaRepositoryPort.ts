import type { EamodaDatabase } from '@/domain/entities/types';

export interface ClockPort {
  now(): Date;
}

export interface IdGeneratorPort {
  next(prefix: string): string;
}

export interface EamodaRepositoryPort {
  getState(): EamodaDatabase;
  transact<T>(updater: (draft: EamodaDatabase) => T): T;
  subscribe(listener: (state: EamodaDatabase) => void): () => void;
  resetToSeed(): EamodaDatabase;
}
