'use client';

import { useMemo, useState } from 'react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { RbacNotice } from '@/components/layout/RbacNotice';
import {
  Button,
  Input,
  Kicker,
  Label,
  SectionTitle,
  StatusText,
} from '@/components/ui/primitives';
import { useOperationalAlerts } from '@/hooks/useOperationalAlerts';
import { DELIVERY_STATUS_META } from '@/domain/state-machines/deliveryMachine';
import { formatBRL } from '@/domain/value-objects/money';

export default function MototaxiPage() {
  const { state, activeUser, dispatchAction, demoSwitcherEnabled } = useEamoda();
  const [deliveryPinInput, setDeliveryPinInput] = useState('');

  const mototaxi = useMemo(
    () =>
      activeUser
        ? state.mototaxis.find((m) => m.usuarioId === activeUser.id)
        : undefined,
    [state.mototaxis, activeUser]
  );

  const openRides = state.deliveryRides.filter((r) => r.statusCorrida === 'SOLICITADA');

  const { soundEnabled, toggleSound } = useOperationalAlerts(
    mototaxi?.disponivelOnline ? openRides.length : 0,
    'corridas_mototaxi'
  );

  if (activeUser?.perfil !== 'MOTOTAXI_PARCEIRO' || !mototaxi) {
    return (
      <RbacNotice
        title="Módulo do mototáxi parceiro"
        description="Alterne para um perfil de Mototáxi Parceiro para ficar Online/Offline, aceitar corridas em Goianinha e atualizar a rota."
        suggestedUserId="usr_moto_junior"
        suggestedLabel="Júnior Motos"
      />
    );
  }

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

  const simulateConcurrentClaim = async (rideId: string, expectedVersion: number) => {
    // Sends the same expectedVersion from current user after switching isn't needed in multi-tab;
    // simply triggers an optimistic version mismatch test via stale expectedVersion (-1) or instructs user.
    await dispatchAction(
      'acceptDeliveryRide',
      { rideId, expectedVersion: Math.max(1, expectedVersion - 1) },
      undefined
    );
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
            <button
              type="button"
              onClick={toggleSound}
              className="text-[12px] text-muted underline decoration-line underline-offset-4 hover:text-ivory"
            >
              Alerta sonoro: {soundEnabled ? 'Ligado' : 'Silenciado'}
            </button>
          </div>

          <Button
            variant={mototaxi.disponivelOnline ? 'primary' : 'secondary'}
            size="lg"
            disabled={mototaxi.statusAprovacao !== 'APROVADO'}
            onClick={() =>
              void dispatchAction(
                'toggleMototaxiOnline',
                { mototaxiId: mototaxi.id, online: !mototaxi.disponivelOnline },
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

      {/* Active Ride Stepper (RF-14 + PIN) */}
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
                void dispatchAction(
                  'advanceDeliveryRide',
                  { rideId: activeRide.id, nextStatus: 'RETIRADA_NA_LOJA' },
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
                void dispatchAction(
                  'advanceDeliveryRide',
                  { rideId: activeRide.id, nextStatus: 'EM_DESLOCAMENTO' },
                  'Em deslocamento para o cliente.'
                )
              }
            >
              2. Iniciar deslocamento até o cliente
            </Button>
          )}

          {activeRide.statusCorrida === 'EM_DESLOCAMENTO' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await dispatchAction(
                  'advanceDeliveryRide',
                  {
                    rideId: activeRide.id,
                    nextStatus: 'ENTREGUE',
                    deliveryPin: deliveryPinInput,
                  },
                  'Entrega concluída.'
                );
                if (res) {
                  setDeliveryPinInput('');
                }
              }}
              className="space-y-3"
            >
              <div>
                <Label>PIN de confirmação do cliente (4 dígitos)</Label>
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  minLength={4}
                  required
                  value={deliveryPinInput}
                  onChange={(e) =>
                    setDeliveryPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="Ex.: 4829"
                  className="tabular-nums"
                />
              </div>
              <Button type="submit" variant="primary" size="lg" className="w-full">
                3. Finalizar entrega
              </Button>
            </form>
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
                      void dispatchAction(
                        'acceptDeliveryRide',
                        { rideId: ride.id, expectedVersion: ride.version },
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

                  {demoSwitcherEnabled && ride.version > 1 && (
                    <Button
                      variant="ghost"
                      onClick={() => void simulateConcurrentClaim(ride.id, ride.version)}
                    >
                      Testar versão obsoleta
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Courier Payouts */}
      {state.courierPayouts.length > 0 && (
        <section className="space-y-4">
          <SectionTitle
            title="Repasses Pix"
            meta={`${state.courierPayouts.length} registros`}
          />
          <div className="divide-y divide-line border-b border-line">
            {state.courierPayouts.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-3 text-[13px]">
                <div>
                  <p className="text-ivory tabular-nums">{formatBRL(p.valorCentavos)}</p>
                  <p className="text-[11px] text-muted">
                    Chave: {p.chavePixSnapshot}
                    {p.comprovanteRef ? ` · Ref. ${p.comprovanteRef}` : ''}
                  </p>
                </div>
                <StatusText tone={p.status === 'PAGO' ? 'emerald' : 'amber'}>
                  {p.status}
                </StatusText>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Earnings & History (LGPD masked destinations) */}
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
                <th className="py-2 font-medium">Destino (LGPD)</th>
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
