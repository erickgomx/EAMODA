import type {
  ApprovalStatus,
  CommercialPlan,
  CourierPayout,
  DeliveryRide,
  DeliveryRideStatus,
  EamodaDatabase,
  Mototaxi,
  Order,
  OrderItem,
  OrderStatus,
  PaymentTransaction,
  PlatformConfig,
  Product,
  ProductMedia,
  ProductVariant,
  StockReservation,
  Store,
  StoreMember,
  StoreSubscription,
  User,
} from '@/domain/entities/types';
import { DomainError } from '@/domain/errors/DomainError';
import { calculateFreightCentavos } from '@/domain/policies/freightPolicy';
import {
  assertCourierAccess,
  assertPermission,
  assertStoreAccess,
} from '@/domain/policies/rbacPolicy';
import { assertApprovalTransition } from '@/domain/state-machines/approvalMachine';
import { assertDeliveryTransition } from '@/domain/state-machines/deliveryMachine';
import { assertMediaCurationTransition } from '@/domain/state-machines/mediaCurationMachine';
import { assertOrderTransition } from '@/domain/state-machines/orderMachine';
import { calculateItemsSubtotalCentavos } from '@/domain/value-objects/money';
import { buildOrderWhatsAppMessage, buildWhatsAppUrl, normalizeWhatsAppDigits } from '@/domain/value-objects/whatsapp';
import type {
  ClockPort,
  EamodaRepositoryPort,
  IdGeneratorPort,
} from '../ports/EamodaRepositoryPort';
import {
  AddProductVariantSchema,
  AddStoreSellerSchema,
  AdjustStockSchema,
  CheckoutOrderSchema,
  CreateProductDraftSchema,
  CreateReservationSchema,
  CurateProductMediaSchema,
  ExchangeVariantStockSchema,
  MototaxiApplicationSchema,
  StoreApplicationSchema,
  UpdatePlatformConfigSchema,
  UpdateProductSchema,
  UpsertCommercialPlanSchema,
} from '../schemas/eamodaSchemas';

const TERMS_VERSION = '2026-12';
const MAX_ACTIVE_WHATSAPP_ORDERS_PER_CUSTOMER = 2;

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function generateSecureHex(bytes = 8): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(bytes);
    globalThis.crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(16).slice(2, 2 + bytes * 2).padEnd(bytes * 2, '0');
}

function generateDeliveryPin(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return String(1000 + (arr[0]! % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function parseOrThrow<T>(
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } },
  input: unknown
): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const firstMsg = result.error.issues[0]?.message ?? 'Dados de entrada inválidos.';
    throw new DomainError('VALIDATION_ERROR', firstMsg, { issues: result.error.issues });
  }
  return result.data;
}

export class EamodaApplication {
  constructor(
    private readonly repo: EamodaRepositoryPort,
    private readonly clock: ClockPort,
    private readonly ids: IdGeneratorPort
  ) {}

  getSnapshot(): EamodaDatabase {
    return this.repo.getState();
  }

  subscribe(listener: (state: EamodaDatabase) => void): () => void {
    return this.repo.subscribe(listener);
  }

  resetSeed(): EamodaDatabase {
    return this.repo.resetToSeed();
  }

  private recordAudit(
    draft: EamodaDatabase,
    atorUsuarioId: string,
    acao: string,
    alvoId?: string,
    detalhes?: string,
    nowIso?: string
  ): void {
    draft.auditLogs.unshift({
      id: this.ids.next('aud'),
      atorUsuarioId,
      acao,
      alvoId,
      detalhes,
      criadoEm: nowIso ?? this.clock.now().toISOString(),
    });
    if (draft.auditLogs.length > 200) {
      draft.auditLogs.length = 200;
    }
  }

  /**
   * Idempotent lazy sweep: expires overdue ATIVA reservations and returns stock.
   */
  sweepExpiredReservations(): number {
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      return this.sweepInDraft(draft, nowIso);
    });
  }

  private sweepInDraft(draft: EamodaDatabase, nowIso: string): number {
    let expiredCount = 0;

    for (const reservation of draft.reservations) {
      if (reservation.status !== 'ATIVA') continue;
      if (reservation.expiraEm > nowIso) continue;

      reservation.status = 'EXPIRADA';
      expiredCount += 1;

      const variant = draft.variants.find((v) => v.id === reservation.variacaoId);
      if (variant) {
        const returnQty = Math.min(reservation.quantidade, variant.estoqueReservado);
        variant.estoqueReservado -= returnQty;
        variant.estoqueDisponivel += returnQty;
        variant.version += 1;

        draft.stockMovements.unshift({
          id: this.ids.next('mov'),
          variacaoId: variant.id,
          deltaDisponivel: returnQty,
          deltaReservado: -returnQty,
          motivo: 'EXPIRACAO_RESERVA',
          atorUsuarioId: reservation.criadoPorUsuarioId,
          referenciaId: reservation.id,
          criadoEm: nowIso,
        });
      }

      if (reservation.pedidoId) {
        const order = draft.orders.find((o) => o.id === reservation.pedidoId);
        if (
          order &&
          (order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
            order.statusPedido === 'RESERVADO')
        ) {
          order.statusPedido = 'EXPIRADO';
          order.version += 1;
        }
      }
    }

    return expiredCount;
  }

  adjustVariantStock(actor: User, rawInput: unknown): ProductVariant {
    const input = parseOrThrow(AdjustStockSchema, rawInput);
    assertPermission(actor, 'ADJUST_STOCK');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);

      const variant = draft.variants.find((v) => v.id === input.variacaoId);
      if (!variant) {
        throw new DomainError('NOT_FOUND', 'Variação de produto não encontrada.');
      }

      const product = draft.products.find((p) => p.id === variant.produtoId);
      if (!product) {
        throw new DomainError('NOT_FOUND', 'Produto associado não encontrado.');
      }

      assertStoreAccess(actor, draft.storeMembers, product.lojaId);

      if (variant.version !== input.expectedVersion) {
        throw new DomainError(
          'RACE_CONFLICT',
          'Este estoque foi atualizado por outro operador. Recarregando saldo atual.',
          { currentVersion: variant.version, expectedVersion: input.expectedVersion }
        );
      }

      const nextAvailable = variant.estoqueDisponivel + input.delta;
      if (nextAvailable < 0) {
        throw new DomainError(
          'OUT_OF_STOCK',
          'Estoque disponível insuficiente para reduzir esta quantidade.'
        );
      }

      variant.estoqueDisponivel = nextAvailable;
      variant.version += 1;

      draft.stockMovements.unshift({
        id: this.ids.next('mov'),
        variacaoId: variant.id,
        deltaDisponivel: input.delta,
        deltaReservado: 0,
        motivo: 'AJUSTE_BALCAO',
        atorUsuarioId: actor.id,
        referenciaId: input.motivo,
        criadoEm: nowIso,
      });

      return { ...variant };
    });
  }

  /**
   * Atomic size/color exchange (devolução de uma variação e entrega de outra na mesma loja).
   */
  exchangeVariantStock(actor: User, rawInput: unknown): {
    fromVariant: ProductVariant;
    toVariant: ProductVariant;
  } {
    const input = parseOrThrow(ExchangeVariantStockSchema, rawInput);
    assertPermission(actor, 'ADJUST_STOCK');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);
      assertStoreAccess(actor, draft.storeMembers, input.lojaId);

      const fromVar = draft.variants.find((v) => v.id === input.fromVariantId);
      const toVar = draft.variants.find((v) => v.id === input.toVariantId);
      if (!fromVar || !toVar) {
        throw new DomainError('NOT_FOUND', 'Variação para troca não encontrada.');
      }

      const fromProd = draft.products.find((p) => p.id === fromVar.produtoId);
      const toProd = draft.products.find((p) => p.id === toVar.produtoId);
      if (!fromProd || !toProd || fromProd.lojaId !== input.lojaId || toProd.lojaId !== input.lojaId) {
        throw new DomainError('FORBIDDEN', 'As variações devem pertencer à mesma loja.');
      }

      if (toVar.estoqueDisponivel < input.quantidade) {
        throw new DomainError(
          'OUT_OF_STOCK',
          `Sem estoque na variação de destino (${toVar.tamanhoOuNumeracao} · ${toVar.cor}).`
        );
      }

      fromVar.estoqueDisponivel += input.quantidade;
      fromVar.version += 1;

      toVar.estoqueDisponivel -= input.quantidade;
      toVar.version += 1;

      const ref = input.motivo || `Troca ${fromVar.tamanhoOuNumeracao} -> ${toVar.tamanhoOuNumeracao}`;
      draft.stockMovements.unshift(
        {
          id: this.ids.next('mov'),
          variacaoId: toVar.id,
          deltaDisponivel: -input.quantidade,
          deltaReservado: 0,
          motivo: 'TROCA_TAMANHO',
          atorUsuarioId: actor.id,
          referenciaId: ref,
          criadoEm: nowIso,
        },
        {
          id: this.ids.next('mov'),
          variacaoId: fromVar.id,
          deltaDisponivel: input.quantidade,
          deltaReservado: 0,
          motivo: 'TROCA_TAMANHO',
          atorUsuarioId: actor.id,
          referenciaId: ref,
          criadoEm: nowIso,
        }
      );

      this.recordAudit(draft, actor.id, 'TROCA_TAMANHO', input.lojaId, ref, nowIso);

      return { fromVariant: { ...fromVar }, toVariant: { ...toVar } };
    });
  }

  createReservation(actor: User, rawInput: unknown): StockReservation {
    const input = parseOrThrow(CreateReservationSchema, rawInput);
    assertPermission(actor, 'MANAGE_RESERVATION');
    const now = this.clock.now();
    const nowIso = now.toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);
      assertStoreAccess(actor, draft.storeMembers, input.lojaId);

      const variant = draft.variants.find((v) => v.id === input.variacaoId);
      if (!variant) {
        throw new DomainError('NOT_FOUND', 'Variação não encontrada.');
      }
      const product = draft.products.find((p) => p.id === variant.produtoId);
      if (!product || product.lojaId !== input.lojaId) {
        throw new DomainError('FORBIDDEN', 'Variação não pertence a esta loja.');
      }

      if (variant.estoqueDisponivel < input.quantidade) {
        throw new DomainError(
          'OUT_OF_STOCK',
          `Apenas ${variant.estoqueDisponivel} unidade(s) disponível(is) para reserva.`
        );
      }

      const ttlMinutes = input.ttlMinutosOverride ?? draft.config.reservaTtlMinutos;
      const expiraEm = new Date(now.getTime() + ttlMinutes * 60_000).toISOString();

      variant.estoqueDisponivel -= input.quantidade;
      variant.estoqueReservado += input.quantidade;
      variant.version += 1;

      const reservation: StockReservation = {
        id: this.ids.next('res'),
        lojaId: input.lojaId,
        variacaoId: variant.id,
        criadoPorUsuarioId: actor.id,
        clienteReferencia: input.clienteReferencia,
        quantidade: input.quantidade,
        status: 'ATIVA',
        expiraEm,
        criadoEm: nowIso,
      };

      draft.reservations.unshift(reservation);
      draft.stockMovements.unshift({
        id: this.ids.next('mov'),
        variacaoId: variant.id,
        deltaDisponivel: -input.quantidade,
        deltaReservado: input.quantidade,
        motivo: 'RESERVA_CRIADA',
        atorUsuarioId: actor.id,
        referenciaId: reservation.id,
        criadoEm: nowIso,
      });

      return { ...reservation };
    });
  }

  convertReservationToSale(actor: User, reservationId: string): StockReservation {
    assertPermission(actor, 'MANAGE_RESERVATION');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);

      const reservation = draft.reservations.find((r) => r.id === reservationId);
      if (!reservation) {
        throw new DomainError('NOT_FOUND', 'Reserva não encontrada.');
      }
      assertStoreAccess(actor, draft.storeMembers, reservation.lojaId);

      if (reservation.status !== 'ATIVA') {
        throw new DomainError(
          'INVALID_TRANSITION',
          `Reserva não está mais ativa (status atual: ${reservation.status}).`
        );
      }

      const variant = draft.variants.find((v) => v.id === reservation.variacaoId);
      if (variant) {
        const deduct = Math.min(reservation.quantidade, variant.estoqueReservado);
        variant.estoqueReservado -= deduct;
        variant.version += 1;

        draft.stockMovements.unshift({
          id: this.ids.next('mov'),
          variacaoId: variant.id,
          deltaDisponivel: 0,
          deltaReservado: -deduct,
          motivo: 'RESERVA_CONVERTIDA',
          atorUsuarioId: actor.id,
          referenciaId: reservation.id,
          criadoEm: nowIso,
        });
      }

      reservation.status = 'CONVERTIDA';

      if (reservation.pedidoId) {
        const order = draft.orders.find((o) => o.id === reservation.pedidoId);
        if (
          order &&
          (order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
            order.statusPedido === 'RESERVADO')
        ) {
          const hasPendingSiblings = draft.reservations.some(
            (r) => r.pedidoId === order.id && r.status === 'ATIVA'
          );
          if (!hasPendingSiblings) {
            order.statusPedido = 'PAGO_EM_PREPARO';
            order.pagamentoStatus = 'APROVADO';
            order.version += 1;
          }
        }
      }

      return { ...reservation };
    });
  }

  releaseReservation(actor: User, reservationId: string): StockReservation {
    assertPermission(actor, 'MANAGE_RESERVATION');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);

      const reservation = draft.reservations.find((r) => r.id === reservationId);
      if (!reservation) {
        throw new DomainError('NOT_FOUND', 'Reserva não encontrada.');
      }
      assertStoreAccess(actor, draft.storeMembers, reservation.lojaId);

      if (reservation.status !== 'ATIVA') {
        throw new DomainError(
          'INVALID_TRANSITION',
          `Reserva já finalizada (${reservation.status}).`
        );
      }

      const variant = draft.variants.find((v) => v.id === reservation.variacaoId);
      if (variant) {
        const restore = Math.min(reservation.quantidade, variant.estoqueReservado);
        variant.estoqueReservado -= restore;
        variant.estoqueDisponivel += restore;
        variant.version += 1;

        draft.stockMovements.unshift({
          id: this.ids.next('mov'),
          variacaoId: variant.id,
          deltaDisponivel: restore,
          deltaReservado: -restore,
          motivo: 'RESERVA_LIBERADA',
          atorUsuarioId: actor.id,
          referenciaId: reservation.id,
          criadoEm: nowIso,
        });
      }

      reservation.status = 'LIBERADA';

      if (reservation.pedidoId) {
        const order = draft.orders.find((o) => o.id === reservation.pedidoId);
        if (
          order &&
          (order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
            order.statusPedido === 'RESERVADO')
        ) {
          order.statusPedido = 'CANCELADO';
          order.version += 1;
        }
      }

      return { ...reservation };
    });
  }

  createOrderFromCheckout(
    actor: User,
    rawInput: unknown
  ): {
    order: Order;
    items: OrderItem[];
    whatsappUrl: string;
    whatsappMessage: string;
    transaction?: PaymentTransaction;
  } {
    const input = parseOrThrow(CheckoutOrderSchema, rawInput);
    assertPermission(actor, 'CREATE_ORDER');
    const now = this.clock.now();
    const nowIso = now.toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);

      // Idempotency protection on repeated submission
      if (input.idempotencyKey) {
        const existingOrder = draft.orders.find(
          (o) => o.idempotencyKey === input.idempotencyKey
        );
        if (existingOrder) {
          const existingStore = draft.stores.find((s) => s.id === existingOrder.lojaId)!;
          const existingItems = draft.orderItems.filter(
            (i) => i.pedidoId === existingOrder.id
          );
          const whatsappMessage = buildOrderWhatsAppMessage(
            existingOrder,
            existingStore,
            existingItems
          );
          return {
            order: { ...existingOrder },
            items: existingItems.map((i) => ({ ...i })),
            whatsappUrl: buildWhatsAppUrl(existingStore.whatsappComercial, whatsappMessage),
            whatsappMessage,
          };
        }
      }

      const store = draft.stores.find((s) => s.id === input.lojaId);
      if (!store) {
        throw new DomainError('NOT_FOUND', 'Loja não encontrada.');
      }
      if (store.statusAprovacao !== 'APROVADO') {
        throw new DomainError(
          'STORE_NOT_APPROVED',
          'Esta loja não está ativa para receber pedidos no momento.'
        );
      }

      // Anti-Hoarding guard: cap active unpaid WhatsApp reservations per WhatsApp number
      const normalizedCustomerPhone = normalizeWhatsAppDigits(input.clienteWhatsapp);
      if (input.canalCheckout === 'WHATSAPP') {
        const activePendingOrders = draft.orders.filter(
          (o) =>
            normalizeWhatsAppDigits(o.clienteWhatsapp) === normalizedCustomerPhone &&
            (o.statusPedido === 'CRIADO_AGUARDANDO_LOJA' || o.statusPedido === 'RESERVADO')
        );
        if (activePendingOrders.length >= MAX_ACTIVE_WHATSAPP_ORDERS_PER_CUSTOMER) {
          throw new DomainError(
            'VALIDATION_ERROR',
            `Limite de ${MAX_ACTIVE_WHATSAPP_ORDERS_PER_CUSTOMER} reservas simultâneas aguardando loja atingido para este WhatsApp.`
          );
        }
      }

      const resolvedItems: Array<{
        product: Product;
        variant: ProductVariant;
        quantidade: number;
      }> = [];

      for (const reqItem of input.itens) {
        const product = draft.products.find((p) => p.id === reqItem.produtoId);
        const variant = draft.variants.find((v) => v.id === reqItem.variacaoId);
        if (!product || !variant || variant.produtoId !== product.id) {
          throw new DomainError('NOT_FOUND', 'Item da sacola não encontrado no catálogo.');
        }
        if (product.lojaId !== store.id) {
          throw new DomainError(
            'CROSS_STORE_CART',
            'Todos os itens de um pedido devem pertencer à mesma loja parceira.'
          );
        }
        if (
          !product.ativo ||
          product.statusMidia === 'REJEITADA_AJUSTE' ||
          product.statusMidia === 'EM_FILA_REVISAO'
        ) {
          throw new DomainError(
            'VALIDATION_ERROR',
            `O produto "${product.titulo}" não está disponível para venda.`
          );
        }
        if (variant.estoqueDisponivel < reqItem.quantidade) {
          throw new DomainError(
            'OUT_OF_STOCK',
            `Estoque insuficiente para ${product.titulo} (${variant.tamanhoOuNumeracao} / ${variant.cor}). Disponível: ${variant.estoqueDisponivel}.`
          );
        }
        resolvedItems.push({ product, variant, quantidade: reqItem.quantidade });
      }

      const orderId = this.ids.next('ord');
      const codeSuffix = String(draft.orders.length + 101).padStart(4, '0');
      const orderCode = `EA-${codeSuffix}`;
      const trackingToken = `tk_${generateSecureHex(8)}`;
      const deliveryPin = input.tipoEntrega === 'ENTREGA' ? generateDeliveryPin() : undefined;

      const orderItems: OrderItem[] = resolvedItems.map(({ product, variant, quantidade }) => ({
        id: this.ids.next('oi'),
        pedidoId: orderId,
        produtoId: product.id,
        variacaoId: variant.id,
        tituloSnapshot: product.titulo,
        variacaoSnapshot: `${variant.tamanhoOuNumeracao} • ${variant.cor}${variant.estampa ? ` • ${variant.estampa}` : ''}`,
        quantidade,
        precoUnitarioCentavos: product.precoCentavos,
      }));

      const subtotal = calculateItemsSubtotalCentavos(orderItems);
      const effectiveZone = input.tipoEntrega === 'RETIRADA' ? 'NENHUMA' : input.zonaViaduto;
      const freight = calculateFreightCentavos(input.tipoEntrega, effectiveZone, draft.config);

      const isOnline = input.canalCheckout === 'ONLINE';
      const order: Order = {
        id: orderId,
        codigo: orderCode,
        trackingToken,
        deliveryPin,
        lojaId: store.id,
        clienteNome: input.clienteNome,
        clienteWhatsapp: input.clienteWhatsapp,
        enderecoEntrega: input.tipoEntrega === 'ENTREGA' ? input.enderecoEntrega : undefined,
        bairroEntrega: input.tipoEntrega === 'ENTREGA' ? input.bairroEntrega : undefined,
        canalCheckout: input.canalCheckout,
        pagamentoStatus: isOnline ? 'APROVADO' : 'PENDENTE',
        tipoEntrega: input.tipoEntrega,
        zonaViaduto: effectiveZone,
        valorSubtotalCentavos: subtotal,
        valorFreteCentavos: freight,
        valorTotalCentavos: subtotal + freight,
        statusPedido: isOnline ? 'PAGO_EM_PREPARO' : 'CRIADO_AGUARDANDO_LOJA',
        aceiteTermosEm: nowIso,
        idempotencyKey: input.idempotencyKey,
        version: 1,
        criadoEm: nowIso,
      };

      const expiraEm = new Date(
        now.getTime() + draft.config.reservaTtlMinutos * 60_000
      ).toISOString();

      for (const { variant, quantidade } of resolvedItems) {
        if (isOnline) {
          variant.estoqueDisponivel -= quantidade;
          variant.version += 1;
          draft.stockMovements.unshift({
            id: this.ids.next('mov'),
            variacaoId: variant.id,
            deltaDisponivel: -quantidade,
            deltaReservado: 0,
            motivo: 'VENDA_ONLINE',
            atorUsuarioId: actor.id,
            referenciaId: order.id,
            criadoEm: nowIso,
          });
        } else {
          variant.estoqueDisponivel -= quantidade;
          variant.estoqueReservado += quantidade;
          variant.version += 1;
          const res: StockReservation = {
            id: this.ids.next('res'),
            lojaId: store.id,
            variacaoId: variant.id,
            pedidoId: order.id,
            criadoPorUsuarioId: actor.id,
            clienteReferencia: `${input.clienteNome} (${orderCode})`,
            quantidade,
            status: 'ATIVA',
            expiraEm,
            criadoEm: nowIso,
          };
          draft.reservations.unshift(res);
          draft.stockMovements.unshift({
            id: this.ids.next('mov'),
            variacaoId: variant.id,
            deltaDisponivel: -quantidade,
            deltaReservado: quantidade,
            motivo: 'RESERVA_CRIADA',
            atorUsuarioId: actor.id,
            referenciaId: res.id,
            criadoEm: nowIso,
          });
        }
      }

      draft.orders.unshift(order);
      draft.orderItems.push(...orderItems);

      draft.lgpdConsents.unshift({
        id: this.ids.next('lgpd'),
        usuarioId: actor.id,
        identificador: normalizedCustomerPhone,
        tipo: 'CHECKOUT',
        versaoTermos: TERMS_VERSION,
        aceitoEm: nowIso,
      });

      let transaction: PaymentTransaction | undefined;
      if (isOnline) {
        transaction = {
          id: this.ids.next('tx'),
          pedidoId: order.id,
          lojaId: store.id,
          gateway: 'SANDBOX',
          externalId: `pay_${order.codigo}`,
          status: 'PAGO',
          valorTotalCentavos: order.valorTotalCentavos,
          splitLojaCentavos: subtotal,
          splitFreteCentavos: freight,
          idempotencyKey: input.idempotencyKey ?? `idem_${order.id}`,
          criadoEm: nowIso,
          pagoEm: nowIso,
        };
        draft.paymentTransactions.unshift(transaction);
      }

      const whatsappMessage = buildOrderWhatsAppMessage(order, store, orderItems);
      const whatsappUrl = buildWhatsAppUrl(store.whatsappComercial, whatsappMessage);

      return {
        order: { ...order },
        items: orderItems.map((i) => ({ ...i })),
        whatsappUrl,
        whatsappMessage,
        transaction,
      };
    });
  }

  confirmPaymentWebhook(
    externalId: string,
    orderId: string,
    idempotencyKey: string
  ): { order: Order; transaction: PaymentTransaction } {
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const existingTx = draft.paymentTransactions.find(
        (t) => t.idempotencyKey === idempotencyKey && t.status === 'PAGO'
      );
      if (existingTx) {
        const existingOrder = draft.orders.find((o) => o.id === existingTx.pedidoId);
        if (existingOrder) {
          return { order: { ...existingOrder }, transaction: { ...existingTx } };
        }
      }

      const order = draft.orders.find((o) => o.id === orderId);
      if (!order) {
        throw new DomainError('NOT_FOUND', 'Pedido do webhook não encontrado.');
      }

      if (
        order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
        order.statusPedido === 'RESERVADO'
      ) {
        order.statusPedido = 'PAGO_EM_PREPARO';
        order.pagamentoStatus = 'APROVADO';
        order.version += 1;

        for (const res of draft.reservations) {
          if (res.pedidoId === order.id && res.status === 'ATIVA') {
            res.status = 'CONVERTIDA';
            const variant = draft.variants.find((v) => v.id === res.variacaoId);
            if (variant) {
              const deduct = Math.min(res.quantidade, variant.estoqueReservado);
              variant.estoqueReservado -= deduct;
              variant.version += 1;
            }
          }
        }
      }

      let tx = draft.paymentTransactions.find((t) => t.pedidoId === order.id);
      if (!tx) {
        tx = {
          id: this.ids.next('tx'),
          pedidoId: order.id,
          lojaId: order.lojaId,
          gateway: 'ASAAS',
          externalId,
          status: 'PAGO',
          valorTotalCentavos: order.valorTotalCentavos,
          splitLojaCentavos: order.valorSubtotalCentavos,
          splitFreteCentavos: order.valorFreteCentavos,
          idempotencyKey,
          criadoEm: nowIso,
          pagoEm: nowIso,
        };
        draft.paymentTransactions.unshift(tx);
      } else {
        tx.status = 'PAGO';
        tx.externalId = externalId;
        tx.pagoEm = nowIso;
      }

      this.recordAudit(draft, 'webhook_gateway', 'PAGAMENTO_CONFIRMADO_WEBHOOK', order.id, externalId, nowIso);

      return { order: { ...order }, transaction: { ...tx } };
    });
  }

  advanceOrderStatus(actor: User, orderId: string, nextStatus: OrderStatus): Order {
    assertPermission(actor, 'MANAGE_STORE_ORDERS');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);

      const order = draft.orders.find((o) => o.id === orderId);
      if (!order) {
        throw new DomainError('NOT_FOUND', 'Pedido não encontrado.');
      }
      assertStoreAccess(actor, draft.storeMembers, order.lojaId);
      assertOrderTransition(order.statusPedido, nextStatus);

      if (
        (order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
          order.statusPedido === 'RESERVADO') &&
        nextStatus === 'PAGO_EM_PREPARO'
      ) {
        order.pagamentoStatus = 'APROVADO';
        for (const res of draft.reservations) {
          if (res.pedidoId === order.id && res.status === 'ATIVA') {
            res.status = 'CONVERTIDA';
            const variant = draft.variants.find((v) => v.id === res.variacaoId);
            if (variant) {
              const deduct = Math.min(res.quantidade, variant.estoqueReservado);
              variant.estoqueReservado -= deduct;
              variant.version += 1;
              draft.stockMovements.unshift({
                id: this.ids.next('mov'),
                variacaoId: variant.id,
                deltaDisponivel: 0,
                deltaReservado: -deduct,
                motivo: 'RESERVA_CONVERTIDA',
                atorUsuarioId: actor.id,
                referenciaId: res.id,
                criadoEm: nowIso,
              });
            }
          }
        }
      }

      if (nextStatus === 'CANCELADO') {
        if (
          order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
          order.statusPedido === 'RESERVADO'
        ) {
          for (const res of draft.reservations) {
            if (res.pedidoId === order.id && res.status === 'ATIVA') {
              res.status = 'LIBERADA';
              const variant = draft.variants.find((v) => v.id === res.variacaoId);
              if (variant) {
                const restore = Math.min(res.quantidade, variant.estoqueReservado);
                variant.estoqueReservado -= restore;
                variant.estoqueDisponivel += restore;
                variant.version += 1;
                draft.stockMovements.unshift({
                  id: this.ids.next('mov'),
                  variacaoId: variant.id,
                  deltaDisponivel: restore,
                  deltaReservado: -restore,
                  motivo: 'RESERVA_LIBERADA',
                  atorUsuarioId: actor.id,
                  referenciaId: res.id,
                  criadoEm: nowIso,
                });
              }
            }
          }
        } else {
          const items = draft.orderItems.filter((i) => i.pedidoId === order.id);
          for (const item of items) {
            const variant = draft.variants.find((v) => v.id === item.variacaoId);
            if (variant) {
              variant.estoqueDisponivel += item.quantidade;
              variant.version += 1;
              draft.stockMovements.unshift({
                id: this.ids.next('mov'),
                variacaoId: variant.id,
                deltaDisponivel: item.quantidade,
                deltaReservado: 0,
                motivo: 'CANCELAMENTO_PEDIDO',
                atorUsuarioId: actor.id,
                referenciaId: order.id,
                criadoEm: nowIso,
              });
            }
          }
          if (order.pagamentoStatus === 'APROVADO') {
            order.pagamentoStatus = 'ESTORNADO';
            const tx = draft.paymentTransactions.find((t) => t.pedidoId === order.id);
            if (tx) tx.status = 'ESTORNADO';
          }
        }

        const ride = draft.deliveryRides.find(
          (r) =>
            r.pedidoId === order.id &&
            r.statusCorrida !== 'ENTREGUE' &&
            r.statusCorrida !== 'CANCELADA'
        );
        if (ride) {
          ride.statusCorrida = 'CANCELADA';
          ride.version += 1;
        }
      }

      order.statusPedido = nextStatus;
      order.version += 1;
      this.recordAudit(draft, actor.id, `PEDIDO_${nextStatus}`, order.id, order.codigo, nowIso);

      return { ...order };
    });
  }

  dispatchMototaxi(actor: User, orderId: string): DeliveryRide {
    assertPermission(actor, 'DISPATCH_MOTOTAXI');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      this.sweepInDraft(draft, nowIso);

      const order = draft.orders.find((o) => o.id === orderId);
      if (!order) {
        throw new DomainError('NOT_FOUND', 'Pedido não encontrado.');
      }
      assertStoreAccess(actor, draft.storeMembers, order.lojaId);

      if (order.tipoEntrega !== 'ENTREGA' || order.zonaViaduto === 'NENHUMA') {
        throw new DomainError(
          'VALIDATION_ERROR',
          'Apenas pedidos com modalidade Entrega podem acionar mototáxi.'
        );
      }

      assertOrderTransition(order.statusPedido, 'AGUARDANDO_MOTOTAXI');

      const existingActiveRide = draft.deliveryRides.find(
        (r) => r.pedidoId === order.id && r.statusCorrida !== 'CANCELADA'
      );
      if (existingActiveRide) {
        throw new DomainError(
          'RACE_CONFLICT',
          'Já existe uma corrida ativa ou solicitada para este pedido.'
        );
      }

      const store = draft.stores.find((s) => s.id === order.lojaId);
      if (!store) {
        throw new DomainError('NOT_FOUND', 'Loja não encontrada.');
      }

      const valorCorrida = calculateFreightCentavos(
        'ENTREGA',
        order.zonaViaduto,
        draft.config
      );

      const ride: DeliveryRide = {
        id: this.ids.next('ride'),
        pedidoId: order.id,
        lojaId: store.id,
        mototaxiId: null,
        origemEndereco: `${store.nomeFantasia} — ${store.endereco}, ${store.bairro}`,
        destinoEndereco: `${order.enderecoEntrega ?? 'Endereço informado'}${order.bairroEntrega ? ` - ${order.bairroEntrega}` : ''}, Goianinha/RN`,
        zonaViaduto: order.zonaViaduto,
        valorCorridaCentavos: valorCorrida,
        statusCorrida: 'SOLICITADA',
        version: 1,
        solicitadaEm: nowIso,
      };

      order.statusPedido = 'AGUARDANDO_MOTOTAXI';
      order.version += 1;
      draft.deliveryRides.unshift(ride);

      return { ...ride };
    });
  }

  toggleMototaxiOnline(actor: User, mototaxiId: string, online: boolean): Mototaxi {
    assertPermission(actor, 'TOGGLE_COURIER_STATUS');

    return this.repo.transact((draft) => {
      const mototaxi = draft.mototaxis.find((m) => m.id === mototaxiId);
      if (!mototaxi) {
        throw new DomainError('NOT_FOUND', 'Mototáxi não encontrado.');
      }
      assertCourierAccess(actor, mototaxi);

      mototaxi.disponivelOnline = online;
      return { ...mototaxi };
    });
  }

  acceptDeliveryRide(actor: User, rideId: string, expectedVersion: number): DeliveryRide {
    assertPermission(actor, 'ACCEPT_DELIVERY_RIDE');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const mototaxi = draft.mototaxis.find((m) => m.usuarioId === actor.id);
      if (!mototaxi) {
        throw new DomainError('NOT_FOUND', 'Cadastro de mototáxi não encontrado.');
      }
      assertCourierAccess(actor, mototaxi);

      if (!mototaxi.disponivelOnline) {
        throw new DomainError(
          'COURIER_OFFLINE',
          'Fique Online antes de aceitar corridas disponíveis.'
        );
      }

      const ride = draft.deliveryRides.find((r) => r.id === rideId);
      if (!ride) {
        throw new DomainError('NOT_FOUND', 'Corrida não encontrada.');
      }

      if (
        ride.statusCorrida !== 'SOLICITADA' ||
        ride.mototaxiId !== null ||
        ride.version !== expectedVersion
      ) {
        throw new DomainError(
          'RACE_CONFLICT',
          'Esta corrida já foi aceita por outro mototáxi parceiro.'
        );
      }

      assertDeliveryTransition(ride.statusCorrida, 'ACEITA');
      ride.mototaxiId = mototaxi.id;
      ride.statusCorrida = 'ACEITA';
      ride.aceitaEm = nowIso;
      ride.version += 1;

      return { ...ride };
    });
  }

  advanceDeliveryRide(
    actor: User,
    rideId: string,
    nextStatus: DeliveryRideStatus,
    deliveryPin?: string
  ): DeliveryRide {
    assertPermission(actor, 'UPDATE_DELIVERY_ROUTE');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const mototaxi = draft.mototaxis.find((m) => m.usuarioId === actor.id);
      if (!mototaxi) {
        throw new DomainError('NOT_FOUND', 'Cadastro de mototáxi não encontrado.');
      }
      assertCourierAccess(actor, mototaxi);

      const ride = draft.deliveryRides.find((r) => r.id === rideId);
      if (!ride) {
        throw new DomainError('NOT_FOUND', 'Corrida não encontrada.');
      }
      if (ride.mototaxiId !== mototaxi.id) {
        throw new DomainError(
          'FORBIDDEN',
          'Você só pode atualizar corridas atribuídas a você.'
        );
      }

      assertDeliveryTransition(ride.statusCorrida, nextStatus);
      const order = draft.orders.find((o) => o.id === ride.pedidoId);

      // Verify 4-digit delivery PIN before marking ENTREGUE
      if (nextStatus === 'ENTREGUE' && order?.deliveryPin) {
        if (!deliveryPin || deliveryPin.trim() !== order.deliveryPin) {
          throw new DomainError(
            'VALIDATION_ERROR',
            'PIN de confirmação inválido. Solicite o código de 4 dígitos ao cliente no ato da entrega.'
          );
        }
      }

      ride.statusCorrida = nextStatus;
      ride.version += 1;

      if (nextStatus === 'SOLICITADA') {
        ride.mototaxiId = null;
        ride.aceitaEm = undefined;
      } else if (nextStatus === 'RETIRADA_NA_LOJA') {
        ride.coletadaEm = nowIso;
        if (order && order.statusPedido === 'AGUARDANDO_MOTOTAXI') {
          order.statusPedido = 'EM_ROTA';
          order.version += 1;
        }
      } else if (nextStatus === 'EM_DESLOCAMENTO') {
        if (order && order.statusPedido === 'AGUARDANDO_MOTOTAXI') {
          order.statusPedido = 'EM_ROTA';
          order.version += 1;
        }
      } else if (nextStatus === 'ENTREGUE') {
        ride.entregueEm = nowIso;
        if (order && order.statusPedido !== 'CONCLUIDO') {
          order.statusPedido = 'CONCLUIDO';
          order.version += 1;
        }

        const payoutExists = draft.courierPayouts.some((p) => p.corridaId === ride.id);
        if (!payoutExists) {
          const payout: CourierPayout = {
            id: this.ids.next('pay'),
            corridaId: ride.id,
            pedidoId: ride.pedidoId,
            mototaxiId: mototaxi.id,
            valorCentavos: ride.valorCorridaCentavos,
            chavePixSnapshot: mototaxi.chavePix,
            status: 'PENDENTE',
            criadoEm: nowIso,
          };
          draft.courierPayouts.unshift(payout);
        }
      }

      return { ...ride };
    });
  }

  markCourierPayoutPaid(
    actor: User,
    payoutId: string,
    comprovanteRef?: string
  ): CourierPayout {
    assertPermission(actor, 'MANAGE_PLANS_AND_CONFIG');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const payout = draft.courierPayouts.find((p) => p.id === payoutId);
      if (!payout) {
        throw new DomainError('NOT_FOUND', 'Repasse de mototáxi não encontrado.');
      }
      payout.status = 'PAGO';
      payout.pagoEm = nowIso;
      payout.comprovanteRef = comprovanteRef?.trim() || `PIX-${payout.id.slice(-6).toUpperCase()}`;
      this.recordAudit(draft, actor.id, 'REPASSE_MOTOTAXI_PAGO', payout.id, payout.comprovanteRef, nowIso);
      return { ...payout };
    });
  }

  createProductDraft(actor: User, rawInput: unknown): Product {
    const input = parseOrThrow(CreateProductDraftSchema, rawInput);
    assertPermission(actor, 'MANAGE_STORE_CATALOG');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      assertStoreAccess(actor, draft.storeMembers, input.lojaId);
      const store = draft.stores.find((s) => s.id === input.lojaId);
      if (!store || store.statusAprovacao !== 'APROVADO') {
        throw new DomainError(
          'STORE_NOT_APPROVED',
          'Somente lojas aprovadas pela EAREC podem publicar peças.'
        );
      }

      const productId = this.ids.next('prod');
      const isAdmin = actor.perfil === 'ADMIN_EAREC';
      const statusMidia = isAdmin
        ? 'CURADORIA_EAREC'
        : draft.config.permitirPublicacaoPreviaImediata
          ? 'PREVIA_LOJISTA'
          : 'EM_FILA_REVISAO';

      const product: Product = {
        id: productId,
        lojaId: input.lojaId,
        categoria: input.categoria,
        titulo: input.titulo,
        descricao: input.descricao,
        precoCentavos: input.precoCentavos,
        statusMidia,
        observacaoCuradoria: input.observacaoCuradoria,
        ativo: true,
        criadoEm: nowIso,
      };

      draft.products.unshift(product);

      input.variacoes.forEach((v, idx) => {
        const variantId = this.ids.next('var');
        const sku = `${slugify(input.titulo).slice(0, 6).toUpperCase()}-${v.tamanhoOuNumeracao.toUpperCase()}-${idx + 1}`;
        draft.variants.push({
          id: variantId,
          produtoId: productId,
          sku,
          tamanhoOuNumeracao: v.tamanhoOuNumeracao,
          cor: v.cor,
          estampa: v.estampa,
          estoqueDisponivel: v.estoqueDisponivel,
          estoqueReservado: 0,
          version: 1,
        });
        if (v.estoqueDisponivel > 0) {
          draft.stockMovements.unshift({
            id: this.ids.next('mov'),
            variacaoId: variantId,
            deltaDisponivel: v.estoqueDisponivel,
            deltaReservado: 0,
            motivo: 'CADASTRO_INICIAL',
            atorUsuarioId: actor.id,
            referenciaId: productId,
            criadoEm: nowIso,
          });
        }
      });

      input.midias.forEach((m, idx) => {
        const mediaItem: ProductMedia = {
          id: this.ids.next('med'),
          produtoId: productId,
          tipo: m.tipo,
          url: m.url,
          posterUrl: m.posterUrl,
          origemCuradoria: isAdmin ? 'EAREC' : 'LOJISTA',
          ordem: idx + 1,
        };
        draft.media.push(mediaItem);
      });

      return { ...product };
    });
  }

  updateProduct(actor: User, rawInput: unknown): Product {
    const input = parseOrThrow(UpdateProductSchema, rawInput);
    assertPermission(actor, 'MANAGE_STORE_CATALOG');

    return this.repo.transact((draft) => {
      const product = draft.products.find((p) => p.id === input.produtoId);
      if (!product) {
        throw new DomainError('NOT_FOUND', 'Peça não encontrada.');
      }
      assertStoreAccess(actor, draft.storeMembers, product.lojaId);

      if (input.titulo !== undefined) product.titulo = input.titulo;
      if (input.descricao !== undefined) product.descricao = input.descricao;
      if (input.precoCentavos !== undefined) product.precoCentavos = input.precoCentavos;
      if (input.categoria !== undefined) product.categoria = input.categoria;
      if (input.ativo !== undefined) product.ativo = input.ativo;

      this.recordAudit(draft, actor.id, 'PRODUTO_ATUALIZADO', product.id, product.titulo);
      return { ...product };
    });
  }

  addProductVariant(actor: User, rawInput: unknown): ProductVariant {
    const input = parseOrThrow(AddProductVariantSchema, rawInput);
    assertPermission(actor, 'MANAGE_STORE_CATALOG');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const product = draft.products.find((p) => p.id === input.produtoId);
      if (!product) {
        throw new DomainError('NOT_FOUND', 'Peça não encontrada.');
      }
      assertStoreAccess(actor, draft.storeMembers, product.lojaId);

      const existingCount = draft.variants.filter((v) => v.produtoId === product.id).length;
      const variant: ProductVariant = {
        id: this.ids.next('var'),
        produtoId: product.id,
        sku: `${slugify(product.titulo).slice(0, 6).toUpperCase()}-${input.tamanhoOuNumeracao.toUpperCase()}-${existingCount + 1}`,
        tamanhoOuNumeracao: input.tamanhoOuNumeracao,
        cor: input.cor,
        estampa: input.estampa,
        estoqueDisponivel: input.estoqueDisponivel,
        estoqueReservado: 0,
        version: 1,
      };
      draft.variants.push(variant);

      if (variant.estoqueDisponivel > 0) {
        draft.stockMovements.unshift({
          id: this.ids.next('mov'),
          variacaoId: variant.id,
          deltaDisponivel: variant.estoqueDisponivel,
          deltaReservado: 0,
          motivo: 'CADASTRO_INICIAL',
          atorUsuarioId: actor.id,
          referenciaId: product.id,
          criadoEm: nowIso,
        });
      }

      return { ...variant };
    });
  }

  submitStoreApplication(rawInput: unknown): Store {
    const input = parseOrThrow(StoreApplicationSchema, rawInput);
    const now = this.clock.now();
    const nowIso = now.toISOString();

    return this.repo.transact((draft) => {
      const plan = draft.plans.find((p) => p.id === input.planoId);
      if (!plan) {
        throw new DomainError('NOT_FOUND', 'Plano comercial selecionado não existe.');
      }

      const userId = this.ids.next('usr');
      const storeId = this.ids.next('store');
      const baseSlug = slugify(input.nomeFantasia);
      const uniqueSlug = draft.stores.some((s) => s.slug === baseSlug)
        ? `${baseSlug}-${storeId.slice(-4)}`
        : baseSlug;

      const user: User = {
        id: userId,
        nome: input.nomeResponsavel,
        telefoneWhatsapp: input.whatsappComercial,
        perfil: 'LOJISTA_GESTOR',
        statusConta: 'PENDENTE',
        criadoEm: nowIso,
      };

      const store: Store = {
        id: storeId,
        usuarioGestorId: userId,
        slug: uniqueSlug,
        nomeFantasia: input.nomeFantasia,
        razaoSocial: input.razaoSocial,
        cnpjOuCpf: input.cnpjOuCpf,
        categoriaPrincipal: input.categoriaPrincipal,
        endereco: input.endereco,
        bairro: input.bairro,
        referenciaViaduto: input.referenciaViaduto,
        whatsappComercial: input.whatsappComercial,
        referenciasComerciais: input.referenciasComerciais,
        statusAprovacao: 'PENDENTE',
        planoId: plan.id,
        criadoEm: nowIso,
      };

      const member: StoreMember = {
        id: this.ids.next('mem'),
        lojaId: storeId,
        usuarioId: userId,
        papel: 'GESTOR',
        ativo: true,
      };

      const sub: StoreSubscription = {
        id: this.ids.next('sub'),
        lojaId: storeId,
        planoId: plan.id,
        status: 'PENDENTE_PAGAMENTO',
        taxaAdesaoPaga: plan.taxaAdesaoCentavos === 0,
        proximoVencimento: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
      };

      draft.users.push(user);
      draft.stores.unshift(store);
      draft.storeMembers.push(member);
      draft.subscriptions.push(sub);
      draft.lgpdConsents.unshift({
        id: this.ids.next('lgpd'),
        usuarioId: userId,
        identificador: input.cnpjOuCpf,
        tipo: 'LOJA',
        versaoTermos: TERMS_VERSION,
        aceitoEm: nowIso,
      });

      return { ...store };
    });
  }

  submitMototaxiApplication(rawInput: unknown): Mototaxi {
    const input = parseOrThrow(MototaxiApplicationSchema, rawInput);
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const userId = this.ids.next('usr');
      const mototaxiId = this.ids.next('moto');

      const user: User = {
        id: userId,
        nome: input.nomeExibicao,
        telefoneWhatsapp: input.telefoneWhatsapp,
        perfil: 'MOTOTAXI_PARCEIRO',
        statusConta: 'PENDENTE',
        criadoEm: nowIso,
      };

      const mototaxi: Mototaxi = {
        id: mototaxiId,
        usuarioId: userId,
        nomeExibicao: input.nomeExibicao,
        telefoneWhatsapp: input.telefoneWhatsapp,
        veiculoModelo: input.veiculoModelo,
        placaOuIdentificacao: input.placaOuIdentificacao,
        cnhNumero: input.cnhNumero,
        crlvIdentificacao: input.crlvIdentificacao,
        meiCnpj: input.meiCnpj?.trim() || undefined,
        chavePix: input.chavePix,
        statusAprovacao: 'PENDENTE',
        disponivelOnline: false,
        criadoEm: nowIso,
      };

      draft.users.push(user);
      draft.mototaxis.unshift(mototaxi);
      draft.lgpdConsents.unshift({
        id: this.ids.next('lgpd'),
        usuarioId: userId,
        identificador: input.cnhNumero,
        tipo: 'MOTOTAXI',
        versaoTermos: TERMS_VERSION,
        aceitoEm: nowIso,
      });

      return { ...mototaxi };
    });
  }

  reviewStoreApproval(
    actor: User,
    storeId: string,
    nextStatus: ApprovalStatus,
    motivo?: string
  ): Store {
    assertPermission(actor, 'APPROVE_ONBOARDING');

    return this.repo.transact((draft) => {
      const store = draft.stores.find((s) => s.id === storeId);
      if (!store) {
        throw new DomainError('NOT_FOUND', 'Loja não encontrada.');
      }
      assertApprovalTransition(store.statusAprovacao, nextStatus);

      store.statusAprovacao = nextStatus;
      store.motivoRevisao = motivo?.trim() || undefined;

      const gestor = draft.users.find((u) => u.id === store.usuarioGestorId);
      if (gestor) {
        gestor.statusConta =
          nextStatus === 'APROVADO'
            ? 'ATIVO'
            : nextStatus === 'SUSPENSO' || nextStatus === 'RECUSADO'
              ? 'SUSPENSO'
              : 'PENDENTE';
      }

      if (nextStatus === 'APROVADO') {
        const sub = draft.subscriptions.find((s) => s.lojaId === store.id);
        if (sub && sub.status === 'PENDENTE_PAGAMENTO') {
          sub.status = 'ATIVA';
          sub.taxaAdesaoPaga = true;
        }
      }

      this.recordAudit(draft, actor.id, `LOJA_${nextStatus}`, store.id, store.nomeFantasia);
      return { ...store };
    });
  }

  reviewMototaxiApproval(
    actor: User,
    mototaxiId: string,
    nextStatus: ApprovalStatus,
    motivo?: string
  ): Mototaxi {
    assertPermission(actor, 'APPROVE_ONBOARDING');

    return this.repo.transact((draft) => {
      const mototaxi = draft.mototaxis.find((m) => m.id === mototaxiId);
      if (!mototaxi) {
        throw new DomainError('NOT_FOUND', 'Mototáxi não encontrado.');
      }
      assertApprovalTransition(mototaxi.statusAprovacao, nextStatus);

      mototaxi.statusAprovacao = nextStatus;
      mototaxi.motivoRevisao = motivo?.trim() || undefined;
      if (nextStatus !== 'APROVADO') {
        mototaxi.disponivelOnline = false;
      }

      const user = draft.users.find((u) => u.id === mototaxi.usuarioId);
      if (user) {
        user.statusConta =
          nextStatus === 'APROVADO'
            ? 'ATIVO'
            : nextStatus === 'SUSPENSO' || nextStatus === 'RECUSADO'
              ? 'SUSPENSO'
              : 'PENDENTE';
      }

      this.recordAudit(draft, actor.id, `MOTOTAXI_${nextStatus}`, mototaxi.id, mototaxi.nomeExibicao);
      return { ...mototaxi };
    });
  }

  curateProductMedia(actor: User, rawInput: unknown): Product {
    const input = parseOrThrow(CurateProductMediaSchema, rawInput);
    assertPermission(actor, 'CURATE_MEDIA');

    return this.repo.transact((draft) => {
      const product = draft.products.find((p) => p.id === input.produtoId);
      if (!product) {
        throw new DomainError('NOT_FOUND', 'Produto não encontrado.');
      }

      assertMediaCurationTransition(product.statusMidia, input.nextStatus);
      product.statusMidia = input.nextStatus;
      if (input.observacaoCuradoria !== undefined) {
        product.observacaoCuradoria = input.observacaoCuradoria || undefined;
      }

      if (input.novaMidiaUrl && input.novaMidiaUrl.length > 0) {
        const tipo = input.novaMidiaTipo ?? 'FOTO';
        const existingOrders = draft.media
          .filter((m) => m.produtoId === product.id)
          .map((m) => m.ordem);
        const maxOrder = existingOrders.length > 0 ? Math.max(...existingOrders) : 0;

        if (input.nextStatus === 'CURADORIA_EAREC' && tipo === 'FOTO') {
          for (const m of draft.media) {
            if (m.produtoId === product.id) {
              m.ordem += 1;
            }
          }
          draft.media.unshift({
            id: this.ids.next('med'),
            produtoId: product.id,
            tipo,
            url: input.novaMidiaUrl,
            origemCuradoria: 'EAREC',
            ordem: 1,
          });
        } else {
          draft.media.push({
            id: this.ids.next('med'),
            produtoId: product.id,
            tipo,
            url: input.novaMidiaUrl,
            posterUrl:
              tipo === 'VIDEO'
                ? draft.media.find((m) => m.produtoId === product.id && m.tipo === 'FOTO')?.url
                : undefined,
            origemCuradoria: 'EAREC',
            ordem: maxOrder + 1,
          });
        }
      } else if (input.nextStatus === 'CURADORIA_EAREC') {
        for (const m of draft.media) {
          if (m.produtoId === product.id) {
            m.origemCuradoria = 'EAREC';
          }
        }
      }

      this.recordAudit(draft, actor.id, `CURADORIA_${input.nextStatus}`, product.id, product.titulo);
      return { ...product };
    });
  }

  updatePlatformConfig(actor: User, rawInput: unknown): PlatformConfig {
    const input = parseOrThrow(UpdatePlatformConfigSchema, rawInput);
    assertPermission(actor, 'MANAGE_PLANS_AND_CONFIG');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      draft.config = {
        id: 1,
        ...input,
        atualizadoEm: nowIso,
      };
      this.recordAudit(draft, actor.id, 'CONFIG_ATUALIZADA', '1', undefined, nowIso);
      return { ...draft.config };
    });
  }

  upsertCommercialPlan(actor: User, rawInput: unknown): CommercialPlan {
    const input = parseOrThrow(UpsertCommercialPlanSchema, rawInput);
    assertPermission(actor, 'MANAGE_PLANS_AND_CONFIG');

    return this.repo.transact((draft) => {
      if (input.id) {
        const existing = draft.plans.find((p) => p.id === input.id);
        if (!existing) {
          throw new DomainError('NOT_FOUND', 'Plano comercial não encontrado.');
        }
        Object.assign(existing, input);
        return { ...existing };
      }

      const plan: CommercialPlan = {
        id: this.ids.next('plan'),
        nome: input.nome,
        descricao: input.descricao,
        mensalidadeCentavos: input.mensalidadeCentavos,
        taxaAdesaoCentavos: input.taxaAdesaoCentavos,
        cotaProducoesEarecMes: input.cotaProducoesEarecMes,
        destaqueVitrine: input.destaqueVitrine,
        ativo: input.ativo,
      };
      draft.plans.push(plan);
      return { ...plan };
    });
  }

  updateStoreSubscription(
    actor: User,
    storeId: string,
    planoId: string,
    subStatus?: StoreSubscription['status']
  ): StoreSubscription {
    assertPermission(actor, 'MANAGE_PLANS_AND_CONFIG');

    return this.repo.transact((draft) => {
      const store = draft.stores.find((s) => s.id === storeId);
      const plan = draft.plans.find((p) => p.id === planoId);
      if (!store || !plan) {
        throw new DomainError('NOT_FOUND', 'Loja ou plano não encontrado.');
      }

      store.planoId = plan.id;
      let sub = draft.subscriptions.find((s) => s.lojaId === store.id);
      if (!sub) {
        sub = {
          id: this.ids.next('sub'),
          lojaId: store.id,
          planoId: plan.id,
          status: subStatus ?? 'ATIVA',
          taxaAdesaoPaga: true,
          proximoVencimento: new Date(this.clock.now().getTime() + 30 * 86_400_000).toISOString(),
        };
        draft.subscriptions.push(sub);
      } else {
        sub.planoId = plan.id;
        if (subStatus) {
          sub.status = subStatus;
        }
      }
      return { ...sub };
    });
  }

  addStoreSeller(actor: User, rawInput: unknown): { user: User; member: StoreMember } {
    const input = parseOrThrow(AddStoreSellerSchema, rawInput);
    assertPermission(actor, 'MANAGE_STORE_TEAM');
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      assertStoreAccess(actor, draft.storeMembers, input.lojaId, { requireManager: true });

      const user: User = {
        id: this.ids.next('usr'),
        nome: input.nome,
        telefoneWhatsapp: input.telefoneWhatsapp,
        perfil: 'VENDEDOR_BALCAO',
        statusConta: 'ATIVO',
        criadoEm: nowIso,
      };

      const member: StoreMember = {
        id: this.ids.next('mem'),
        lojaId: input.lojaId,
        usuarioId: user.id,
        papel: 'VENDEDOR',
        ativo: true,
      };

      draft.users.push(user);
      draft.storeMembers.push(member);

      return { user: { ...user }, member: { ...member } };
    });
  }

  toggleStoreSellerActive(actor: User, lojaId: string, memberId: string): StoreMember {
    assertPermission(actor, 'MANAGE_STORE_TEAM');

    return this.repo.transact((draft) => {
      assertStoreAccess(actor, draft.storeMembers, lojaId, { requireManager: true });

      const member = draft.storeMembers.find(
        (m) => m.id === memberId && m.lojaId === lojaId
      );
      if (!member) {
        throw new DomainError('NOT_FOUND', 'Membro da equipe não encontrado.');
      }
      if (member.papel === 'GESTOR') {
        throw new DomainError('FORBIDDEN', 'Não é permitido desativar o gestor principal da loja.');
      }

      member.ativo = !member.ativo;
      const user = draft.users.find((u) => u.id === member.usuarioId);
      if (user) {
        user.statusConta = member.ativo ? 'ATIVO' : 'SUSPENSO';
      }
      return { ...member };
    });
  }

  requestLgpdDataDeletion(actor: User): { anonymizedAt: string } {
    const nowIso = this.clock.now().toISOString();

    return this.repo.transact((draft) => {
      const user = draft.users.find((u) => u.id === actor.id);
      if (!user) {
        throw new DomainError('NOT_FOUND', 'Usuário não encontrado.');
      }
      const oldPhone = normalizeWhatsAppDigits(user.telefoneWhatsapp);
      user.nome = 'Titular Anonimizado (LGPD)';
      user.telefoneWhatsapp = '00000000000';
      user.email = undefined;
      user.statusConta = 'SUSPENSO';

      for (const order of draft.orders) {
        if (normalizeWhatsAppDigits(order.clienteWhatsapp) === oldPhone) {
          order.clienteNome = 'Cliente Anonimizado';
          order.clienteWhatsapp = '00000000000';
          order.enderecoEntrega = undefined;
        }
      }

      this.recordAudit(draft, actor.id, 'LGPD_ANONIMIZACAO', actor.id, undefined, nowIso);
      return { anonymizedAt: nowIso };
    });
  }

  viewStoreFinancialSummary(actor: User, lojaId: string): {
    subscription: StoreSubscription | undefined;
    plan: CommercialPlan | undefined;
    totalApprovedSalesCentavos: number;
  } {
    assertPermission(actor, 'VIEW_STORE_FINANCE');
    const state = this.repo.getState();
    assertStoreAccess(actor, state.storeMembers, lojaId, { requireManager: true });

    const subscription = state.subscriptions.find((s) => s.lojaId === lojaId);
    const plan = subscription
      ? state.plans.find((p) => p.id === subscription.planoId)
      : undefined;

    const totalApprovedSalesCentavos = state.orders
      .filter(
        (o) =>
          o.lojaId === lojaId &&
          o.pagamentoStatus === 'APROVADO' &&
          o.statusPedido !== 'CANCELADO'
      )
      .reduce((acc, o) => acc + o.valorSubtotalCentavos, 0);

    return { subscription, plan, totalApprovedSalesCentavos };
  }
}
