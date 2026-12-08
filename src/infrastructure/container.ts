import { EamodaApplication } from '@/application/use-cases/EamodaApplication';
import {
  LocalEamodaRepository,
  PrefixedIdGenerator,
  SystemClock,
} from './persistence/local/LocalEamodaRepository';
import { createGoianinhaSeed } from './seed/goianinhaSeed';

let singletonRepo: LocalEamodaRepository | null = null;
let singletonApp: EamodaApplication | null = null;

export function getEamodaContainer(): {
  repo: LocalEamodaRepository;
  app: EamodaApplication;
} {
  if (!singletonRepo || !singletonApp) {
    singletonRepo = new LocalEamodaRepository(createGoianinhaSeed);
    singletonApp = new EamodaApplication(
      singletonRepo,
      new SystemClock(),
      new PrefixedIdGenerator()
    );
  }
  return { repo: singletonRepo, app: singletonApp };
}
