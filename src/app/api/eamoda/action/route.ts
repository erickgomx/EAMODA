import { NextResponse } from 'next/server';
import { z } from 'zod';
import { projectStateForUser } from '@/application/policies/stateProjection';
import type {
  ApprovalStatus,
  DeliveryRideStatus,
  OrderStatus,
  StoreSubscription,
  User,
} from '@/domain/entities/types';
import { DomainError, type DomainErrorCode } from '@/domain/errors/DomainError';
import {
  getServerSession,
  isDemoSwitcherAllowed,
} from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';
import { checkRateLimit, extractClientIp } from '@/infrastructure/security/rateLimiter';

const ActionEnvelopeSchema = z.object({
  action: z.string().min(1).max(64),
  payload: z.unknown().optional(),
  idempotencyKey: z.string().min(8).max(80).optional(),
});

const PUBLIC_GUEST_USER: User = {
  id: 'usr_guest_public',
  nome: 'Visitante',
  telefoneWhatsapp: '00000000000',
  perfil: 'CLIENTE',
  statusConta: 'ATIVO',
  criadoEm: '2026-12-08T10:00:00.000Z',
};

const PUBLIC_ACTIONS = new Set([
  'createOrderFromCheckout',
  'submitStoreApplication',
  'submitMototaxiApplication',
]);

function mapErrorStatus(code: DomainErrorCode): number {
  switch (code) {
    case 'FORBIDDEN':
    case 'COURIER_NOT_APPROVED':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'RACE_CONFLICT':
    case 'OUT_OF_STOCK':
    case 'INVALID_TRANSITION':
    case 'CROSS_STORE_CART':
    case 'STORE_NOT_APPROVED':
    case 'COURIER_OFFLINE':
      return 409;
    case 'VALIDATION_ERROR':
    default:
      return 400;
  }
}

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const rl = checkRateLimit(`action:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Limite de requisições atingido. Aguarde alguns segundos.' },
      { status: 429 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido.' }, { status: 400 });
  }

  const parsed = ActionEnvelopeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Envelope de ação inválido.' }, { status: 400 });
  }

  const { action, payload, idempotencyKey } = parsed.data;
  const session = await getServerSession();
  const demoAllowed = isDemoSwitcherAllowed();

  if (idempotencyKey) {
    const cached = await NeonServerStore.getIdempotentResponse<Record<string, unknown>>(
      `action:${action}:${idempotencyKey}`
    );
    if (cached) {
      return NextResponse.json(cached);
    }
  }

  try {
    if (action === 'resetSeed') {
      if (!demoAllowed && session?.role !== 'ADMIN_EAREC') {
        return NextResponse.json(
          { error: 'Reset de dados desabilitado neste ambiente.' },
          { status: 403 }
        );
      }
      const nextSnapshot = await NeonServerStore.resetToSeed();
      const actor = session
        ? nextSnapshot.users.find((u) => u.id === session.userId) ?? null
        : nextSnapshot.users.find((u) => u.id === 'usr_cliente_marina') ?? null;
      return NextResponse.json({
        ok: true,
        result: { reset: true },
        state: projectStateForUser(nextSnapshot, actor),
      });
    }

    let resolvedActor: User | null = null;

    const mutation = await NeonServerStore.runAtomicMutation(
      (app) => {
        const snap = app.getSnapshot();
        let actor: User | null = null;

        if (session) {
          actor = snap.users.find((u) => u.id === session.userId) ?? null;
        } else if (demoAllowed) {
          actor = snap.users.find((u) => u.id === 'usr_cliente_marina') ?? null;
        }

        if (!actor) {
          if (PUBLIC_ACTIONS.has(action)) {
            actor = PUBLIC_GUEST_USER;
          } else {
            throw new DomainError(
              'FORBIDDEN',
              'Faça login para executar esta operação.'
            );
          }
        }

        resolvedActor = actor;
        const p = (payload ?? {}) as Record<string, unknown>;

        switch (action) {
          case 'adjustVariantStock':
            return app.adjustVariantStock(actor, p);
          case 'exchangeVariantStock':
            return app.exchangeVariantStock(actor, p);
          case 'createReservation':
            return app.createReservation(actor, p);
          case 'convertReservationToSale':
            return app.convertReservationToSale(actor, String(p.reservationId ?? ''));
          case 'releaseReservation':
            return app.releaseReservation(actor, String(p.reservationId ?? ''));
          case 'createOrderFromCheckout':
            return app.createOrderFromCheckout(actor, {
              ...p,
              ...(idempotencyKey ? { idempotencyKey } : {}),
            });
          case 'advanceOrderStatus':
            return app.advanceOrderStatus(
              actor,
              String(p.orderId ?? ''),
              p.nextStatus as OrderStatus
            );
          case 'dispatchMototaxi':
            return app.dispatchMototaxi(actor, String(p.orderId ?? ''));
          case 'toggleMototaxiOnline':
            return app.toggleMototaxiOnline(
              actor,
              String(p.mototaxiId ?? ''),
              Boolean(p.online)
            );
          case 'acceptDeliveryRide':
            return app.acceptDeliveryRide(
              actor,
              String(p.rideId ?? ''),
              Number(p.expectedVersion ?? 0)
            );
          case 'advanceDeliveryRide':
            return app.advanceDeliveryRide(
              actor,
              String(p.rideId ?? ''),
              p.nextStatus as DeliveryRideStatus,
              typeof p.deliveryPin === 'string' ? p.deliveryPin : undefined
            );
          case 'markCourierPayoutPaid':
            return app.markCourierPayoutPaid(
              actor,
              String(p.payoutId ?? ''),
              typeof p.comprovanteRef === 'string' ? p.comprovanteRef : undefined
            );
          case 'createProductDraft':
            return app.createProductDraft(actor, p);
          case 'updateProduct':
            return app.updateProduct(actor, p);
          case 'addProductVariant':
            return app.addProductVariant(actor, p);
          case 'submitStoreApplication':
            return app.submitStoreApplication(p);
          case 'submitMototaxiApplication':
            return app.submitMototaxiApplication(p);
          case 'reviewStoreApproval':
            return app.reviewStoreApproval(
              actor,
              String(p.storeId ?? ''),
              p.nextStatus as ApprovalStatus,
              typeof p.motivo === 'string' ? p.motivo : undefined
            );
          case 'reviewMototaxiApproval':
            return app.reviewMototaxiApproval(
              actor,
              String(p.mototaxiId ?? ''),
              p.nextStatus as ApprovalStatus,
              typeof p.motivo === 'string' ? p.motivo : undefined
            );
          case 'curateProductMedia':
            return app.curateProductMedia(actor, p);
          case 'updatePlatformConfig':
            return app.updatePlatformConfig(actor, p);
          case 'upsertCommercialPlan':
            return app.upsertCommercialPlan(actor, p);
          case 'updateStoreSubscription':
            return app.updateStoreSubscription(
              actor,
              String(p.storeId ?? ''),
              String(p.planoId ?? ''),
              p.subStatus as StoreSubscription['status'] | undefined
            );
          case 'addStoreSeller':
            return app.addStoreSeller(actor, p);
          case 'toggleStoreSellerActive':
            return app.toggleStoreSellerActive(
              actor,
              String(p.lojaId ?? ''),
              String(p.memberId ?? '')
            );
          case 'requestLgpdDataDeletion':
            return app.requestLgpdDataDeletion(actor);
          default:
            throw new DomainError('VALIDATION_ERROR', `Ação desconhecida: ${action}`);
        }
      },
      { actorId: session?.userId ?? 'guest', action }
    );

    const projected = projectStateForUser(mutation.snapshot, resolvedActor);
    const bodyOut = {
      ok: true,
      result: mutation.result,
      state: projected,
    };

    if (idempotencyKey) {
      await NeonServerStore.saveIdempotentResponse(
        `action:${action}:${idempotencyKey}`,
        bodyOut
      );
    }

    return NextResponse.json(bodyOut);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { ok: false, error: err.message, code: err.code },
        { status: mapErrorStatus(err.code) }
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao processar operação.' },
      { status: 500 }
    );
  }
}
