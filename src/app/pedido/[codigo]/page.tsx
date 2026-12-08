'use client';

import { use, useMemo } from 'react';
import Link from 'next/link';
import { NavArrowLeft } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { ButtonLink, Kicker, StatusText } from '@/components/ui/primitives';
import { formatViaductZoneLabel } from '@/domain/policies/freightPolicy';
import { DELIVERY_STATUS_META } from '@/domain/state-machines/deliveryMachine';
import { ORDER_STATUS_META } from '@/domain/state-machines/orderMachine';
import { formatBRL } from '@/domain/value-objects/money';

export default function OrderTrackingPage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = use(params);
  const { state } = useEamoda();

  const order = useMemo(
    () => state.orders.find((o) => o.codigo.toLowerCase() === codigo.toLowerCase()),
    [state.orders, codigo]
  );

  if (!order) {
    return (
      <div className="mx-auto max-w-lg border border-line bg-surface p-8 text-center">
        <p className="font-serif text-2xl font-normal text-ivory">
          Pedido #{codigo} não encontrado
        </p>
        <ButtonLink href="/" variant="secondary" className="mt-6">
          Voltar à vitrine
        </ButtonLink>
      </div>
    );
  }

  const store = state.stores.find((s) => s.id === order.lojaId);
  const items = state.orderItems.filter((i) => i.pedidoId === order.id);
  const ride = state.deliveryRides.find((r) => r.pedidoId === order.id);
  const courier = ride?.mototaxiId
    ? state.mototaxis.find((m) => m.id === ride.mototaxiId)
    : undefined;

  const meta = ORDER_STATUS_META[order.statusPedido];

  const steps = [
    { label: 'Loja', active: true },
    {
      label: order.tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Mototáxi',
      active: ['PRONTO_RETIRADA', 'AGUARDANDO_MOTOTAXI', 'EM_ROTA', 'CONCLUIDO'].includes(
        order.statusPedido
      ),
    },
    { label: 'Concluído', active: order.statusPedido === 'CONCLUIDO' },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-ivory"
      >
        <NavArrowLeft width={16} height={16} strokeWidth={1.3} />
        Voltar para a vitrine
      </Link>

      <section className="space-y-6 border-b border-line pb-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <Kicker>Pedido #{order.codigo}</Kicker>
            <h1 className="font-serif text-3xl font-normal text-ivory">{meta.label}</h1>
            <p className="text-sm text-muted">{meta.description}</p>
          </div>
          <StatusText tone={meta.tone}>{order.canalCheckout}</StatusText>
        </div>

        {/* 3-step text timeline connected by 1px line */}
        <div className="grid grid-cols-3 border-t border-line pt-4">
          {steps.map((step, idx) => (
            <div key={step.label} className="relative flex flex-col gap-1.5">
              <div className="flex items-center">
                <span
                  className={`h-2 w-2 rounded-full ${
                    step.active ? 'bg-ivory' : 'bg-line'
                  }`}
                />
                {idx < steps.length - 1 && (
                  <span
                    className={`ml-2 h-px flex-1 ${
                      steps[idx + 1]?.active ? 'bg-ivory' : 'bg-line'
                    }`}
                  />
                )}
              </div>
              <span
                className={`text-[12px] font-medium ${
                  step.active ? 'text-ivory' : 'text-muted'
                }`}
              >
                {step.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      {ride && (
        <section className="space-y-2 border-b border-line pb-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-medium text-ivory">Entrega por mototáxi</h2>
            <StatusText tone={DELIVERY_STATUS_META[ride.statusCorrida].tone}>
              {DELIVERY_STATUS_META[ride.statusCorrida].label}
            </StatusText>
          </div>
          {courier ? (
            <p className="text-[13px] text-muted">
              Entregador: <span className="text-ivory">{courier.nomeExibicao}</span> ({courier.veiculoModelo} · {courier.placaOuIdentificacao})
            </p>
          ) : (
            <p className="text-[13px] text-muted">
              Aguardando um mototáxi online aceitar a corrida.
            </p>
          )}
        </section>
      )}

      <section className="space-y-4 border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl font-normal text-ivory">
            {store?.nomeFantasia}
          </h2>
          <span className="text-[12px] text-muted">
            Pagamento: {order.pagamentoStatus}
          </span>
        </div>

        <div className="divide-y divide-line border-y border-line">
          {items.map((item) => (
            <div key={item.id} className="flex justify-between py-2.5 text-[13px]">
              <span className="text-ivory">
                {item.quantidade}x {item.tituloSnapshot} ({item.variacaoSnapshot})
              </span>
              <span className="text-ivory tabular-nums">
                {formatBRL(item.precoUnitarioCentavos * item.quantidade)}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5 text-[13px] text-muted">
          <div className="flex justify-between">
            <span>
              {formatViaductZoneLabel(order.tipoEntrega, order.zonaViaduto, state.config)}
            </span>
            <span className="tabular-nums">{formatBRL(order.valorFreteCentavos)}</span>
          </div>
          <div className="flex justify-between pt-2 text-base font-medium text-ivory">
            <span>Total</span>
            <span className="tabular-nums">{formatBRL(order.valorTotalCentavos)}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
