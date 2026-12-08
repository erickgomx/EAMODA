'use client';

import { useState } from 'react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { RbacNotice } from '@/components/layout/RbacNotice';
import {
  Button,
  Input,
  Kicker,
  Label,
  SectionTitle,
  Segmented,
  Select,
  StatusText,
} from '@/components/ui/primitives';
import { APPROVAL_STATUS_META } from '@/domain/state-machines/approvalMachine';
import { MEDIA_STATUS_META } from '@/domain/state-machines/mediaCurationMachine';
import { formatBRL } from '@/domain/value-objects/money';
import type { MediaType } from '@/domain/entities/types';

export default function AdminEarecPage() {
  const { state, app, activeUser, notify, runAction } = useEamoda();
  const [tab, setTab] = useState<'APROVACOES' | 'CURADORIA' | 'PLANOS' | 'CONFIG'>('APROVACOES');

  const [curationMediaUrl, setCurationMediaUrl] = useState<Record<string, string>>({});
  const [curationMediaType, setCurationMediaType] = useState<Record<string, MediaType>>({});
  const [curationNote, setCurationNote] = useState<Record<string, string>>({});

  const [freteDentro, setFreteDentro] = useState(
    (state.config.freteDentroCentavos / 100).toFixed(2)
  );
  const [freteViaduto, setFreteViaduto] = useState(
    (state.config.freteViadutoCentavos / 100).toFixed(2)
  );
  const [ttlMinutos, setTtlMinutos] = useState(String(state.config.reservaTtlMinutos));
  const [allowPreview, setAllowPreview] = useState(
    state.config.permitirPublicacaoPreviaImediata
  );

  const [planName, setPlanName] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planMonthly, setPlanMonthly] = useState('249.00');
  const [planFee, setPlanFee] = useState('150.00');
  const [planQuota, setPlanQuota] = useState('12');
  const [planHighlight, setPlanHighlight] = useState(true);

  if (activeUser.perfil !== 'ADMIN_EAREC') {
    return (
      <RbacNotice
        title="Gestão administrativa"
        description="Área restrita à equipe gestora para aprovar lojas e mototáxis, publicar mídia curada e configurar regras globais."
        suggestedUserId="usr_admin_earec"
        suggestedLabel="Gestão"
      />
    );
  }

  const pendingStores = state.stores.filter((s) => s.statusAprovacao !== 'APROVADO').length;
  const pendingCouriers = state.mototaxis.filter((m) => m.statusAprovacao !== 'APROVADO').length;
  const curationQueue = state.products.filter(
    (p) => p.statusMidia !== 'CURADORIA_EAREC'
  );

  const handleUploadOfficialMedia = (
    productId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    setCurationMediaType((prev) => ({ ...prev, [productId]: isVideo ? 'VIDEO' : 'FOTO' }));
    setCurationMediaUrl((prev) => ({ ...prev, [productId]: url }));
    notify({
      tone: 'info',
      title: 'Mídia oficial anexada',
      description: 'Clique em "Publicar como Curadoria" para atualizar a vitrine.',
    });
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const dentroCent = Math.round(Number(freteDentro.replace(',', '.')) * 100);
    const viadutoCent = Math.round(Number(freteViaduto.replace(',', '.')) * 100);
    const ttl = Number(ttlMinutos);

    runAction(
      () =>
        app.updatePlatformConfig(activeUser, {
          freteDentroCentavos: dentroCent,
          freteViadutoCentavos: viadutoCent,
          reservaTtlMinutos: ttl,
          permitirPublicacaoPreviaImediata: allowPreview,
        }),
      'Parâmetros globais atualizados.'
    );
  };

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const res = runAction(
      () =>
        app.upsertCommercialPlan(activeUser, {
          nome: planName,
          descricao: planDesc,
          mensalidadeCentavos: Math.round(Number(planMonthly.replace(',', '.')) * 100),
          taxaAdesaoCentavos: Math.round(Number(planFee.replace(',', '.')) * 100),
          cotaProducoesEarecMes: Number(planQuota) || 0,
          destaqueVitrine: planHighlight,
          ativo: true,
        }),
      'Plano comercial cadastrado.'
    );
    if (res) {
      setPlanName('');
      setPlanDesc('');
    }
  };

  return (
    <div className="space-y-10">
      <div className="space-y-1 border-b border-line pb-5">
        <Kicker>Gestão interna</Kicker>
        <h1 className="font-serif text-3xl font-normal text-ivory md:text-4xl">
          Curadoria EAREC
        </h1>
      </div>

      {/* KPI Strip with vertical hairlines */}
      <section className="grid grid-cols-2 divide-y divide-line border-y border-line md:grid-cols-4 md:divide-x md:divide-y-0">
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
            Lojas pendentes / total
          </p>
          <p className="mt-2 font-serif text-3xl font-normal text-ivory tabular-nums">
            {pendingStores} / {state.stores.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
            Mototáxis pendentes / online
          </p>
          <p className="mt-2 font-serif text-3xl font-normal text-ivory tabular-nums">
            {pendingCouriers} / {state.mototaxis.filter((m) => m.disponivelOnline).length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
            Pauta de curadoria
          </p>
          <p className="mt-2 font-serif text-3xl font-normal text-champagne tabular-nums">
            {curationQueue.length}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
            Regra do viaduto
          </p>
          <p className="mt-2 font-serif text-2xl font-normal text-ivory tabular-nums">
            {formatBRL(state.config.freteDentroCentavos)} /{' '}
            {formatBRL(state.config.freteViadutoCentavos)}
          </p>
        </div>
      </section>

      <Segmented
        options={[
          { value: 'APROVACOES' as const, label: 'Aprovações' },
          { value: 'CURADORIA' as const, label: `Curadoria (${curationQueue.length})` },
          { value: 'PLANOS' as const, label: 'Planos' },
          { value: 'CONFIG' as const, label: 'Parâmetros' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {/* TAB 1: APROVAÇÕES (RF-15) */}
      {tab === 'APROVACOES' && (
        <div className="grid gap-10 lg:grid-cols-2">
          <section className="space-y-4">
            <SectionTitle title="Lojas" meta={state.stores.length} />
            <div className="divide-y divide-line border-b border-line">
              {state.stores.map((store) => {
                const meta = APPROVAL_STATUS_META[store.statusAprovacao];
                return (
                  <div key={store.id} className="space-y-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-ivory">
                          {store.nomeFantasia}
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted">
                          {store.endereco}, {store.bairro} · {store.referenciaViaduto}
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted">
                          WhatsApp: {store.whatsappComercial}
                        </p>
                      </div>
                      <StatusText tone={meta.tone}>{meta.label}</StatusText>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {store.statusAprovacao !== 'APROVADO' && (
                        <Button
                          variant="primary"
                          onClick={() =>
                            runAction(
                              () =>
                                app.reviewStoreApproval(activeUser, store.id, 'APROVADO'),
                              `Loja "${store.nomeFantasia}" aprovada e ativa.`
                            )
                          }
                        >
                          Aprovar
                        </Button>
                      )}
                      {store.statusAprovacao === 'PENDENTE' && (
                        <>
                          <Button
                            variant="secondary"
                            onClick={() =>
                              runAction(
                                () =>
                                  app.reviewStoreApproval(
                                    activeUser,
                                    store.id,
                                    'AJUSTE_SOLICITADO',
                                    'Enviar comprovante de endereço e telefone atualizado.'
                                  ),
                                'Solicitação de ajuste enviada ao lojista.'
                              )
                            }
                          >
                            Solicitar ajuste
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() =>
                              runAction(
                                () =>
                                  app.reviewStoreApproval(
                                    activeUser,
                                    store.id,
                                    'RECUSADO',
                                    'Fora do polo comercial atendido no momento.'
                                  ),
                                'Cadastro recusado.'
                              )
                            }
                          >
                            Recusar
                          </Button>
                        </>
                      )}
                      {store.statusAprovacao === 'APROVADO' && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            runAction(
                              () =>
                                app.reviewStoreApproval(
                                  activeUser,
                                  store.id,
                                  'SUSPENSO',
                                  'Suspensão administrativa temporária.'
                                ),
                              'Loja suspensa da vitrine.'
                            )
                          }
                        >
                          Suspender
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-4">
            <SectionTitle title="Mototáxis" meta={state.mototaxis.length} />
            <div className="divide-y divide-line border-b border-line">
              {state.mototaxis.map((moto) => {
                const meta = APPROVAL_STATUS_META[moto.statusAprovacao];
                return (
                  <div key={moto.id} className="space-y-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-ivory">
                          {moto.nomeExibicao}
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted">
                          {moto.veiculoModelo} · {moto.placaOuIdentificacao}
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted">
                          Pix: {moto.chavePix} · WhatsApp: {moto.telefoneWhatsapp}
                        </p>
                      </div>
                      <StatusText tone={meta.tone}>{meta.label}</StatusText>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {moto.statusAprovacao !== 'APROVADO' && (
                        <Button
                          variant="primary"
                          onClick={() =>
                            runAction(
                              () =>
                                app.reviewMototaxiApproval(
                                  activeUser,
                                  moto.id,
                                  'APROVADO'
                                ),
                              `Mototáxi "${moto.nomeExibicao}" credenciado.`
                            )
                          }
                        >
                          Aprovar
                        </Button>
                      )}
                      {moto.statusAprovacao === 'APROVADO' && (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            runAction(
                              () =>
                                app.reviewMototaxiApproval(
                                  activeUser,
                                  moto.id,
                                  'SUSPENSO',
                                  'Documentação em revisão.'
                                ),
                              'Mototáxi suspenso.'
                            )
                          }
                        >
                          Suspender
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: CURADORIA & SUBSTITUIÇÃO DE MÍDIA (RF-16) */}
      {tab === 'CURADORIA' && (
        <section className="space-y-4">
          <p className="text-[13px] text-muted">
            Peças em prévia, fila ou produção audiovisual. Ao publicar como <span className="text-ivory">Curadoria</span>, o item recebe prioridade de exibição na vitrine.
          </p>
          <div className="divide-y divide-line border-y border-line">
            {state.products.map((product) => {
              const store = state.stores.find((s) => s.id === product.lojaId);
              const media = state.media.find(
                (m) => m.produtoId === product.id && m.tipo === 'FOTO'
              );
              const meta = MEDIA_STATUS_META[product.statusMidia];

              return (
                <div key={product.id} className="space-y-4 py-5">
                  <div className="flex gap-4">
                    <img
                      src={
                        curationMediaUrl[product.id] ??
                        media?.url ??
                        '/media/vestido-linho-champagne.jpg'
                      }
                      alt={product.titulo}
                      className="h-24 w-20 shrink-0 object-cover bg-surface"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <StatusText
                        tone={
                          product.statusMidia === 'CURADORIA_EAREC'
                            ? 'champagne'
                            : product.statusMidia === 'REJEITADA_AJUSTE'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {meta.label}
                      </StatusText>
                      <p className="truncate text-sm font-medium text-ivory">
                        {product.titulo}
                      </p>
                      <p className="text-[12px] text-muted tabular-nums">
                        {store?.nomeFantasia} · {formatBRL(product.precoCentavos)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <label className="flex min-h-11 flex-1 cursor-pointer items-center justify-center border border-dashed border-line px-3 text-[12px] text-ivory transition-colors hover:border-ivory/60">
                      Substituir mídia
                      <input
                        type="file"
                        accept="image/*,video/*"
                        onChange={(e) => handleUploadOfficialMedia(product.id, e)}
                        className="sr-only"
                      />
                    </label>
                    <Input
                      type="text"
                      value={curationNote[product.id] ?? ''}
                      onChange={(e) =>
                        setCurationNote((prev) => ({
                          ...prev,
                          [product.id]: e.target.value,
                        }))
                      }
                      placeholder="Nota de curadoria..."
                      className="flex-1"
                    />
                  </div>

                  <div className="flex flex-wrap gap-3">
                    {product.statusMidia !== 'CURADORIA_EAREC' && (
                      <Button
                        variant="primary"
                        onClick={() =>
                          runAction(
                            () =>
                              app.curateProductMedia(activeUser, {
                                produtoId: product.id,
                                nextStatus: 'CURADORIA_EAREC',
                                observacaoCuradoria:
                                  curationNote[product.id] ||
                                  'Validado e publicado como Curadoria.',
                                novaMidiaUrl: curationMediaUrl[product.id],
                                novaMidiaTipo: curationMediaType[product.id] ?? 'FOTO',
                              }),
                            `"${product.titulo}" publicado como Curadoria.`
                          )
                        }
                      >
                        Publicar como Curadoria
                      </Button>
                    )}

                    {(product.statusMidia === 'PREVIA_LOJISTA' ||
                      product.statusMidia === 'EM_FILA_REVISAO') && (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          runAction(
                            () =>
                              app.curateProductMedia(activeUser, {
                                produtoId: product.id,
                                nextStatus: 'EM_PRODUCAO_EAREC',
                                observacaoCuradoria:
                                  curationNote[product.id] ||
                                  'Agendado na pauta de captação audiovisual.',
                              }),
                            'Peça movida para produção.'
                          )
                        }
                      >
                        Mover para produção
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: PLANOS & ASSINATURAS (RF-17 / RN-06) */}
      {tab === 'PLANOS' && (
        <div className="grid gap-10 lg:grid-cols-2">
          <section className="space-y-6">
            <SectionTitle title="Planos comerciais" />
            <div className="divide-y divide-line border-b border-line">
              {state.plans.map((plan) => (
                <div key={plan.id} className="space-y-2 py-4">
                  <div className="flex items-baseline justify-between">
                    <p className="font-serif text-xl font-normal text-ivory">
                      {plan.nome}
                    </p>
                    {plan.destaqueVitrine && (
                      <span className="text-[11px] text-champagne">Destaque vitrine</span>
                    )}
                  </div>
                  <p className="text-[13px] text-muted">{plan.descricao}</p>
                  <div className="flex flex-wrap gap-4 pt-1 text-[12px] text-ivory tabular-nums">
                    <span>Mensal: {formatBRL(plan.mensalidadeCentavos)}</span>
                    <span>Adesão: {formatBRL(plan.taxaAdesaoCentavos)}</span>
                    <span>Cota: {plan.cotaProducoesEarecMes} peças/mês</span>
                  </div>
                </div>
              ))}
            </div>

            <SectionTitle title="Assinaturas das lojas" />
            <div className="divide-y divide-line border-b border-line">
              {state.stores.map((store) => {
                const sub = state.subscriptions.find((s) => s.lojaId === store.id);
                return (
                  <div
                    key={store.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium text-ivory">
                        {store.nomeFantasia}
                      </p>
                      <p className="text-[12px] text-muted">
                        Status: {sub?.status ?? 'PENDENTE'}
                      </p>
                    </div>
                    <Select
                      value={store.planoId}
                      onChange={(e) =>
                        runAction(
                          () =>
                            app.updateStoreSubscription(
                              activeUser,
                              store.id,
                              e.target.value
                            ),
                          `Plano da loja ${store.nomeFantasia} atualizado.`
                        )
                      }
                      className="sm:w-64"
                    >
                      {state.plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome} ({formatBRL(p.mensalidadeCentavos)})
                        </option>
                      ))}
                    </Select>
                  </div>
                );
              })}
            </div>
          </section>

          <form
            onSubmit={handleCreatePlan}
            className="h-fit space-y-4 border border-line bg-surface p-6"
          >
            <h2 className="font-serif text-2xl font-normal text-ivory">
              Novo plano comercial
            </h2>
            <div>
              <Label>Nome do plano</Label>
              <Input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Ex.: Temporada"
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Input
                type="text"
                required
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                placeholder="Benefícios de produção audiovisual..."
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Mensal (R$)</Label>
                <Input
                  type="text"
                  value={planMonthly}
                  onChange={(e) => setPlanMonthly(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div>
                <Label>Adesão (R$)</Label>
                <Input
                  type="text"
                  value={planFee}
                  onChange={(e) => setPlanFee(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div>
                <Label>Cota/mês</Label>
                <Input
                  type="number"
                  value={planQuota}
                  onChange={(e) => setPlanQuota(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[12px] text-muted">
              <input
                type="checkbox"
                checked={planHighlight}
                onChange={(e) => setPlanHighlight(e.target.checked)}
              />
              Incluir prioridade de destaque na vitrine
            </label>
            <Button type="submit" variant="primary" size="lg" className="w-full">
              Salvar plano
            </Button>
          </form>
        </div>
      )}

      {/* TAB 4: PARÂMETROS GLOBAIS (RF-17) */}
      {tab === 'CONFIG' && (
        <form
          onSubmit={handleSaveConfig}
          className="max-w-xl space-y-5 border border-line bg-surface p-6"
        >
          <h2 className="font-serif text-2xl font-normal text-ivory">
            Parâmetros globais
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Frete por dentro (R$)</Label>
              <Input
                type="text"
                required
                value={freteDentro}
                onChange={(e) => setFreteDentro(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div>
              <Label>Frete atravessando o viaduto (R$)</Label>
              <Input
                type="text"
                required
                value={freteViaduto}
                onChange={(e) => setFreteViaduto(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>

          <div>
            <Label>Prazo de expiração da reserva temporária (minutos)</Label>
            <Input
              type="number"
              min={5}
              max={1440}
              required
              value={ttlMinutos}
              onChange={(e) => setTtlMinutos(e.target.value)}
              className="tabular-nums"
            />
          </div>

          <label className="flex items-start gap-3 border border-line bg-ink p-4 text-[13px] text-muted">
            <input
              type="checkbox"
              checked={allowPreview}
              onChange={(e) => setAllowPreview(e.target.checked)}
              className="mt-1"
            />
            <span>
              <strong className="font-medium text-ivory">
                Publicação ágil de prévia do lojista:
              </strong>{' '}
              quando ativo, peças enviadas pela loja vão ao ar imediatamente como Prévia da loja enquanto aguardam produção audiovisual.
            </span>
          </label>

          <Button type="submit" variant="primary" size="lg" className="w-full">
            Salvar parâmetros globais
          </Button>
        </form>
      )}
    </div>
  );
}
