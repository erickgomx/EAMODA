import { NextResponse } from 'next/server';
import { projectStateForUser } from '@/application/policies/stateProjection';
import type { User } from '@/domain/entities/types';
import {
  getServerSession,
  isDemoSwitcherAllowed,
} from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession();
  const demoSwitcherEnabled = isDemoSwitcherAllowed();

  let { payload } = await NeonServerStore.readSnapshot();

  // Trigger atomic lazy sweep only when there is at least one overdue ATIVA reservation
  const nowIso = new Date().toISOString();
  const hasOverdue = payload.reservations.some(
    (r) => r.status === 'ATIVA' && r.expiraEm <= nowIso
  );
  if (hasOverdue) {
    const swept = await NeonServerStore.runAtomicMutation((app) =>
      app.sweepExpiredReservations()
    );
    payload = swept.snapshot;
  }

  let actor: User | null = null;
  if (session) {
    actor = payload.users.find((u) => u.id === session.userId) ?? null;
  } else if (demoSwitcherEnabled) {
    actor = payload.users.find((u) => u.id === 'usr_cliente_marina') ?? null;
  }

  const projected = projectStateForUser(payload, actor);
  const safeUser = actor
    ? (() => {
        const { passwordHash: _removed, ...rest } = actor;
        void _removed;
        return rest;
      })()
    : null;

  return NextResponse.json({
    state: projected,
    user: safeUser,
    storageMode: NeonServerStore.isNeonConfigured() ? 'neon' : 'memory',
    demoSwitcherEnabled,
  });
}
