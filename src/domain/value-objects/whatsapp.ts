import type { Order, OrderItem, Store } from '../entities/types';
import { formatBRL } from './money';

export function normalizeWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function formatWhatsAppBR(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return raw;
}

export function buildOrderWhatsAppMessage(
  order: Order,
  store: Store,
  items: readonly OrderItem[]
): string {
  const deliveryLabel =
    order.tipoEntrega === 'RETIRADA'
      ? 'Retirar na Loja (R$ 0,00)'
      : order.zonaViaduto === 'DENTRO_7'
        ? `Entrega Por Dentro (${formatBRL(order.valorFreteCentavos)})`
        : `Entrega Atravessando o Viaduto (${formatBRL(order.valorFreteCentavos)})`;

  const lines: string[] = [
    `*NOVO PEDIDO EAMODA — #${order.codigo}*`,
    `Loja: *${store.nomeFantasia}*`,
    `Cliente: ${order.clienteNome} (${formatWhatsAppBR(order.clienteWhatsapp)})`,
    '',
    '*Itens do pedido:*',
    ...items.map(
      (item) =>
        `• ${item.quantidade}x ${item.tituloSnapshot} (${item.variacaoSnapshot}) — ${formatBRL(
          item.precoUnitarioCentavos * item.quantidade
        )}`
    ),
    '',
    `Subtotal: ${formatBRL(order.valorSubtotalCentavos)}`,
    `Logística: ${deliveryLabel}`,
    ...(order.tipoEntrega === 'ENTREGA' && order.enderecoEntrega
      ? [`Endereço: ${order.enderecoEntrega}${order.bairroEntrega ? ` - ${order.bairroEntrega}` : ''}, Goianinha/RN`]
      : []),
    `*Total: ${formatBRL(order.valorTotalCentavos)}*`,
    '',
    'Enviado via EAMODA Goianinha/RN.',
  ];

  return lines.join('\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeWhatsAppDigits(phone);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
