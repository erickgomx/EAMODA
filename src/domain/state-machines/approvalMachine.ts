import type { ApprovalStatus } from '../entities/types';
import { DomainError } from '../errors/DomainError';

export const APPROVAL_TRANSITIONS: Record<ApprovalStatus, readonly ApprovalStatus[]> = {
  PENDENTE: ['APROVADO', 'AJUSTE_SOLICITADO', 'RECUSADO'],
  AJUSTE_SOLICITADO: ['APROVADO', 'RECUSADO', 'PENDENTE'],
  APROVADO: ['SUSPENSO', 'AJUSTE_SOLICITADO'],
  SUSPENSO: ['APROVADO', 'RECUSADO'],
  RECUSADO: ['PENDENTE', 'APROVADO'],
};

export function canTransitionApproval(from: ApprovalStatus, to: ApprovalStatus): boolean {
  return APPROVAL_TRANSITIONS[from].includes(to);
}

export function assertApprovalTransition(from: ApprovalStatus, to: ApprovalStatus): void {
  if (!canTransitionApproval(from, to)) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `Transição de credenciamento inválida: ${from} -> ${to}`,
      { from, to }
    );
  }
}

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; tone: 'amber' | 'emerald' | 'red' | 'neutral' }
> = {
  PENDENTE: { label: 'Pendente EAREC', tone: 'amber' },
  APROVADO: { label: 'Aprovado', tone: 'emerald' },
  AJUSTE_SOLICITADO: { label: 'Ajuste Solicitado', tone: 'amber' },
  RECUSADO: { label: 'Recusado', tone: 'red' },
  SUSPENSO: { label: 'Suspenso', tone: 'neutral' },
};
