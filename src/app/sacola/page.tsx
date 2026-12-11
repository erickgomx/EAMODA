'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Minus, Plus } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import {
  Button,
  ButtonLink,
  Input,
  Kicker,
  Label,
  SectionTitle,
  Segmented,
  Select,
} from '@/components/ui/primitives';
import {
  calculateFreightCentavos,
  GOIANINHA_NEIGHBORHOODS,
  inferViaductZone,
} from '@/domain/policies/freightPolicy';
import { formatBRL } from '@/domain/value-objects/money';
import type {
  CheckoutChannel,
  DeliveryType,
  Order,
  OrderItem,
  ViaductZone,
} from '@/domain/entities/types';

export default function SacolaPage() {
  const router = useRouter();
  const {
    state,
    activeUser,
    cart,
    updateCartQuantity,
    clearCart,
    dispatchAction,
  } = useEamoda();

  const store = useMemo(
    () => (cart[0] ? state.stores.find((s) => s.id === cart[0]!.lojaId) : undefined),
    [cart, state.stores]
  );

  const [tipoEntrega, setTipoEntrega] = useState<DeliveryType>('ENTREGA');
  const [bairroId, setBairroId] = useState<string>('centro');
  const [zonaViaduto, setZonaViaduto] = useState<Exclude<ViaductZone, 'NENHUMA'>>(() =>
    store ? inferViaductZone(store.referenciaViaduto, 'LADO_CENTRO') : 'DENTRO_7'
  );
  const [clienteNome, setClienteNome] = useState(activeUser?.nome ?? '');
  const [clienteWhatsapp, setClienteWhatsapp] = useState(
    activeUser?.telefoneWhatsapp ?? ''
  );
  const [enderecoEntrega, setEnderecoEntrega] = useState('Rua Dr. João Primênio, 220');
  const [canalCheckout, setCanalCheckout] = useState<CheckoutChannel>('WHATSAPP');
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CARTAO'>('PIX');
  const [aceiteTermos, setAceiteTermos] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completedWhatsapp, setCompletedWhatsapp] = useState<{
    codigo: string;
    trackingToken: string;
    whatsappUrl: string;
    whatsappMessage: string;
  } | null>(null);

  const detailedItems = useMemo(() => {
    return cart
      .map((item) => {
        const product = state.products.find((p) => p.id === item.produtoId);
        const variant = state.variants.find((v) => v.id === item.variacaoId);
        if (!product || !variant) return null;
        return { ...item, product, variant };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, state.products, state.variants]);

  const subtotalCentavos = detailedItems.reduce(
    (sum, i) => sum + i.quantidade * i.product.precoCentavos,
    0
  );

  const effectiveZone: ViaductZone = tipoEntrega === 'RETIRADA' ? 'NENHUMA' : zonaViaduto;
  const freteCentavos = calculateFreightCentavos(tipoEntrega, effectiveZone, state.config);
  const totalCentavos = subtotalCentavos + freteCentavos;

  const selectedNeighborhood =
    GOIANINHA_NEIGHBORHOODS.find((b) => b.id === bairroId) ?? GOIANINHA_NEIGHBORHOODS[0]!;

  const handleNeighborhoodChange = (nextId: string) => {
    setBairroId(nextId);
    const nb = GOIANINHA_NEIGHBORHOODS.find((b) => b.id === nextId);
    if (nb && store) {
      setZonaViaduto(inferViaductZone(store.referenciaViaduto, nb.lado));
    }
  };

  const handleSubmitCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store || submitting) return;
    setSubmitting(true);

    const idemKey = `chk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      const result = await dispatchAction<{
        order: Order;
        items: OrderItem[];
        whatsappUrl: string;
        whatsappMessage: string;
      }>(
        'createOrderFromCheckout',
        {
          lojaId: store.id,
          clienteNome,
          clienteWhatsapp,
          canalCheckout,
          tipoEntrega,
          zonaViaduto: effectiveZone,
          enderecoEntrega: tipoEntrega === 'ENTREGA' ? enderecoEntrega : undefined,
          bairroEntrega: tipoEntrega === 'ENTREGA' ? selectedNeighborhood.nome : undefined,
          aceiteTermos,
          idempotencyKey: idemKey,
          itens: detailedItems.map((i) => ({
            produtoId: i.produtoId,
            variacaoId: i.variacaoId,
            quantidade: i.quantidade,
          })),
        },
        canalCheckout === 'ONLINE'
          ? 'Pagamento aprovado. Pedido enviado para preparo.'
          : 'Pedido reservado. Envie o resumo no WhatsApp da loja.',
        idemKey
      );

      if (!result) return;
      clearCart();

      if (canalCheckout === 'WHATSAPP') {
        setCompletedWhatsapp({
          codigo: result.order.codigo,
          trackingToken: result.order.trackingToken,
          whatsappUrl: result.whatsappUrl,
          whatsappMessage: result.whatsappMessage,
        });
      } else {
        router.push(`/pedido/${result.order.codigo}?t=${result.order.trackingToken}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (completedWhatsapp) {
    return (
      <div className="mx-auto max-w-xl space-y-6 border border-line bg-surface p-6 md:p-8">
        <div className="space-y-2">
          <Kicker>Pedido #{completedWhatsapp.codigo} reservado</Kicker>
          <h1 className="font-serif text-3xl font-normal text-ivory">
            Envie o resumo para o WhatsApp da loja
          </h1>
          <p className="text-sm text-muted">
            Suas peças ficam reservadas por {state.config.reservaTtlMinutos} minutos para evitar venda duplicada no balcão.
          </p>
        </div>

        <pre className="whitespace-pre-wrap border border-line bg-ink p-4 font-sans text-[13px] leading-relaxed text-ivory">
          {completedWhatsapp.whatsappMessage}
        </pre>

        <div className="flex flex-col gap-3 sm:flex-row">
          <a
            href={completedWhatsapp.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-12 flex-1 items-center justify-center bg-ivory px-6 text-sm font-medium text-ink transition-colors hover:bg-white"
          >
            Abrir WhatsApp da loja
          </a>
          <ButtonLink
            href={`/pedido/${completedWhatsapp.codigo}?t=${completedWhatsapp.trackingToken}`}
            variant="secondary"
            size="lg"
          >
            Acompanhar pedido
          </ButtonLink>
        </div>
      </div>
    );
  }

  if (detailedItems.length === 0 || !store) {
    return (
      <div className="mx-auto max-w-lg border border-line bg-surface p-10 text-center">
        <h1 className="font-serif text-2xl font-normal text-ivory">
          Sua sacola está vazia
        </h1>
        <p className="mt-2 text-sm text-muted">
          Escolha peças com disponibilidade real nas lojas de Goianinha.
        </p>
        <ButtonLink href="/" variant="primary" className="mt-6">
          Explorar vitrine
        </ButtonLink>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmitCheckout} className="grid gap-10 lg:grid-cols-12">
      {/* Left: Items & Viaduct Rule */}
      <div className="space-y-10 lg:col-span-7">
        <div className="flex items-end justify-between border-b border-line pb-4">
          <div>
            <Kicker>Sacola</Kicker>
            <h1 className="mt-1 font-serif text-3xl font-normal text-ivory">
              {store.nomeFantasia}
            </h1>
            <p className="mt-0.5 text-[12px] text-muted">
              {store.referenciaViaduto === 'LADO_CENTRO'
                ? 'Loja no lado centro'
                : 'Loja além do viaduto'}{' '}
              · {store.cnpjOuCpf}
            </p>
          </div>
          <button
            type="button"
            onClick={clearCart}
            className="min-h-11 text-[12px] text-muted underline decoration-line underline-offset-4 hover:text-ivory"
          >
            Limpar sacola
          </button>
        </div>

        {/* Cart Items */}
        <div className="divide-y divide-line border-b border-line">
          {detailedItems.map((item) => (
            <div
              key={item.variacaoId}
              className="flex items-center justify-between gap-4 py-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ivory">
                  {item.product.titulo}
                </p>
                <p className="mt-0.5 text-[12px] text-muted">
                  {item.variant.tamanhoOuNumeracao} · {item.variant.cor} ({item.variant.estoqueDisponivel} disp.)
                </p>
                <p className="mt-1.5 text-sm text-ivory tabular-nums">
                  {formatBRL(item.product.precoCentavos * item.quantidade)}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => updateCartQuantity(item.variacaoId, item.quantidade - 1)}
                  aria-label="Diminuir quantidade"
                  className="flex h-10 w-10 items-center justify-center border border-line text-ivory transition-colors hover:border-ivory/60"
                >
                  <Minus width={16} height={16} strokeWidth={1.3} />
                </button>
                <span className="w-5 text-center text-sm font-medium text-ivory tabular-nums">
                  {item.quantidade}
                </span>
                <button
                  type="button"
                  disabled={item.quantidade >= item.variant.estoqueDisponivel}
                  onClick={() => updateCartQuantity(item.variacaoId, item.quantidade + 1)}
                  aria-label="Aumentar quantidade"
                  className="flex h-10 w-10 items-center justify-center border border-line text-ivory transition-colors hover:border-ivory/60 disabled:opacity-35"
                >
                  <Plus width={16} height={16} strokeWidth={1.3} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* 01 Entrega */}
        <section className="space-y-5">
          <SectionTitle title="01 Entrega" meta="Regra do viaduto" />

          <div className="grid grid-cols-2 gap-3">
            {[
              { value: 'ENTREGA' as const, label: 'Receber em casa', sub: 'Via mototáxi' },
              { value: 'RETIRADA' as const, label: 'Retirar na loja', sub: 'Grátis (R$ 0,00)' },
            ].map((opt) => {
              const selected = tipoEntrega === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTipoEntrega(opt.value)}
                  className={`flex min-h-[60px] items-start justify-between border p-3.5 text-left transition-colors ${
                    selected ? 'border-ivory bg-surface' : 'border-line hover:border-ivory/40'
                  }`}
                >
                  <div>
                    <p className="text-[13px] font-medium text-ivory">{opt.label}</p>
                    <p className="text-[11px] text-muted">{opt.sub}</p>
                  </div>
                  <span
                    className={`mt-1 h-2 w-2 rounded-full ${
                      selected ? 'bg-ivory' : 'border border-line'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {tipoEntrega === 'ENTREGA' && (
            <div className="space-y-4">
              <div>
                <Label>Bairro em Goianinha (sugere a zona automaticamente)</Label>
                <Select
                  value={bairroId}
                  onChange={(e) => handleNeighborhoodChange(e.target.value)}
                >
                  {GOIANINHA_NEIGHBORHOODS.map((nb) => (
                    <option key={nb.id} value={nb.id}>
                      {nb.nome} — {nb.referencia}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label>Condição da rota</Label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    {
                      zone: 'DENTRO_7' as const,
                      title: `Por dentro — ${formatBRL(state.config.freteDentroCentavos)}`,
                      sub: 'Sem atravessar o viaduto',
                    },
                    {
                      zone: 'VIADUTO_14' as const,
                      title: `Atravessa o viaduto — ${formatBRL(state.config.freteViadutoCentavos)}`,
                      sub: 'Travessia da BR-101 / viaduto',
                    },
                  ].map((opt) => {
                    const selected = zonaViaduto === opt.zone;
                    return (
                      <button
                        key={opt.zone}
                        type="button"
                        onClick={() => setZonaViaduto(opt.zone)}
                        className={`flex items-start justify-between border p-3.5 text-left transition-colors ${
                          selected
                            ? 'border-ivory bg-surface'
                            : 'border-line hover:border-ivory/40'
                        }`}
                      >
                        <div>
                          <p className="text-[13px] font-medium text-ivory tabular-nums">
                            {opt.title}
                          </p>
                          <p className="text-[11px] text-muted">{opt.sub}</p>
                        </div>
                        <span
                          className={`mt-1 h-2 w-2 rounded-full ${
                            selected ? 'bg-ivory' : 'border border-line'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <Label>Rua, número e ponto de referência</Label>
                <Input
                  type="text"
                  required
                  value={enderecoEntrega}
                  onChange={(e) => setEnderecoEntrega(e.target.value)}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Right: 02 Seus dados & Checkout */}
      <div className="space-y-6 lg:col-span-5">
        <section className="space-y-5 border border-line bg-surface p-6">
          <SectionTitle title="02 Seus dados" />

          <div className="space-y-4">
            <div>
              <Label>Nome completo</Label>
              <Input
                type="text"
                required
                value={clienteNome}
                onChange={(e) => setClienteNome(e.target.value)}
              />
            </div>

            <div>
              <Label>WhatsApp (com DDD)</Label>
              <Input
                type="tel"
                required
                value={clienteWhatsapp}
                onChange={(e) => setClienteWhatsapp(e.target.value)}
                placeholder="(84) 99999-0000"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <Label>Canal de finalização</Label>
            <Segmented
              options={[
                { value: 'WHATSAPP' as const, label: 'Via WhatsApp' },
                { value: 'ONLINE' as const, label: 'Pagar online' },
              ]}
              value={canalCheckout}
              onChange={setCanalCheckout}
            />
          </div>

          {canalCheckout === 'ONLINE' && (
            <div className="space-y-3 border border-line bg-ink p-4">
              <div className="flex gap-3">
                {(['PIX', 'CARTAO'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`min-h-10 flex-1 border text-xs font-medium transition-colors ${
                      paymentMethod === method
                        ? 'border-ivory bg-ivory text-ink'
                        : 'border-line text-muted hover:text-ivory'
                    }`}
                  >
                    {method === 'PIX' ? 'Pix instantâneo' : 'Cartão de crédito'}
                  </button>
                ))}
              </div>
              <p className="text-[12px] text-muted">
                {paymentMethod === 'PIX'
                  ? 'Pagamento com split direto para loja e repasse logístico.'
                  : 'Autorização automática com baixa imediata no estoque da loja.'}
              </p>
            </div>
          )}

          {/* Totals */}
          <div className="space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between text-muted">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatBRL(subtotalCentavos)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Frete ({tipoEntrega === 'RETIRADA' ? 'Retirada' : 'Viaduto'})</span>
              <span className="tabular-nums">{formatBRL(freteCentavos)}</span>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base font-medium text-ivory">
              <span>Total</span>
              <span className="tabular-nums">{formatBRL(totalCentavos)}</span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-[12px] text-muted">
            <input
              type="checkbox"
              required
              checked={aceiteTermos}
              onChange={(e) => setAceiteTermos(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              Li e concordo com os{' '}
              <Link href="/termos" className="text-ivory underline underline-offset-4">
                Termos de Uso
              </Link>{' '}
              e a{' '}
              <Link href="/privacidade" className="text-ivory underline underline-offset-4">
                Política de Privacidade (LGPD)
              </Link>
              .
            </span>
          </label>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            disabled={submitting}
          >
            {submitting
              ? 'Processando...'
              : canalCheckout === 'WHATSAPP'
                ? 'Reservar e enviar no WhatsApp'
                : `Confirmar pagamento — ${formatBRL(totalCentavos)}`}
          </Button>
        </section>
      </div>
    </form>
  );
}
