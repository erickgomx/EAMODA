import { NextResponse } from 'next/server';
import { normalizeWhatsAppDigits } from '@/domain/value-objects/whatsapp';
import { getServerSession, isDemoSwitcherAllowed } from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';
import { checkRateLimit, extractClientIp } from '@/infrastructure/security/rateLimiter';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: Promise<{ codigo: string }> }
) {
  const ip = extractClientIp(request);
  const rl = checkRateLimit(`order_lookup:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Muitas consultas seguidas. Aguarde um momento.' },
      { status: 429 }
    );
  }

  const { codigo } = await context.params;
  const url = new URL(request.url);
  const tokenParam = url.searchParams.get('t')?.trim() ?? '';
  const last4Param = url.searchParams.get('last4')?.trim() ?? '';

  const { payload } = await NeonServerStore.readSnapshot();
  const order = payload.orders.find(
    (o) => o.codigo.toLowerCase() === codigo.toLowerCase()
  );

  if (!order) {
    return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
  }

  const session = await getServerSession();
  const actor = session
    ? payload.users.find((u) => u.id === session.userId)
    : isDemoSwitcherAllowed()
      ? payload.users.find((u) => u.id === 'usr_cliente_marina')
      : undefined;

  const isAdmin = actor?.perfil === 'ADMIN_EAREC';
  const isStoreOperator =
    actor &&
    (actor.perfil === 'LOJISTA_GESTOR' || actor.perfil === 'VENDEDOR_BALCAO') &&
    payload.storeMembers.some(
      (m) => m.usuarioId === actor.id && m.lojaId === order.lojaId && m.ativo
    );
  const isOwningCustomer =
    actor &&
    normalizeWhatsAppDigits(actor.telefoneWhatsapp) ===
      normalizeWhatsAppDigits(order.clienteWhatsapp);

  const hasValidToken = Boolean(tokenParam && tokenParam === order.trackingToken);
  const orderDigits = normalizeWhatsAppDigits(order.clienteWhatsapp);
  const hasValidLast4 = Boolean(
    last4Param && last4Param.length === 4 && orderDigits.endsWith(last4Param)
  );

  if (!isAdmin && !isStoreOperator && !isOwningCustomer && !hasValidToken && !hasValidLast4) {
    return NextResponse.json(
      {
        requiresVerification: true,
        codigo: order.codigo,
        error: 'Informe os 4 últimos dígitos do WhatsApp cadastrado no pedido.',
      },
      { status: 401 }
    );
  }

  const store = payload.stores.find((s) => s.id === order.lojaId);
  const items = payload.orderItems.filter((i) => i.pedidoId === order.id);
  const ride = payload.deliveryRides.find((r) => r.pedidoId === order.id);
  const courier = ride?.mototaxiId
    ? payload.mototaxis.find((m) => m.id === ride.mototaxiId)
    : undefined;

  return NextResponse.json({
    order,
    store: store
      ? {
          id: store.id,
          nomeFantasia: store.nomeFantasia,
          razaoSocial: store.razaoSocial,
          cnpjOuCpf: store.cnpjOuCpf,
          slug: store.slug,
          endereco: store.endereco,
          bairro: store.bairro,
        }
      : null,
    items,
    ride: ride ?? null,
    courierSummary: courier
      ? {
          nomeExibicao: courier.nomeExibicao,
          veiculoModelo: courier.veiculoModelo,
          placaOuIdentificacao: courier.placaOuIdentificacao,
        }
      : null,
    config: payload.config,
  });
}
