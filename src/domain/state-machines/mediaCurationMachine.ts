import type { MediaCurationStatus } from '../entities/types';
import { DomainError } from '../errors/DomainError';

export const MEDIA_CURATION_TRANSITIONS: Record<
  MediaCurationStatus,
  readonly MediaCurationStatus[]
> = {
  EM_FILA_REVISAO: ['PREVIA_LOJISTA', 'EM_PRODUCAO_EAREC', 'CURADORIA_EAREC', 'REJEITADA_AJUSTE'],
  PREVIA_LOJISTA: ['EM_PRODUCAO_EAREC', 'CURADORIA_EAREC', 'REJEITADA_AJUSTE'],
  EM_PRODUCAO_EAREC: ['CURADORIA_EAREC', 'PREVIA_LOJISTA', 'REJEITADA_AJUSTE'],
  CURADORIA_EAREC: ['EM_PRODUCAO_EAREC', 'REJEITADA_AJUSTE'],
  REJEITADA_AJUSTE: ['EM_FILA_REVISAO', 'PREVIA_LOJISTA', 'CURADORIA_EAREC'],
};

export function canTransitionMediaCuration(
  from: MediaCurationStatus,
  to: MediaCurationStatus
): boolean {
  return MEDIA_CURATION_TRANSITIONS[from].includes(to);
}

export function assertMediaCurationTransition(
  from: MediaCurationStatus,
  to: MediaCurationStatus
): void {
  if (!canTransitionMediaCuration(from, to)) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `Transição de curadoria inválida: ${from} -> ${to}`,
      { from, to }
    );
  }
}

export const MEDIA_STATUS_META: Record<
  MediaCurationStatus,
  { label: string; shortLabel: string; description: string }
> = {
  CURADORIA_EAREC: {
    label: 'Curadoria',
    shortLabel: 'Curadoria',
    description: 'Fotos e vídeo validados no padrão audiovisual da equipe EAREC, com prioridade na vitrine.',
  },
  PREVIA_LOJISTA: {
    label: 'Prévia da loja',
    shortLabel: 'Prévia',
    description: 'Publicação ágil com imagens enviadas pela loja enquanto aguarda produção audiovisual.',
  },
  EM_PRODUCAO_EAREC: {
    label: 'Em produção',
    shortLabel: 'Em produção',
    description: 'Item na pauta audiovisual para captação de fotos e vídeo.',
  },
  EM_FILA_REVISAO: {
    label: 'Em revisão',
    shortLabel: 'Em revisão',
    description: 'Aguardando validação inicial antes de ir ao ar.',
  },
  REJEITADA_AJUSTE: {
    label: 'Ajuste solicitado',
    shortLabel: 'Ajustar',
    description: 'Foi solicitada correção de enquadramento, iluminação ou informações.',
  },
};
