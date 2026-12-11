import { NextResponse } from 'next/server';
import { LoginSchema } from '@/application/schemas/eamodaSchemas';
import { normalizeWhatsAppDigits } from '@/domain/value-objects/whatsapp';
import {
  buildSessionCookieOptions,
  createSessionToken,
  getDemoDefaultPassword,
  verifyPassword,
} from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';
import { checkRateLimit, extractClientIp } from '@/infrastructure/security/rateLimiter';

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const rl = checkRateLimit(`login:${ip}`, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Muitas tentativas de login. Aguarde um minuto.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload inválido.' }, { status: 400 });
  }

  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
      { status: 400 }
    );
  }

  const targetDigits = normalizeWhatsAppDigits(parsed.data.whatsapp);
  const { payload } = await NeonServerStore.readSnapshot();

  const user = payload.users.find(
    (u) => normalizeWhatsAppDigits(u.telefoneWhatsapp) === targetDigits
  );

  if (!user) {
    return NextResponse.json(
      { error: 'Credenciais inválidas.' },
      { status: 401 }
    );
  }

  const validPassword = user.passwordHash
    ? verifyPassword(parsed.data.password, user.passwordHash)
    : parsed.data.password === getDemoDefaultPassword();

  if (!validPassword) {
    return NextResponse.json(
      { error: 'Credenciais inválidas.' },
      { status: 401 }
    );
  }

  if (user.statusConta !== 'ATIVO') {
    return NextResponse.json(
      { error: 'Conta aguardando aprovação ou suspensa.' },
      { status: 403 }
    );
  }

  const token = createSessionToken({ userId: user.id, role: user.perfil });
  const { passwordHash: _removed, ...safeUser } = user;
  void _removed;

  const response = NextResponse.json({ ok: true, user: safeUser });
  response.cookies.set(buildSessionCookieOptions(token));
  return response;
}
