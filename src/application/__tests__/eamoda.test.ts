import { describe, expect, it } from 'vitest';
import { EamodaApplication } from '@/application/use-cases/EamodaApplication';
import type { ClockPort } from '@/application/ports/EamodaRepositoryPort';
import { DomainError } from '@/domain/errors/DomainError';
import { filterStorefrontProducts } from '@/domain/policies/catalogRankingPolicy';
import { calculateFreightCentavos, inferViaductZone } from '@/domain/policies/freightPolicy';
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

describe('EAMODA Domain & Application Rules', () => {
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
    const variant = state.variants.find((v) => v.id === 'var_vest_m')!; // disp = 1

    const updated = app.adjustVariantStock(seller, {
      variacaoId: variant.id,
      delta: -1,
      expectedVersion: variant.version,
    });
    expect(updated.estoqueDisponivel).toBe(0);
    expect(updated.version).toBe(variant.version + 1);

    // Attempting to go negative fails with OUT_OF_STOCK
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
        expectedVersion: variant.version, // stale version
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
    const variantBefore = initial.variants.find((v) => v.id === 'var_alf_p')!; // disp = 2

    const reservation = app.createReservation(seller, {
      lojaId: 'store_atelier',
      variacaoId: variantBefore.id,
      quantidade: 1,
      clienteReferencia: 'Cliente Balcão',
      ttlMinutosOverride: 15,
    });

    expect(reservation.status).toBe('ATIVA');
    const afterReserve = app.getSnapshot().variants.find((v) => v.id === variantBefore.id)!;
    expect(afterReserve.estoqueDisponivel).toBe(1);
    expect(afterReserve.estoqueReservado).toBe(1);

    // Advance clock past 15 minutes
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

    // ord_seed_101 is CRIADO_AGUARDANDO_LOJA; jumping straight to CONCLUIDO is forbidden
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

    // Vendedor cannot access financial summary or add sellers
    expect(() => app.viewStoreFinancialSummary(seller, 'store_atelier')).toThrowError(DomainError);
    expect(() =>
      app.addStoreSeller(seller, {
        lojaId: 'store_atelier',
        nome: 'Novo Vendedor',
        telefoneWhatsapp: '84999000999',
      })
    ).toThrowError(DomainError);

    // Gestor from store_atelier cannot adjust stock of store_nordestina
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

    // Only ADMIN_EAREC can approve pending stores
    try {
      app.reviewStoreApproval(gestoraCamila, 'store_vibe', 'APROVADO');
      expect.fail('Expected FORBIDDEN for non-admin approval');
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
});
