'use client';

import { useMemo, useState } from 'react';
import { Minus, Plus, Search, Xmark } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { RbacNotice } from '@/components/layout/RbacNotice';
import { MerchantNav } from '@/components/merchant/MerchantNav';
import {
  Button,
  Input,
  Kicker,
  Label,
  Segmented,
  Select,
  StatusText,
} from '@/components/ui/primitives';
import { useCountdown } from '@/hooks/useCountdown';
import { useOperationalAlerts } from '@/hooks/useOperationalAlerts';
import type { StockReservation } from '@/domain/entities/types';
import { formatViaductZoneLabel } from '@/domain/policies/freightPolicy';
import { ORDER_STATUS_META } from '@/domain/state-machines/orderMachine';
import { formatBRL } from '@/domain/value-objects/money';

function ReservationCard({
  reservation,
  productTitle,
  variantLabel,
  onConvert,
  onRelease,
}: {
  reservation: StockReservation;
  productTitle: string;
  variantLabel: string;
  onConvert: () => void;
  onRelease: () => void;
}) {
  const { remainingMs, formatted, isExpired } = useCountdown(reservation.expiraEm);
  const isUrgent = isExpired || remainingMs < 5 * 60_000;

  return (
    <div className="space-y-4 border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ivory">{productTitle}</p>
          <p className="mt-0.5 text-[12px] text-muted">
            {variantLabel} · {reservation.quantidade} un. · {reservation.clienteReferencia}
          </p>
        </div>
        <span
          className={`shrink-0 text-sm font-medium tabular-nums ${
            isUrgent ? 'text-accent' : 'text-champagne'
          }`}
        >
          {isExpired ? 'Expirando' : formatted}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Button variant="primary" onClick={onConvert}>
          Efetivar venda
        </Button>
        <Button variant="secondary" onClick={onRelease}>
          Liberar
        </Button>
      </div>
    </div>
  );
}

export default function LojistaBalcaoPage() {
  const { state, activeUser, activeStoreId, dispatchAction } = useEamoda();
  const [tab, setTab] = useState<'ESTOQUE' | 'RESERVAS' | 'PEDIDOS'>('ESTOQUE');
  const [search, setSearch] = useState('');
  const [reserveModalVariantId, setReserveModalVariantId] = useState<string | null>(null);
  const [reserveCustomer, setReserveCustomer] = useState('');
  const [reserveQty, setReserveQty] = useState(1);

  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [exchangeFromId, setExchangeFromId] = useState('');
  const [exchangeToId, setExchangeToId] = useState('');
  const [exchangeReason, setExchangeReason] = useState('');

  const isMerchantRole =
    activeUser?.perfil === 'LOJISTA_GESTOR' || activeUser?.perfil === 'VENDEDOR_BALCAO';

  const store = useMemo(
    () => (activeStoreId ? state.stores.find((s) => s.id === activeStoreId) : undefined),
    [state.stores, activeStoreId]
  );

  const storeProducts = useMemo(
    () => (store ? state.products.filter((p) => p.lojaId === store.id) : []),
    [state.products, store]
  );

  const allStoreVariants = useMemo(() => {
    const prodMap = new Map(storeProducts.map((p) => [p.id, p]));
    return state.variants
      .filter((v) => prodMap.has(v.produtoId))
      .map((v) => ({ variant: v, product: prodMap.get(v.produtoId)! }));
  }, [state.variants, storeProducts]);

  const storeVariants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allStoreVariants.filter(({ variant, product }) => {
      if (!q) return true;
      return (
        product.titulo.toLowerCase().includes(q) ||
        variant.tamanhoOuNumeracao.toLowerCase().includes(q) ||
        variant.cor.toLowerCase().includes(q) ||
        variant.sku.toLowerCase().includes(q)
      );
    });
  }, [allStoreVariants, search]);

  const activeReservations = useMemo(
    () =>
      store
        ? state.reservations.filter((r) => r.lojaId === store.id && r.status === 'ATIVA')
        : [],
    [state.reservations, store]
  );

  const storeOrders = useMemo(
    () => (store ? state.orders.filter((o) => o.lojaId === store.id) : []),
    [state.orders, store]
  );

  const { soundEnabled, toggleSound } = useOperationalAlerts(
    storeOrders.length,
    'pedidos_loja'
  );

  if (!isMerchantRole || !store || !activeUser) {
    return (
      <RbacNotice
        title="Painel da loja e balcão"
        description="Alterne para Lojista Gestor ou Vendedor de Balcão para ajustar estoque, gerenciar reservas e chamar mototáxi."
        suggestedUserId="usr_vendedor_lucas"
        suggestedLabel="Vendedor Lucas"
      />
    );
  }

  const handleQuickReserveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reserveModalVariantId) return;

    const created = await dispatchAction(
      'createReservation',
      {
        lojaId: store.id,
        variacaoId: reserveModalVariantId,
        quantidade: reserveQty,
        clienteReferencia: reserveCustomer,
      },
      'Reserva temporária criada. Item retirado da vitrine imediata.'
    );

    if (created) {
      setReserveModalVariantId(null);
      setReserveCustomer('');
      setReserveQty(1);
      setTab('RESERVAS');
    }
  };

  const handleExchangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await dispatchAction(
      'exchangeVariantStock',
      {
        lojaId: store.id,
        fromVariantId: exchangeFromId,
        toVariantId: exchangeToId,
        quantidade: 1,
        motivo: exchangeReason || 'Troca de tamanho no balcão',
      },
      'Troca de tamanho registrada no estoque.'
    );
    if (res) {
      setExchangeOpen(false);
      setExchangeReason('');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Kicker>
            {activeUser.perfil === 'LOJISTA_GESTOR' ? 'Gestor da loja' : 'Operador de balcão'}
          </Kicker>
          <h1 className="mt-1 font-serif text-3xl font-normal text-ivory">
            {store.nomeFantasia}
          </h1>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <button
            type="button"
            onClick={toggleSound}
            className="text-[12px] text-muted underline decoration-line underline-offset-4 hover:text-ivory"
          >
            Alerta sonoro: {soundEnabled ? 'Ligado' : 'Silenciado'}
          </button>
          <MerchantNav />
        </div>
      </div>

      <Segmented
        options={[
          { value: 'ESTOQUE' as const, label: 'Estoque' },
          { value: 'RESERVAS' as const, label: `Reservas (${activeReservations.length})` },
          { value: 'PEDIDOS' as const, label: `Pedidos (${storeOrders.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      {/* TAB 1: ESTOQUE RÁPIDO (+ / -) */}
      {tab === 'ESTOQUE' && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <Search
                width={16}
                height={16}
                strokeWidth={1.3}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar peça, tamanho, cor ou SKU..."
                className="pl-10"
              />
            </div>

            {allStoreVariants.length >= 2 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setExchangeFromId(allStoreVariants[0]?.variant.id ?? '');
                  setExchangeToId(allStoreVariants[1]?.variant.id ?? '');
                  setExchangeOpen(true);
                }}
              >
                Trocar tamanho / variação
              </Button>
            )}
          </div>

          <div className="divide-y divide-line border-y border-line">
            {storeVariants.map(({ variant, product }) => (
              <div
                key={variant.id}
                className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ivory">
                    {product.titulo}
                  </p>
                  <p className="mt-1 text-[12px] text-muted tabular-nums">
                    {variant.tamanhoOuNumeracao} · {variant.cor} · {variant.sku}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={variant.estoqueDisponivel <= 0}
                      onClick={() =>
                        void dispatchAction(
                          'adjustVariantStock',
                          {
                            variacaoId: variant.id,
                            delta: -1,
                            expectedVersion: variant.version,
                          },
                          `Baixa de 1 un. (${product.titulo} · ${variant.tamanhoOuNumeracao})`
                        )
                      }
                      aria-label={`Reduzir estoque de ${product.titulo} ${variant.tamanhoOuNumeracao}`}
                      className="flex h-11 w-11 items-center justify-center border border-line text-ivory transition-colors hover:border-ivory/60 disabled:opacity-35"
                    >
                      <Minus width={18} height={18} strokeWidth={1.3} />
                    </button>

                    <div className="min-w-[68px] text-center">
                      <p className="text-[18px] font-medium text-ivory tabular-nums">
                        {variant.estoqueDisponivel}
                      </p>
                      <p className="text-[11px] text-muted tabular-nums">
                        {variant.estoqueReservado > 0
                          ? `Res. ${variant.estoqueReservado}`
                          : 'Disp.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void dispatchAction(
                          'adjustVariantStock',
                          {
                            variacaoId: variant.id,
                            delta: 1,
                            expectedVersion: variant.version,
                          },
                          `Entrada de 1 un. (${product.titulo} · ${variant.tamanhoOuNumeracao})`
                        )
                      }
                      aria-label={`Adicionar estoque de ${product.titulo} ${variant.tamanhoOuNumeracao}`}
                      className="flex h-11 w-11 items-center justify-center bg-ivory text-ink transition-colors hover:bg-white"
                    >
                      <Plus width={18} height={18} strokeWidth={1.3} />
                    </button>
                  </div>

                  <Button
                    variant="secondary"
                    disabled={variant.estoqueDisponivel <= 0}
                    onClick={() => {
                      setReserveModalVariantId(variant.id);
                      setReserveQty(1);
                    }}
                  >
                    Reservar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: RESERVAS TEMPORÁRIAS */}
      {tab === 'RESERVAS' && (
        <section className="space-y-4">
          <p className="border-b border-line pb-3 text-[12px] text-muted tabular-nums">
            Expiração automática configurada: <span className="text-ivory">{state.config.reservaTtlMinutos} min</span>
          </p>

          {activeReservations.length === 0 ? (
            <div className="border border-line bg-surface p-8 text-center text-sm text-muted">
              Nenhuma reserva temporária ativa no momento.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {activeReservations.map((res) => {
                const variant = state.variants.find((v) => v.id === res.variacaoId);
                const product = variant
                  ? state.products.find((p) => p.id === variant.produtoId)
                  : undefined;

                return (
                  <ReservationCard
                    key={res.id}
                    reservation={res}
                    productTitle={product?.titulo ?? 'Peça'}
                    variantLabel={
                      variant ? `${variant.tamanhoOuNumeracao} · ${variant.cor}` : ''
                    }
                    onConvert={() =>
                      void dispatchAction(
                        'convertReservationToSale',
                        { reservationId: res.id },
                        'Venda efetivada.'
                      )
                    }
                    onRelease={() =>
                      void dispatchAction(
                        'releaseReservation',
                        { reservationId: res.id },
                        'Reserva liberada de volta para a vitrine.'
                      )
                    }
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: PEDIDOS & CHAMADO DE MOTOTÁXI */}
      {tab === 'PEDIDOS' && (
        <section className="divide-y divide-line border-y border-line">
          {storeOrders.map((order) => {
            const items = state.orderItems.filter((i) => i.pedidoId === order.id);
            const ride = state.deliveryRides.find((r) => r.pedidoId === order.id);
            const meta = ORDER_STATUS_META[order.statusPedido];

            return (
              <div key={order.id} className="space-y-4 py-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-[12px] text-muted tabular-nums">
                        #{order.codigo}
                      </span>
                      <StatusText tone={meta.tone}>{meta.label}</StatusText>
                      <span className="text-[11px] uppercase tracking-[0.14em] text-muted">
                        {order.canalCheckout}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-ivory">
                      {order.clienteNome} · {order.clienteWhatsapp}
                    </p>
                    <p className="text-[12px] text-muted">
                      {formatViaductZoneLabel(order.tipoEntrega, order.zonaViaduto, state.config)}
                      {order.enderecoEntrega ? ` — ${order.enderecoEntrega}` : ''}
                    </p>
                  </div>

                  <p className="text-base font-medium text-ivory tabular-nums">
                    {formatBRL(order.valorTotalCentavos)}
                  </p>
                </div>

                <div className="border-l border-line pl-3 text-[12px] text-muted">
                  {items.map((i) => (
                    <div key={i.id} className="flex justify-between py-0.5">
                      <span>
                        {i.quantidade}x {i.tituloSnapshot} ({i.variacaoSnapshot})
                      </span>
                      <span className="tabular-nums">
                        {formatBRL(i.precoUnitarioCentavos * i.quantidade)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {(order.statusPedido === 'CRIADO_AGUARDANDO_LOJA' ||
                    order.statusPedido === 'RESERVADO') && (
                    <>
                      <Button
                        variant="primary"
                        onClick={() =>
                          void dispatchAction(
                            'advanceOrderStatus',
                            { orderId: order.id, nextStatus: 'PAGO_EM_PREPARO' },
                            'Pagamento confirmado e pedido em preparo.'
                          )
                        }
                      >
                        Confirmar venda e preparar
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          void dispatchAction(
                            'advanceOrderStatus',
                            { orderId: order.id, nextStatus: 'CANCELADO' },
                            'Pedido cancelado e peças devolvidas ao estoque.'
                          )
                        }
                      >
                        Cancelar
                      </Button>
                    </>
                  )}

                  {order.statusPedido === 'PAGO_EM_PREPARO' &&
                    order.tipoEntrega === 'RETIRADA' && (
                      <Button
                        variant="primary"
                        onClick={() =>
                          void dispatchAction(
                            'advanceOrderStatus',
                            { orderId: order.id, nextStatus: 'PRONTO_RETIRADA' },
                            'Pedido marcado como pronto para retirada.'
                          )
                        }
                      >
                        Pronto para retirada
                      </Button>
                    )}

                  {order.statusPedido === 'PRONTO_RETIRADA' && (
                    <Button
                      variant="primary"
                      onClick={() =>
                        void dispatchAction(
                          'advanceOrderStatus',
                          { orderId: order.id, nextStatus: 'CONCLUIDO' },
                          'Retirada concluída.'
                        )
                      }
                    >
                      Confirmar retirada no balcão
                    </Button>
                  )}

                  {order.statusPedido === 'PAGO_EM_PREPARO' &&
                    order.tipoEntrega === 'ENTREGA' &&
                    !ride && (
                      <Button
                        variant="accent"
                        onClick={() =>
                          void dispatchAction(
                            'dispatchMototaxi',
                            { orderId: order.id },
                            'Chamado enviado aos mototáxis online.'
                          )
                        }
                      >
                        Chamar mototáxi — {formatBRL(order.valorFreteCentavos)}
                      </Button>
                    )}

                  {ride && (
                    <span className="text-[12px] text-muted">
                      Corrida: <span className="text-ivory">{ride.statusCorrida}</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Quick Reserve Modal */}
      {reserveModalVariantId && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <form
            onSubmit={handleQuickReserveSubmit}
            className="w-full max-w-md space-y-5 border border-line bg-surface p-6"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="font-serif text-xl font-normal text-ivory">
                Reserva temporária
              </h2>
              <button
                type="button"
                onClick={() => setReserveModalVariantId(null)}
                className="p-1 text-muted hover:text-ivory"
                aria-label="Fechar"
              >
                <Xmark width={18} height={18} strokeWidth={1.3} />
              </button>
            </div>

            <div>
              <Label>Cliente / atendimento (WhatsApp ou balcão)</Label>
              <Input
                type="text"
                required
                value={reserveCustomer}
                onChange={(e) => setReserveCustomer(e.target.value)}
                placeholder="Ex.: Ana Paula (WhatsApp)"
              />
            </div>

            <div>
              <Label>Quantidade</Label>
              <Input
                type="number"
                min={1}
                max={10}
                value={reserveQty}
                onChange={(e) => setReserveQty(Number(e.target.value) || 1)}
              />
            </div>

            <p className="text-[12px] text-muted">
              A reserva sai da vitrine e expira em {state.config.reservaTtlMinutos} minutos caso a venda não seja efetivada.
            </p>

            <Button type="submit" variant="primary" size="lg" className="w-full">
              Confirmar reserva
            </Button>
          </form>
        </div>
      )}

      {/* Atomic Size Exchange Modal */}
      {exchangeOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <form
            onSubmit={handleExchangeSubmit}
            className="w-full max-w-md space-y-5 border border-line bg-surface p-6"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="font-serif text-xl font-normal text-ivory">
                Troca de tamanho / variação
              </h2>
              <button
                type="button"
                onClick={() => setExchangeOpen(false)}
                className="p-1 text-muted hover:text-ivory"
                aria-label="Fechar"
              >
                <Xmark width={18} height={18} strokeWidth={1.3} />
              </button>
            </div>

            <div>
              <Label>Peça devolvida pelo cliente (+1 no estoque)</Label>
              <Select
                value={exchangeFromId}
                onChange={(e) => setExchangeFromId(e.target.value)}
              >
                {allStoreVariants.map(({ variant, product }) => (
                  <option key={variant.id} value={variant.id}>
                    {product.titulo} — {variant.tamanhoOuNumeracao} · {variant.cor} (Disp.: {variant.estoqueDisponivel})
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Peça entregue ao cliente (-1 do estoque)</Label>
              <Select
                value={exchangeToId}
                onChange={(e) => setExchangeToId(e.target.value)}
              >
                {allStoreVariants.map(({ variant, product }) => (
                  <option key={variant.id} value={variant.id}>
                    {product.titulo} — {variant.tamanhoOuNumeracao} · {variant.cor} (Disp.: {variant.estoqueDisponivel})
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label>Observação (opcional)</Label>
              <Input
                type="text"
                value={exchangeReason}
                onChange={(e) => setExchangeReason(e.target.value)}
                placeholder="Ex.: Troca pedido EA-0102"
              />
            </div>

            <Button type="submit" variant="primary" size="lg" className="w-full">
              Registrar troca atômica
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
