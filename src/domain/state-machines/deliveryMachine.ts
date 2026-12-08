import type { DeliveryRideStatus } from '../entities/types';
import { DomainError } from '../errors/DomainError';

export const DELIVERY_TRANSITIONS: Record<
  DeliveryRideStatus,
  readonly DeliveryRideStatus[]
> = {
  SOLICITADA: ['ACEITA', 'CANCELADA'],
  ACEITA: ['RETIRADA_NA_LOJA', 'SOLICITADA', 'CANCELADA'],
  RETIRADA_NA_LOJA: ['EM_DESLOCAMENTO', 'CANCELADA'],
  EM_DESLOCAMENTO: ['ENTREGUE'],
  ENTREGUE: [],
  CANCELADA: [],
};

export function canTransitionDelivery(
  from: DeliveryRideStatus,
  to: DeliveryRideStatus
): boolean {
  return DELIVERY_TRANSITIONS[from].includes(to);
}

export function assertDeliveryTransition(
  from: DeliveryRideStatus,
  to: DeliveryRideStatus
): void {
  if (!canTransitionDelivery(from, to)) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `Transição de corrida inválida: ${from} -> ${to}`,
      { from, to }
    );
  }
}

export const DELIVERY_STATUS_META: Record<
  DeliveryRideStatus,
  { label: string; stepLabel: string; tone: 'neutral' | 'amber' | 'red' | 'emerald' | 'champagne' }
> = {
  SOLICITADA: {
    label: 'Disponível no Radar',
    stepLabel: 'Aguardando aceite',
    tone: 'red',
  },
  ACEITA: {
    label: 'Corrida Aceita',
    stepLabel: 'Indo coletar na loja',
    tone: 'champagne',
  },
  RETIRADA_NA_LOJA: {
    label: 'Retirado na Loja',
    stepLabel: 'Pedido em mãos',
    tone: 'amber',
  },
  EM_DESLOCAMENTO: {
    label: 'Em Deslocamento',
    stepLabel: 'A caminho do cliente',
    tone: 'champagne',
  },
  ENTREGUE: {
    label: 'Entregue',
    stepLabel: 'Entrega concluída',
    tone: 'emerald',
  },
  CANCELADA: {
    label: 'Cancelada',
    stepLabel: 'Corrida cancelada',
    tone: 'neutral',
  },
};
