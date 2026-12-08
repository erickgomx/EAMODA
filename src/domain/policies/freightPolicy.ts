import type {
  DeliveryType,
  PlatformConfig,
  ViaductSide,
  ViaductZone,
} from '../entities/types';

export interface GoianinhaNeighborhood {
  id: string;
  nome: string;
  lado: ViaductSide;
  referencia: string;
}

export const GOIANINHA_NEIGHBORHOODS: readonly GoianinhaNeighborhood[] = [
  { id: 'centro', nome: 'Centro', lado: 'LADO_CENTRO', referencia: 'Polo comercial / Rua Dr. João Primênio' },
  { id: 'estacao', nome: 'Estação', lado: 'LADO_CENTRO', referencia: 'Próximo à estação / lado centro' },
  { id: 'nova-goianinha', nome: 'Nova Goianinha', lado: 'LADO_CENTRO', referencia: 'Lado centro sem travessia' },
  { id: 'alto-alegria', nome: 'Alto da Alegria', lado: 'LADO_CENTRO', referencia: 'Lado centro' },
  { id: 'conjunto-farias', nome: 'Conjunto Farias', lado: 'ALEM_VIADUTO', referencia: 'Atravessando o viaduto (BR-101)' },
  { id: 'rua-nova', nome: 'Rua Nova / Planalto', lado: 'ALEM_VIADUTO', referencia: 'Atravessando o viaduto' },
  { id: 'carnaubinha', nome: 'Carnaubinha', lado: 'ALEM_VIADUTO', referencia: 'Região além do viaduto' },
  { id: 'umbuzeiro', nome: 'Umbuzeiro / Passagem', lado: 'ALEM_VIADUTO', referencia: 'Além do viaduto' },
];

export function inferViaductZone(
  storeSide: ViaductSide,
  destinationSide: ViaductSide
): Exclude<ViaductZone, 'NENHUMA'> {
  return storeSide === destinationSide ? 'DENTRO_7' : 'VIADUTO_14';
}

export function calculateFreightCentavos(
  deliveryType: DeliveryType,
  zone: ViaductZone,
  config: Pick<PlatformConfig, 'freteDentroCentavos' | 'freteViadutoCentavos'>
): number {
  if (deliveryType === 'RETIRADA' || zone === 'NENHUMA') {
    return 0;
  }
  return zone === 'DENTRO_7'
    ? config.freteDentroCentavos
    : config.freteViadutoCentavos;
}

export function formatViaductZoneLabel(
  deliveryType: DeliveryType,
  zone: ViaductZone,
  config?: Pick<PlatformConfig, 'freteDentroCentavos' | 'freteViadutoCentavos'>
): string {
  if (deliveryType === 'RETIRADA' || zone === 'NENHUMA') {
    return 'Retirada na Loja (R$ 0,00)';
  }
  if (zone === 'DENTRO_7') {
    const val = config ? (config.freteDentroCentavos / 100).toFixed(2).replace('.', ',') : '7,00';
    return `Por dentro — R$ ${val}`;
  }
  const val = config ? (config.freteViadutoCentavos / 100).toFixed(2).replace('.', ',') : '14,00';
  return `Atravessa o viaduto — R$ ${val}`;
}
