export function formatBRL(centavos: number): string {
  const safe = Number.isFinite(centavos) ? centavos : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safe / 100);
}

export function calculateItemsSubtotalCentavos(
  items: ReadonlyArray<{ quantidade: number; precoUnitarioCentavos: number }>
): number {
  return items.reduce(
    (sum, item) => sum + item.quantidade * item.precoUnitarioCentavos,
    0
  );
}
