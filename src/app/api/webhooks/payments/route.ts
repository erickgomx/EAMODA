import { NextResponse } from 'next/server';
import { z } from 'zod';
import { DomainError } from '@/domain/errors/DomainError';
import { verifyWebhookSignature } from '@/infrastructure/payments/PaymentGateway';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';

const WebhookPayloadSchema = z.object({
  event: z.enum(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']),
  externalId: z.string().min(1),
  orderId: z.string().min(1),
  idempotencyKey: z.string().min(4),
});

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature =
    request.headers.get('x-eamoda-signature') ??
    request.headers.get('asaas-access-token');

  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!verifyWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json(
      { error: 'Assinatura de webhook inválida.' },
      { status: 401 }
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = WebhookPayloadSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Payload de webhook inválido.' }, { status: 400 });
  }

  const { externalId, orderId, idempotencyKey } = parsed.data;
  const cached = await NeonServerStore.getIdempotentResponse<{ ok: true; orderId: string }>(
    `webhook:${idempotencyKey}`
  );
  if (cached) {
    return NextResponse.json(cached);
  }

  try {
    const { result } = await NeonServerStore.runAtomicMutation(
      (app) => app.confirmPaymentWebhook(externalId, orderId, idempotencyKey),
      { actorId: 'webhook_gateway', action: 'PAYMENT_WEBHOOK', targetId: orderId }
    );

    const responseBody = { ok: true as const, orderId: result.order.id, status: result.order.statusPedido };
    await NeonServerStore.saveIdempotentResponse(`webhook:${idempotencyKey}`, responseBody);
    return NextResponse.json(responseBody);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    return NextResponse.json({ error: 'Erro interno no webhook.' }, { status: 500 });
  }
}
