import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildSessionCookieOptions,
  createSessionToken,
  isDemoSwitcherAllowed,
} from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';

const DemoSwitchSchema = z.object({
  userId: z.string().min(1),
});

export async function POST(request: Request) {
  if (!isDemoSwitcherAllowed()) {
    return NextResponse.json(
      { error: 'Alternância rápida de perfil está desabilitada em produção.' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload inválido.' }, { status: 400 });
  }

  const parsed = DemoSwitchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'userId inválido.' }, { status: 400 });
  }

  const { payload } = await NeonServerStore.readSnapshot();
  const user = payload.users.find((u) => u.id === parsed.data.userId);
  if (!user) {
    return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
  }

  const token = createSessionToken({ userId: user.id, role: user.perfil });
  const { passwordHash: _removed, ...safeUser } = user;
  void _removed;

  const response = NextResponse.json({ ok: true, user: safeUser });
  response.cookies.set(buildSessionCookieOptions(token));
  return response;
}
