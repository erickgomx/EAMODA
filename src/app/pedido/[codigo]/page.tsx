'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { NavArrowLeft } from 'iconoir-react';
import { Button, ButtonLink, Input, Kicker, Label, StatusText } from '@/components/ui/primitives';
import { formatViaductZoneLabel } from '@/domain/policies/freightPolicy';
import { DELIVERY_STATUS_META } from '@/domain/state-machines/deliveryMachine';
import { ORDER_STATUS_META } from '@/domain/state-machines/orderMachine';
import { formatBRL } from '@/domain/value-objects/money';
import type { DeliveryRide, Order, OrderItem, PlatformConfig } from '@/domain/entities/types';

interface OrderLookupResponse {
  order?: Order;
  store?: {
    id: string;
    nomeFantasia: string;
    razaoSocial: string;
    cnpjOuCpf: string;
    slug: string;
    endereco: string;
    bairro: string;
  } | null;
  items?: OrderItem[];
  ride?: DeliveryRide | null;
  courierSummary?: {
    nomeExibicao: string;
    veiculoModelo: string;
    placaOuIdentificacao: string;
  } | null;
  config?: PlatformConfig;
  requiresVerification?: boolean;
  error?: string;
}

export default function OrderTrackingPage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = use(params);
  const [data, setData] = useState<OrderLookupResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [last4, setLast4] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const fetchOrderData = useCallback(
    async (explicitLast4?: string): Promise<{ status: number; json: OrderLookupResponse }> => {
      const searchParams = new URLSearchParams(window.location.search);
      const token = searchParams.get('t') ?? '';
      const query = new URLSearchParams();
      if (token) query.set('t', token);
      if (explicitLast4) query.set('last4', explicitLast4);

      const res = await fetch(
        `/api/eamoda/order/${encodeURIComponent(codigo)}?${query.toString()}`,
        { cache: 'no-store' }
      );
      const json = (await res.json()) as OrderLookupResponse;
      return { status: res.status, json };
    },
    [codigo]
  );

  const loadOrder = useCallback(
    async (explicitLast4?: string) => {
      setLoading(true);
      setVerifyError(null);
      try {
        const { status, json } = await fetchOrderData(explicitLast4);
        if (status === 401 && explicitLast4) {
          setVerifyError('Os 4 dígitos informados não conferem com este pedido.');
        }
        setData(json);
      } catch {
        setData({ error: 'Falha ao consultar pedido.' });
      } finally {
        setLoading(false);
      }
    },
    [fetchOrderData]
  );

  useEffect(() => {
    let cancelled = false;
    fetchOrderData()
      .then(({ json }) => {
        if (!cancelled) {
          setData(json);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData({ error: 'Falha ao consultar pedido.' });
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchOrderData]);

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-lg border border-line bg-surface p-8 text-center text-sm text-muted">
        Consultando pedido #{codigo}...
      </div>
    );
  }

  if (data?.requiresVerification) {
    return (
      <div className="mx-auto max-w-md space-y-6 border border-line bg-surface p-6 md:p-8">
        <div className="space-y-2">
          <Kicker>Proteção LGPD · Pedido #{codigo}</Kicker>
          <h1 className="font-serif text-2xl font-normal text-ivory">
            Confirme seu WhatsApp
          </h1>
          <p className="text-sm text-muted">
            Para proteger seus dados de entrega, informe os 4 últimos dígitos do WhatsApp cadastrado no pedido.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadOrder(last4);
          }}
          className="space-y-4"
        >
          <div>
            <Label>4 últimos dígitos do WhatsApp</Label>
            <Input
              type="text"
              inputMode="numeric"
              maxLength={4}
              minLength={4}
              required
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Ex.: 3456"
              className="tabular-nums"
            />
          </div>

          {verifyError && <p className="text-[12px] text-accent">{verifyError}</p>}

          <Button type="submit" variant="primary" size="lg" className="w-full">
            Ver pedido
          </Button>
        </form>
      </div>
    );
  }

  if (!data?.order) {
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

  const { order, store, items = [], ride, courierSummary, config } = data;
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

        {/* 4-digit delivery PIN */}
        {order.tipoEntrega === 'ENTREGA' &&
          order.deliveryPin &&
          order.statusPedido !== 'CONCLUIDO' &&
          order.statusPedido !== 'CANCELADO' && (
            <div className="flex items-center justify-between border border-champagne/40 bg-surface p-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.14em] text-champagne">
                  Código de entrega (PIN)
                </p>
                <p className="mt-0.5 text-[12px] text-muted">
                  Informe este código ao mototáxi somente ao receber as peças.
                </p>
              </div>
              <span className="font-serif text-3xl font-normal text-ivory tabular-nums">
                {order.deliveryPin}
              </span>
            </div>
          )}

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
          {courierSummary ? (
            <p className="text-[13px] text-muted">
              Entregador: <span className="text-ivory">{courierSummary.nomeExibicao}</span> ({courierSummary.veiculoModelo} · {courierSummary.placaOuIdentificacao})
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
          <div>
            <h2 className="font-serif text-xl font-normal text-ivory">
              {store?.nomeFantasia}
            </h2>
            {store && (
              <p className="text-[11px] text-muted tabular-nums">
                {store.razaoSocial} · {store.cnpjOuCpf}
              </p>
            )}
          </div>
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
              {formatViaductZoneLabel(order.tipoEntrega, order.zonaViaduto, config)}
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
