'use client';

import { useMemo, useState } from 'react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { RbacNotice } from '@/components/layout/RbacNotice';
import { MerchantNav } from '@/components/merchant/MerchantNav';
import {
  Button,
  Input,
  Kicker,
  Label,
  SectionTitle,
  StatusText,
} from '@/components/ui/primitives';
import { formatBRL } from '@/domain/value-objects/money';

export default function LojistaGestaoPage() {
  const { state, activeUser, activeStoreId, dispatchAction } = useEamoda();
  const [sellerName, setSellerName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');

  const store = useMemo(
    () => (activeStoreId ? state.stores.find((s) => s.id === activeStoreId) : undefined),
    [state.stores, activeStoreId]
  );

  // Explicit RBAC separation for VENDEDOR_BALCAO vs LOJISTA_GESTOR (RNF-04)
  if (activeUser?.perfil === 'VENDEDOR_BALCAO') {
    return (
      <div className="space-y-8">
        <MerchantNav />
        <div className="mx-auto max-w-lg border border-line bg-surface p-8">
          <Kicker>Acesso restrito</Kicker>
          <h1 className="mt-2 font-serif text-2xl font-normal text-ivory">
            Área exclusiva do gestor da loja
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Operadores de balcão ajustam estoque, gerenciam reservas e acionam mototáxis, sem acesso a configurações financeiras, planos, extrato de auditoria ou gestão de equipe.
          </p>
        </div>
      </div>
    );
  }

  if (activeUser?.perfil !== 'LOJISTA_GESTOR' || !store) {
    return (
      <RbacNotice
        title="Gestão exclusiva do lojista"
        description="Alterne para Lojista Gestor para gerenciar vendedores, assinatura e receita da loja."
        suggestedUserId="usr_gestora_camila"
        suggestedLabel="Gestora Camila"
      />
    );
  }

  const subscription = state.subscriptions.find((s) => s.lojaId === store.id);
  const plan = subscription
    ? state.plans.find((p) => p.id === subscription.planoId)
    : state.plans.find((p) => p.id === store.planoId);

  const totalApprovedSalesCentavos = state.orders
    .filter(
      (o) =>
        o.lojaId === store.id &&
        o.pagamentoStatus === 'APROVADO' &&
        o.statusPedido !== 'CANCELADO'
    )
    .reduce((acc, o) => acc + o.valorSubtotalCentavos, 0);

  const members = state.storeMembers.filter((m) => m.lojaId === store.id);

  const handleAddSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await dispatchAction(
      'addStoreSeller',
      {
        lojaId: store.id,
        nome: sellerName,
        telefoneWhatsapp: sellerPhone,
      },
      'Vendedor de balcão cadastrado na equipe.'
    );
    if (res) {
      setSellerName('');
      setSellerPhone('');
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Kicker>Área privada do gestor</Kicker>
          <h1 className="mt-1 font-serif text-3xl font-normal text-ivory">
            {store.nomeFantasia}
          </h1>
        </div>
        <MerchantNav />
      </div>

      {/* Plan & Finance */}
      <section className="grid gap-8 border-b border-line pb-8 md:grid-cols-2">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-normal text-ivory">
              {plan?.nome ?? 'Plano'}
            </h2>
            <StatusText
              tone={subscription?.status === 'ATIVA' ? 'emerald' : 'amber'}
            >
              {subscription?.status ?? 'PENDENTE'}
            </StatusText>
          </div>

          <p className="text-sm text-muted">{plan?.descricao}</p>

          <dl className="grid grid-cols-3 gap-4 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Mensalidade
              </dt>
              <dd className="mt-1 font-medium text-ivory tabular-nums">
                {formatBRL(plan?.mensalidadeCentavos ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Adesão
              </dt>
              <dd className="mt-1 font-medium text-ivory tabular-nums">
                {formatBRL(plan?.taxaAdesaoCentavos ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Cota/mês
              </dt>
              <dd className="mt-1 font-medium text-ivory tabular-nums">
                {plan?.cotaProducoesEarecMes ?? 0} peças
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-col justify-between border-t border-line pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-8">
          <div>
            <Kicker>Receita confirmada</Kicker>
            <p className="mt-2 font-serif text-4xl font-normal text-ivory tabular-nums">
              {formatBRL(totalApprovedSalesCentavos)}
            </p>
          </div>
          <div className="mt-4 space-y-1 text-[12px] text-muted">
            <p>
              {store.endereco}, {store.bairro} ·{' '}
              {store.referenciaViaduto === 'LADO_CENTRO'
                ? 'Lado centro'
                : 'Além do viaduto'}
            </p>
            <p className="tabular-nums">
              {store.razaoSocial} · {store.cnpjOuCpf}
            </p>
          </div>
        </div>
      </section>

      {/* Team Management */}
      <section className="grid gap-10 md:grid-cols-2">
        <div className="space-y-4">
          <SectionTitle title="Equipe" meta={`${members.length} pessoas`} />

          <div className="divide-y divide-line border-b border-line">
            {members.map((m) => {
              const user = state.users.find((u) => u.id === m.usuarioId);
              if (!user) return null;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <p className="text-sm font-medium text-ivory">{user.nome}</p>
                    <p className="text-[12px] text-muted">
                      {m.papel === 'GESTOR' ? 'Gestor principal' : 'Vendedor de balcão'} ·{' '}
                      {user.telefoneWhatsapp}
                    </p>
                  </div>
                  {m.papel === 'VENDEDOR' ? (
                    <button
                      type="button"
                      onClick={() =>
                        void dispatchAction(
                          'toggleStoreSellerActive',
                          { lojaId: store.id, memberId: m.id },
                          m.ativo ? 'Vendedor suspenso.' : 'Vendedor reativado.'
                        )
                      }
                      className={`text-[12px] underline underline-offset-4 ${
                        m.ativo ? 'text-[#6FA67F]' : 'text-muted'
                      }`}
                    >
                      {m.ativo ? 'Ativo' : 'Inativo'}
                    </button>
                  ) : (
                    <StatusText tone="champagne">Gestor</StatusText>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={handleAddSeller}
          className="h-fit space-y-4 border border-line bg-surface p-6"
        >
          <h2 className="font-serif text-2xl font-normal text-ivory">
            Adicionar vendedor
          </h2>
          <div>
            <Label>Nome do vendedor</Label>
            <Input
              type="text"
              required
              value={sellerName}
              onChange={(e) => setSellerName(e.target.value)}
              placeholder="Ex.: Mariana Lopes"
            />
          </div>
          <div>
            <Label>WhatsApp</Label>
            <Input
              type="tel"
              required
              value={sellerPhone}
              onChange={(e) => setSellerPhone(e.target.value)}
              placeholder="(84) 99988-7766"
            />
          </div>
          <Button type="submit" variant="primary" size="lg" className="w-full">
            Vincular vendedor ao balcão
          </Button>
        </form>
      </section>

      {/* Stock Audit Ledger */}
      <section className="space-y-4">
        <SectionTitle
          title="Extrato de movimentações de estoque"
          meta={`${state.stockMovements.length} registros`}
        />

        {state.stockMovements.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma movimentação registrada ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-[0.14em] text-muted">
                  <th className="py-2 pr-3 font-medium">Peça / Variação</th>
                  <th className="py-2 pr-3 font-medium">Motivo</th>
                  <th className="py-2 pr-3 text-right font-medium">Disp.</th>
                  <th className="py-2 text-right font-medium">Res.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {state.stockMovements.slice(0, 20).map((mov) => {
                  const variant = state.variants.find((v) => v.id === mov.variacaoId);
                  const product = variant
                    ? state.products.find((p) => p.id === variant.produtoId)
                    : undefined;
                  return (
                    <tr key={mov.id}>
                      <td className="py-2.5 pr-3 text-ivory">
                        {product?.titulo ?? mov.variacaoId}{' '}
                        {variant ? `(${variant.tamanhoOuNumeracao})` : ''}
                      </td>
                      <td className="py-2.5 pr-3 text-muted">
                        {mov.motivo} {mov.referenciaId ? `· ${mov.referenciaId}` : ''}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-ivory tabular-nums">
                        {mov.deltaDisponivel > 0
                          ? `+${mov.deltaDisponivel}`
                          : mov.deltaDisponivel}
                      </td>
                      <td className="py-2.5 text-right text-muted tabular-nums">
                        {mov.deltaReservado > 0
                          ? `+${mov.deltaReservado}`
                          : mov.deltaReservado}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
