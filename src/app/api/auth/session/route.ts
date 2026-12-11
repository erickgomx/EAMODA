import { NextResponse } from 'next/server';
import {
  getServerSession,
  isDemoSwitcherAllowed,
} from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';

export async function GET() {
  const session = await getServerSession();
  const demoSwitcherEnabled = isDemoSwitcherAllowed();
  const { payload } = await NeonServerStore.readSnapshot();

  const found = session
    ? payload.users.find((u) => u.id === session.userId)
    : demoSwitcherEnabled
      ? payload.users.find((u) => u.id === 'usr_cliente_marina')
      : undefined;

  const safeUser = found
    ? (() => {
        const { passwordHash: _removed, ...rest } = found;
        void _removed;
        return rest;
      })()
    : null;

  return NextResponse.json({
    user: safeUser,
    demoSwitcherEnabled,
  });
}
