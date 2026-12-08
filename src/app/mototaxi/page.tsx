'use client';

import { useMemo } from 'react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { RbacNotice } from '@/components/layout/RbacNotice';
import {
  Button,
  Kicker,
  SectionTitle,
  StatusText,
} from '@/components/ui/primitives';
import { DELIVERY_STATUS_META } from '@/domain/state-machines/deliveryMachine';
import { formatBRL } from '@/domain/value-objects/money';

export default function MototaxiPage() {
  const { state, app, activeUser, runAction } = useEamoda();

  const mototaxi = useMemo(
    () => state.mototaxis.find((m) => m.usuarioId === activeUser.id),
    [state.mototaxis, activeUser.id]
  );

  if (activeUser.perfil !== 'MOTOTAXI_PARCEIRO' || !mototaxi) {
    return (
      <RbacNotice
        title="Módulo do mototáxi parceiro"
        description="Alterne para um perfil de Mototáxi Parceiro para ficar Online/Offline, aceitar corridas em Goianinha e atualizar a rota."
        suggestedUserId="usr_moto_junior"
        suggestedLabel="Júnior Motos"
      />
    );
  }

  const openRides = state.deliveryRides.filter((r) => r.statusCorrida === 'SOLICITADA');
  const activeRide = state.deliveryRides.find(
    (r) =>
      r.mototaxiId === mototaxi.id &&
      ['ACEITA', 'RETIRADA_NA_LOJA', 'EM_DESLOCAMENTO'].includes(r.statusCorrida)
  );
  const completedRides = state.deliveryRides.filter(
    (r) => r.mototaxiId === mototaxi.id && r.statusCorrida === 'ENTREGUE'
  );
  const totalEarnings = completedRides.reduce(
    (sum, r) => sum + r.valorCorridaCentavos,
    0
  );

  // Simulates another courier claiming a ride first to demonstrate RNF-03 concurrency guard
  const simulateConcurrentClaim = (rideId: string, expectedVersion: number) => {
    const rival = state.users.find(
      (u) =>
        u.perfil === 'MOTOTAXI_PARCEIRO' &&
        u.id !== activeUser.id &&
        u.statusConta === 'ATIVO'
    );
    if (!rival) return;
    runAction(() => {
      app.acceptDeliveryRide(rival, rideId, expectedVersion);
      app.acceptDeliveryRide(activeUser, rideId, expectedVersion);
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-10">
      {/* Header + Online/Offline Switch (RF-12) */}
      <section className="space-y-5 border-b border-line pb-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <StatusText
              tone={mototaxi.statusAprovacao === 'APROVADO' ? 'emerald' : 'amber'}
            >
              {mototaxi.statusAprovacao} · {mototaxi.placaOuIdentificacao}
            </StatusText>
            <h1 className="font-serif text-3xl font-normal text-ivory">
              {mototaxi.nomeExibicao}
            </h1>
            <p className="text-[12px] text-muted">
              {mototaxi.veiculoModelo} · Pix: {mototaxi.chavePix}
            </p>
          </div>

          <Button
            variant={mototaxi.disponivelOnline ? 'primary' : 'secondary'}
            size="lg"
            disabled={mototaxi.statusAprovacao !== 'APROVADO'}
            onClick={() =>
              runAction(
                () =>
                  app.toggleMototaxiOnline(
                    activeUser,
                    mototaxi.id,
                    !mototaxi.disponivelOnline
                  ),
                mototaxi.disponivelOnline
                  ? 'Você está Offline para novas chamadas.'
                  : 'Você está Online e visível para entregas.'
              )
            }
          >
            {mototaxi.disponivelOnline
              ? 'Online — recebendo chamados'
              : 'Offline — tocar para ficar online'}
          </Button>
        </div>

        {mototaxi.statusAprovacao !== 'APROVADO' && (
          <div className="border border-line bg-surface p-4 text-[13px] text-muted">
            Sua afiliação está em análise. Assim que aprovada, você poderá ficar Online.
          </div>
        )}
      </section>

      {/* Active Ride Stepper (RF-14) */}
      {activeRide && (
        <section className="space-y-5 border border-ivory/40 bg-surface p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Kicker>Corrida ativa</Kicker>
              <h2 className="mt-1 font-serif text-2xl font-normal text-ivory">
                {DELIVERY_STATUS_META[activeRide.statusCorrida].label}
              </h2>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Valor
              </p>
              <p className="mt-0.5 text-2xl font-medium text-ivory tabular-nums">
                {formatBRL(activeRide.valorCorridaCentavos)}
              </p>
            </div>
          </div>

          <dl className="space-y-3 border-y border-line py-4 text-[13px]">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Retirada
              </dt>
              <dd className="mt-0.5 text-ivory">{activeRide.origemEndereco}</dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-muted">
                Destino
              </dt>
              <dd className="mt-0.5 text-ivory">{activeRide.destinoEndereco}</dd>
            </div>
          </dl>

          {activeRide.statusCorrida === 'ACEITA' && (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() =>
                runAction(
                  () =>
                    app.advanceDeliveryRide(
                      activeUser,
                      activeRide.id,
                      'RETIRADA_NA_LOJA'
                    ),
                  'Coleta na loja confirmada.'
                )
              }
            >
              1. Confirmar retirada na loja
            </Button>
          )}

          {activeRide.statusCorrida === 'RETIRADA_NA_LOJA' && (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() =>
                runAction(
                  () =>
                    app.advanceDeliveryRide(
                      activeUser,
                      activeRide.id,
                      'EM_DESLOCAMENTO'
                    ),
                  'Em deslocamento para o cliente.'
                )
              }
            >
              2. Iniciar deslocamento até o cliente
            </Button>
          )}

          {activeRide.statusCorrida === 'EM_DESLOCAMENTO' && (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() =>
                runAction(
                  () => app.advanceDeliveryRide(activeUser, activeRide.id, 'ENTREGUE'),
                  'Entrega concluída.'
                )
              }
            >
              3. Finalizar entrega
            </Button>
          )}
        </section>
      )}

      {/* Available Rides Radar (RF-13) */}
      <section className="space-y-4">
        <SectionTitle
          title="Chamados disponíveis"
          meta={`${openRides.length} abertos`}
        />

        {openRides.length === 0 ? (
          <div className="border border-line bg-surface p-6 text-center text-sm text-muted">
            Nenhum chamado aberto no momento.
          </div>
        ) : (
          <div className="divide-y divide-line border-b border-line">
            {openRides.map((ride) => (
              <div key={ride.id} className="space-y-4 py-5">
                <div className="flex items-baseline justify-between gap-4">
                  <StatusText tone={ride.zonaViaduto === 'VIADUTO_14' ? 'red' : 'champagne'}>
                    {ride.zonaViaduto === 'VIADUTO_14'
                      ? 'Atravessa o viaduto'
                      : 'Por dentro'}
                  </StatusText>
                  <p className="text-xl font-medium text-ivory tabular-nums">
                    {formatBRL(ride.valorCorridaCentavos)}
                  </p>
                </div>

                <div className="space-y-1.5 text-[13px] text-muted">
                  <p>
                    <span className="text-ivory">Coleta:</span> {ride.origemEndereco}
                  </p>
                  <p>
                    <span className="text-ivory">Destino:</span> {ride.destinoEndereco}
                  </p>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Button
                    variant="primary"
                    size="lg"
                    className="flex-1"
                    disabled={!mototaxi.disponivelOnline || Boolean(activeRide)}
                    onClick={() =>
                      runAction(
                        () => app.acceptDeliveryRide(activeUser, ride.id, ride.version),
                        'Corrida aceita. Vá até a loja para coleta.'
                      )
                    }
                  >
                    {activeRide
                      ? 'Finalize a corrida atual primeiro'
                      : !mototaxi.disponivelOnline
                        ? 'Fique online para aceitar'
                        : `Aceitar corrida — ${formatBRL(ride.valorCorridaCentavos)}`}
                  </Button>

                  <Button
                    variant="ghost"
                    onClick={() => simulateConcurrentClaim(ride.id, ride.version)}
                  >
                    Simular disputa entre dois mototáxis
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Earnings & History */}
      <section className="space-y-4">
        <SectionTitle
          title="Histórico"
          meta={`Total: ${formatBRL(totalEarnings)}`}
        />

        {completedRides.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma entrega concluída ainda.</p>
        ) : (
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11px] uppercase tracking-[0.14em] text-muted">
                <th className="py-2 font-medium">Destino</th>
                <th className="py-2 font-medium">Origem</th>
                <th className="py-2 text-right font-medium">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {completedRides.map((ride) => (
                <tr key={ride.id}>
                  <td className="py-3 pr-3 text-ivory">{ride.destinoEndereco}</td>
                  <td className="py-3 pr-3 text-muted">{ride.origemEndereco}</td>
                  <td className="py-3 text-right font-medium text-ivory tabular-nums">
                    {formatBRL(ride.valorCorridaCentavos)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
