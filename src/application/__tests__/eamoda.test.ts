import { describe, expect, it } from 'vitest';
import type { ClockPort } from '@/application/ports/EamodaRepositoryPort';
import { projectStateForUser } from '@/application/policies/stateProjection';
import { EamodaApplication } from '@/application/use-cases/EamodaApplication';
import { DomainError } from '@/domain/errors/DomainError';
import { filterStorefrontProducts } from '@/domain/policies/catalogRankingPolicy';
import { calculateFreightCentavos, inferViaductZone } from '@/domain/policies/freightPolicy';
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from '@/infrastructure/auth/session';
import {
  LocalEamodaRepository,
  PrefixedIdGenerator,
} from '@/infrastructure/persistence/local/LocalEamodaRepository';
import { createGoianinhaSeed } from '@/infrastructure/seed/goianinhaSeed';

class FakeClock implements ClockPort {
  constructor(private current: Date) {}

  now(): Date {
    return new Date(this.current.getTime());
  }

  advanceMinutes(minutes: number): void {
    this.current = new Date(this.current.getTime() + minutes * 60_000);
  }
}

function setupTestApp() {
  const clock = new FakeClock(new Date('2026-12-08T10:00:00.000Z'));
  const repo = new LocalEamodaRepository(createGoianinhaSeed);
  const app = new EamodaApplication(repo, clock, new PrefixedIdGenerator());
  return { app, repo, clock };
}

describe('EAMODA Domain, Security & Operations Suite', () => {
  it('calculates freight accurately using Goianinha Viaduct Rule and dynamic config', () => {
    const { app } = setupTestApp();
    const { config, users } = app.getSnapshot();
    const admin = users.find((u) => u.perfil === 'ADMIN_EAREC')!;

    expect(calculateFreightCentavos('RETIRADA', 'NENHUMA', config)).toBe(0);
    expect(calculateFreightCentavos('ENTREGA', 'DENTRO_7', config)).toBe(700);
    expect(calculateFreightCentavos('ENTREGA', 'VIADUTO_14', config)).toBe(1400);
    expect(inferViaductZone('LADO_CENTRO', 'LADO_CENTRO')).toBe('DENTRO_7');
    expect(inferViaductZone('LADO_CENTRO', 'ALEM_VIADUTO')).toBe('VIADUTO_14');

    const updated = app.updatePlatformConfig(admin, {
      freteDentroCentavos: 800,
      freteViadutoCentavos: 1500,
      reservaTtlMinutos: 45,
      permitirPublicacaoPreviaImediata: true,
    });
    expect(calculateFreightCentavos('ENTREGA', 'DENTRO_7', updated)).toBe(800);
    expect(calculateFreightCentavos('ENTREGA', 'VIADUTO_14', updated)).toBe(1500);
  });

  it('prevents negative stock and detects optimistic concurrency version conflicts', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const seller = state.users.find((u) => u.id === 'usr_vendedor_lucas')!;
    const variant = state.variants.find((v) => v.id === 'var_vest_m')!;

    const updated = app.adjustVariantStock(seller, {
      variacaoId: variant.id,
      delta: -1,
      expectedVersion: variant.version,
    });
    expect(updated.estoqueDisponivel).toBe(0);
    expect(updated.version).toBe(variant.version + 1);

    expect(() =>
      app.adjustVariantStock(seller, {
        variacaoId: variant.id,
        delta: -1,
        expectedVersion: updated.version,
      })
    ).toThrowError(DomainError);

    try {
      app.adjustVariantStock(seller, {
        variacaoId: variant.id,
        delta: 1,
        expectedVersion: variant.version,
      });
      expect.fail('Expected RACE_CONFLICT');
    } catch (err) {
      expect((err as DomainError).code).toBe('RACE_CONFLICT');
    }
  });

  it('expires overdue temporary reservations automatically and returns stock to storefront', () => {
    const { app, clock } = setupTestApp();
    const initial = app.getSnapshot();
    const seller = initial.users.find((u) => u.id === 'usr_vendedor_lucas')!;
    const variantBefore = initial.variants.find((v) => v.id === 'var_alf_p')!;

    const reservation = app.createReservation(seller, {
      lojaId: 'store_atelier',
      variacaoId: variantBefore.id,
      quantidade: 1,
      clienteReferencia: 'Cliente Balcão',
      ttlMinutosOverride: 15,
    });

    expect(reservation.status).toBe('ATIVA');
    clock.advanceMinutes(16);
    const expiredCount = app.sweepExpiredReservations();
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const afterSweepState = app.getSnapshot();
    const variantAfter = afterSweepState.variants.find((v) => v.id === variantBefore.id)!;
    const resAfter = afterSweepState.reservations.find((r) => r.id === reservation.id)!;

    expect(resAfter.status).toBe('EXPIRADA');
    expect(variantAfter.estoqueDisponivel).toBe(2);
    expect(variantAfter.estoqueReservado).toBe(0);
  });

  it('guarantees atomic ride acceptance and rejects double-claiming with RACE_CONFLICT', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const junior = state.users.find((u) => u.id === 'usr_moto_junior')!;
    const tiago = state.users.find((u) => u.id === 'usr_moto_tiago')!;
    const openRide = state.deliveryRides.find((r) => r.statusCorrida === 'SOLICITADA')!;

    const accepted = app.acceptDeliveryRide(junior, openRide.id, openRide.version);
    expect(accepted.statusCorrida).toBe('ACEITA');
    expect(accepted.mototaxiId).toBe('moto_junior');

    try {
      app.acceptDeliveryRide(tiago, openRide.id, openRide.version);
      expect.fail('Expected RACE_CONFLICT for second courier');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe('RACE_CONFLICT');
    }
  });

  it('rejects invalid state transitions in order and delivery machines', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const gestora = state.users.find((u) => u.id === 'usr_gestora_camila')!;

    try {
      app.advanceOrderStatus(gestora, 'ord_seed_101', 'CONCLUIDO');
      expect.fail('Expected INVALID_TRANSITION');
    } catch (err) {
      expect((err as DomainError).code).toBe('INVALID_TRANSITION');
    }
  });

  it('enforces strict RBAC separating Vendedor Balcão from Gestor and Admin operations', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const seller = state.users.find((u) => u.id === 'usr_vendedor_lucas')!;
    const gestoraCamila = state.users.find((u) => u.id === 'usr_gestora_camila')!;

    expect(() => app.viewStoreFinancialSummary(seller, 'store_atelier')).toThrowError(DomainError);
    expect(() =>
      app.addStoreSeller(seller, {
        lojaId: 'store_atelier',
        nome: 'Novo Vendedor',
        telefoneWhatsapp: '84999000999',
      })
    ).toThrowError(DomainError);

    expect(() =>
      app.updateProduct(seller, {
        produtoId: 'prod_vestido_linho',
        precoCentavos: 19900,
      })
    ).toThrowError(DomainError);

    const sneakerVariant = state.variants.find((v) => v.id === 'var_tenis_40')!;
    try {
      app.adjustVariantStock(gestoraCamila, {
        variacaoId: sneakerVariant.id,
        delta: 1,
        expectedVersion: sneakerVariant.version,
      });
      expect.fail('Expected FORBIDDEN for cross-store access');
    } catch (err) {
      expect((err as DomainError).code).toBe('FORBIDDEN');
    }
  });

  it('ranks CURADORIA_EAREC before PREVIA_LOJISTA and hides EM_FILA_REVISAO from public storefront', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();

    const visible = filterStorefrontProducts(
      state.products,
      state.variants,
      state.stores,
      state.plans,
      {}
    );

    expect(visible.some((p) => p.statusMidia === 'EM_FILA_REVISAO')).toBe(false);
    const firstNonCuratedIndex = visible.findIndex((p) => p.statusMidia !== 'CURADORIA_EAREC');
    const lastCuratedIndex = visible.reduce(
      (last, p, idx) => (p.statusMidia === 'CURADORIA_EAREC' ? idx : last),
      -1
    );
    expect(lastCuratedIndex).toBeLessThan(firstNonCuratedIndex);
  });

  it('enforces WhatsApp anti-hoarding limit and records LGPD consent + Split transaction', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const customer = state.users.find((u) => u.id === 'usr_cliente_marina')!;

    const makeOrder = (whatsapp: string) =>
      app.createOrderFromCheckout(customer, {
        lojaId: 'store_nordestina',
        clienteNome: 'Teste Anti Hoarding',
        clienteWhatsapp: whatsapp,
        canalCheckout: 'WHATSAPP',
        tipoEntrega: 'RETIRADA',
        zonaViaduto: 'NENHUMA',
        aceiteTermos: true,
        itens: [{ produtoId: 'prod_camisa_linho', variacaoId: 'var_cam_m', quantidade: 1 }],
      });

    makeOrder('84991230001');
    makeOrder('84991230001');

    expect(() => makeOrder('84991230001')).toThrowError(DomainError);

    const onlineResult = app.createOrderFromCheckout(customer, {
      lojaId: 'store_nordestina',
      clienteNome: 'Compra Online',
      clienteWhatsapp: '84991230002',
      canalCheckout: 'ONLINE',
      tipoEntrega: 'ENTREGA',
      zonaViaduto: 'DENTRO_7',
      enderecoEntrega: 'Rua das Flores, 50',
      bairroEntrega: 'Centro',
      aceiteTermos: true,
      itens: [{ produtoId: 'prod_camisa_linho', variacaoId: 'var_cam_g', quantidade: 1 }],
    });

    expect(onlineResult.order.deliveryPin).toMatch(/^\d{4}$/);
    expect(onlineResult.transaction?.splitLojaCentavos).toBe(15990);
    expect(onlineResult.transaction?.splitFreteCentavos).toBe(700);
  });

  it('requires valid 4-digit delivery PIN to complete ride and generates CourierPayout', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const junior = state.users.find((u) => u.id === 'usr_moto_junior')!;
    const ride = state.deliveryRides.find((r) => r.id === 'ride_seed_102')!;
    const order = state.orders.find((o) => o.id === ride.pedidoId)!;

    app.acceptDeliveryRide(junior, ride.id, ride.version);
    app.advanceDeliveryRide(junior, ride.id, 'RETIRADA_NA_LOJA');
    app.advanceDeliveryRide(junior, ride.id, 'EM_DESLOCAMENTO');

    // Wrong PIN fails
    expect(() =>
      app.advanceDeliveryRide(junior, ride.id, 'ENTREGUE', '0000')
    ).toThrowError(DomainError);

    // Correct PIN succeeds and records pending payout
    const delivered = app.advanceDeliveryRide(
      junior,
      ride.id,
      'ENTREGUE',
      order.deliveryPin
    );
    expect(delivered.statusCorrida).toBe('ENTREGUE');

    const payout = app
      .getSnapshot()
      .courierPayouts.find((p) => p.corridaId === ride.id);
    expect(payout?.status).toBe('PENDENTE');
    expect(payout?.valorCentavos).toBe(1400);
  });

  it('performs atomic size exchange and updates product catalog', () => {
    const { app } = setupTestApp();
    const state = app.getSnapshot();
    const gestora = state.users.find((u) => u.id === 'usr_gestora_camila')!;

    const exchange = app.exchangeVariantStock(gestora, {
      lojaId: 'store_atelier',
      fromVariantId: 'var_alf_p', // disp 2 -> 3
      toVariantId: 'var_alf_g', // disp 2 -> 1
      quantidade: 1,
      motivo: 'Troca P para G',
    });

    expect(exchange.fromVariant.estoqueDisponivel).toBe(3);
    expect(exchange.toVariant.estoqueDisponivel).toBe(1);

    const edited = app.updateProduct(gestora, {
      produtoId: 'prod_bolsa_estruturada',
      precoCentavos: 19500,
      ativo: false,
    });
    expect(edited.precoCentavos).toBe(19500);
    expect(edited.ativo).toBe(false);
  });

  it('projects state per RBAC role and masks delivered courier addresses for LGPD', () => {
    const { app } = setupTestApp();
    const snap = app.getSnapshot();

    const seller = snap.users.find((u) => u.id === 'usr_vendedor_lucas')!;
    const sellerView = projectStateForUser(snap, seller);
    expect(sellerView.subscriptions).toHaveLength(0);
    expect(sellerView.stockMovements).toHaveLength(0);
    expect(sellerView.paymentTransactions).toHaveLength(0);

    const junior = snap.users.find((u) => u.id === 'usr_moto_junior')!;
    const courierView = projectStateForUser(snap, junior);
    const delivered = courierView.deliveryRides.find((r) => r.statusCorrida === 'ENTREGUE')!;
    expect(delivered.destinoEndereco).toContain('Entrega concluída');
    expect(courierView.orders).toHaveLength(0);
  });

  it('signs and verifies HMAC HttpOnly session tokens and scrypt passwords', () => {
    const token = createSessionToken({
      userId: 'usr_admin_earec',
      role: 'ADMIN_EAREC',
    });
    const verified = verifySessionToken(token);
    expect(verified?.userId).toBe('usr_admin_earec');
    expect(verified?.role).toBe('ADMIN_EAREC');

    // Tampered token fails
    expect(verifySessionToken(`${token}tampered`)).toBeNull();

    const hash = hashPassword('SenhaForte#2026');
    expect(verifyPassword('SenhaForte#2026', hash)).toBe(true);
    expect(verifyPassword('SenhaErrada', hash)).toBe(false);
  });
});
