import type { OrderStatus } from '../entities/types';
import { DomainError } from '../errors/DomainError';

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  CRIADO_AGUARDANDO_LOJA: ['RESERVADO', 'PAGO_EM_PREPARO', 'EXPIRADO', 'CANCELADO'],
  RESERVADO: ['PAGO_EM_PREPARO', 'EXPIRADO', 'CANCELADO'],
  PAGO_EM_PREPARO: ['PRONTO_RETIRADA', 'AGUARDANDO_MOTOTAXI', 'CONCLUIDO', 'CANCELADO'],
  PRONTO_RETIRADA: ['CONCLUIDO', 'CANCELADO'],
  AGUARDANDO_MOTOTAXI: ['EM_ROTA', 'CANCELADO'],
  EM_ROTA: ['CONCLUIDO', 'CANCELADO'],
  CONCLUIDO: [],
  EXPIRADO: [],
  CANCELADO: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrder(from, to)) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `Transição de pedido inválida: ${from} -> ${to}`,
      { from, to }
    );
  }
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; tone: 'neutral' | 'amber' | 'red' | 'emerald' | 'champagne' }
> = {
  CRIADO_AGUARDANDO_LOJA: {
    label: 'Aguardando Loja',
    description: 'Pedido recebido pelo canal WhatsApp com reserva temporária.',
    tone: 'amber',
  },
  RESERVADO: {
    label: 'Reservado',
    description: 'Peças separadas temporariamente aguardando confirmação.',
    tone: 'champagne',
  },
  PAGO_EM_PREPARO: {
    label: 'Pago / Em Preparo',
    description: 'Pagamento confirmado. A loja está preparando as peças.',
    tone: 'emerald',
  },
  PRONTO_RETIRADA: {
    label: 'Pronto p/ Retirada',
    description: 'Pedido embalado e aguardando retirada no balcão da loja.',
    tone: 'champagne',
  },
  AGUARDANDO_MOTOTAXI: {
    label: 'Aguardando Mototáxi',
    description: 'Chamado enviado aos mototáxis parceiros em Goianinha.',
    tone: 'red',
  },
  EM_ROTA: {
    label: 'Em Rota',
    description: 'O mototáxi coletou na loja e está em deslocamento.',
    tone: 'champagne',
  },
  CONCLUIDO: {
    label: 'Concluído',
    description: 'Pedido entregue ou retirado com sucesso.',
    tone: 'emerald',
  },
  EXPIRADO: {
    label: 'Expirado',
    description: 'Prazo da reserva expirou e os itens retornaram ao estoque.',
    tone: 'neutral',
  },
  CANCELADO: {
    label: 'Cancelado',
    description: 'Pedido cancelado e estoque reajustado.',
    tone: 'neutral',
  },
};
