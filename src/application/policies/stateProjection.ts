import type { EamodaDatabase, User } from '@/domain/entities/types';

export function maskPhoneForLgpd(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `(**) *****-${digits.slice(-4)}`;
}

export function maskAddressForLgpd(address: string): string {
  const trimmed = address.trim();
  if (!trimmed) return 'Endereço protegido (LGPD)';
  const parts = trimmed.split('-');
  const tail = parts.length > 1 ? parts[parts.length - 1]!.trim() : 'Goianinha/RN';
  return `Entrega concluída · ${tail}`;
}

function stripSecrets(user: User): User {
  const { passwordHash: _removed, ...safe } = user;
  void _removed;
  return safe;
}

/**
 * Projects EamodaDatabase according to the authenticated actor's RBAC and LGPD scope.
 * Never leaks PII (other users' phones, courier Pix keys, financial summaries) to unauthorized roles.
 */
export function projectStateForUser(
  db: EamodaDatabase,
  actor: User | null
): EamodaDatabase {
  const safeUsers = db.users.map(stripSecrets);
  const publicStores = db.stores.filter((s) => s.statusAprovacao === 'APROVADO');
  const publicStoreIds = new Set(publicStores.map((s) => s.id));
  const publicProducts = db.products.filter(
    (p) =>
      p.ativo &&
      publicStoreIds.has(p.lojaId) &&
      (p.statusMidia === 'CURADORIA_EAREC' ||
        p.statusMidia === 'PREVIA_LOJISTA' ||
        p.statusMidia === 'EM_PRODUCAO_EAREC')
  );
  const publicProductIds = new Set(publicProducts.map((p) => p.id));

  if (actor?.perfil === 'ADMIN_EAREC') {
    return {
      ...db,
      users: safeUsers,
    };
  }

  if (
    actor &&
    (actor.perfil === 'LOJISTA_GESTOR' || actor.perfil === 'VENDEDOR_BALCAO')
  ) {
    const member = db.storeMembers.find(
      (m) => m.usuarioId === actor.id && m.ativo
    );
    const storeId = member?.lojaId;
    const isManager =
      actor.perfil === 'LOJISTA_GESTOR' && member?.papel === 'GESTOR';

    const storeProducts = db.products.filter(
      (p) => p.lojaId === storeId || publicProductIds.has(p.id)
    );
    const visibleProductIds = new Set(storeProducts.map((p) => p.id));
    const storeOrderIds = new Set(
      db.orders.filter((o) => o.lojaId === storeId).map((o) => o.id)
    );
    const storeVariantIds = new Set(
      db.variants
        .filter((v) =>
          db.products.some((p) => p.id === v.produtoId && p.lojaId === storeId)
        )
        .map((v) => v.id)
    );

    const storeMemberUserIds = new Set(
      db.storeMembers.filter((m) => m.lojaId === storeId).map((m) => m.usuarioId)
    );

    return {
      ...db,
      users: safeUsers.filter(
        (u) => u.id === actor.id || storeMemberUserIds.has(u.id)
      ),
      stores: db.stores.filter(
        (s) => s.statusAprovacao === 'APROVADO' || s.id === storeId
      ),
      storeMembers: db.storeMembers.filter((m) => m.lojaId === storeId),
      subscriptions: isManager
        ? db.subscriptions.filter((s) => s.lojaId === storeId)
        : [],
      products: storeProducts,
      variants: db.variants.filter((v) => visibleProductIds.has(v.produtoId)),
      media: db.media.filter((m) => visibleProductIds.has(m.produtoId)),
      reservations: db.reservations.filter((r) => r.lojaId === storeId),
      stockMovements: isManager
        ? db.stockMovements.filter((m) => storeVariantIds.has(m.variacaoId))
        : [],
      mototaxis: db.mototaxis
        .filter((m) => m.statusAprovacao === 'APROVADO')
        .map((m) => ({
          ...m,
          chavePix: '***',
        })),
      orders: db.orders.filter((o) => o.lojaId === storeId),
      orderItems: db.orderItems.filter((i) => storeOrderIds.has(i.pedidoId)),
      deliveryRides: db.deliveryRides.filter((r) => r.lojaId === storeId),
      paymentTransactions: isManager
        ? db.paymentTransactions.filter((t) => t.lojaId === storeId)
        : [],
      courierPayouts: [],
      lgpdConsents: [],
      auditLogs: [],
    };
  }

  if (actor?.perfil === 'MOTOTAXI_PARCEIRO') {
    const ownMototaxi = db.mototaxis.find((m) => m.usuarioId === actor.id);
    const ownId = ownMototaxi?.id;
    const visibleRides = db.deliveryRides
      .filter(
        (r) =>
          r.statusCorrida === 'SOLICITADA' ||
          (ownId !== undefined && r.mototaxiId === ownId)
      )
      .map((r) =>
        r.statusCorrida === 'ENTREGUE'
          ? {
              ...r,
              destinoEndereco: maskAddressForLgpd(r.destinoEndereco),
            }
          : r
      );

    return {
      ...db,
      users: safeUsers.filter((u) => u.id === actor.id),
      stores: publicStores.map((s) => ({
        ...s,
        whatsappComercial: maskPhoneForLgpd(s.whatsappComercial),
      })),
      storeMembers: [],
      subscriptions: [],
      products: publicProducts,
      variants: db.variants.filter((v) => publicProductIds.has(v.produtoId)),
      media: db.media.filter((m) => publicProductIds.has(m.produtoId)),
      reservations: [],
      stockMovements: [],
      mototaxis: ownMototaxi ? [ownMototaxi] : [],
      orders: [],
      orderItems: [],
      deliveryRides: visibleRides,
      paymentTransactions: [],
      courierPayouts: ownId
        ? db.courierPayouts.filter((p) => p.mototaxiId === ownId)
        : [],
      lgpdConsents: [],
      auditLogs: [],
    };
  }

  // CLIENTE or anonymous storefront visitor
  const ownOrders = actor
    ? db.orders.filter((o) => o.clienteWhatsapp === actor.telefoneWhatsapp)
    : [];
  const ownOrderIds = new Set(ownOrders.map((o) => o.id));

  return {
    ...db,
    users: actor ? safeUsers.filter((u) => u.id === actor.id) : [],
    stores: publicStores,
    storeMembers: [],
    subscriptions: [],
    products: publicProducts,
    variants: db.variants.filter((v) => publicProductIds.has(v.produtoId)),
    media: db.media.filter((m) => publicProductIds.has(m.produtoId)),
    reservations: [],
    stockMovements: [],
    mototaxis: [],
    orders: ownOrders,
    orderItems: db.orderItems.filter((i) => ownOrderIds.has(i.pedidoId)),
    deliveryRides: [],
    paymentTransactions: [],
    courierPayouts: [],
    lgpdConsents: [],
    auditLogs: [],
  };
}
