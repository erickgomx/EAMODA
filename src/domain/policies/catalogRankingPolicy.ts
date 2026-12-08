import type {
  CommercialPlan,
  MediaCurationStatus,
  Product,
  ProductCategory,
  ProductVariant,
  Store,
} from '../entities/types';

const PUBLIC_MEDIA_STATUSES: ReadonlySet<MediaCurationStatus> = new Set([
  'CURADORIA_EAREC',
  'PREVIA_LOJISTA',
  'EM_PRODUCAO_EAREC',
]);

export function isProductPubliclyVisible(product: Product, store: Store | undefined): boolean {
  if (!product.ativo || !store) {
    return false;
  }
  if (store.statusAprovacao !== 'APROVADO') {
    return false;
  }
  return PUBLIC_MEDIA_STATUSES.has(product.statusMidia);
}

export function rankProductsForStorefront(
  products: readonly Product[],
  stores: readonly Store[],
  plans: readonly CommercialPlan[]
): Product[] {
  const storeMap = new Map(stores.map((s) => [s.id, s]));
  const planMap = new Map(plans.map((p) => [p.id, p]));

  const scoreOf = (p: Product): number => {
    let score = 0;
    if (p.statusMidia === 'CURADORIA_EAREC') {
      score += 100;
    } else if (p.statusMidia === 'EM_PRODUCAO_EAREC') {
      score += 40;
    } else if (p.statusMidia === 'PREVIA_LOJISTA') {
      score += 20;
    }
    const store = storeMap.get(p.lojaId);
    const plan = store ? planMap.get(store.planoId) : undefined;
    if (plan?.destaqueVitrine) {
      score += 15;
    }
    return score;
  };

  return [...products].sort((a, b) => {
    const diff = scoreOf(b) - scoreOf(a);
    if (diff !== 0) return diff;
    return b.criadoEm.localeCompare(a.criadoEm);
  });
}

export interface StorefrontFilterParams {
  query?: string;
  categoria?: ProductCategory | 'TODAS';
  tamanho?: string;
  lojaId?: string;
  apenasCuradoriaEarec?: boolean;
}

export function filterStorefrontProducts(
  products: readonly Product[],
  variants: readonly ProductVariant[],
  stores: readonly Store[],
  plans: readonly CommercialPlan[],
  filters: StorefrontFilterParams
): Product[] {
  const storeMap = new Map(stores.map((s) => [s.id, s]));
  const normalizedQuery = filters.query?.trim().toLowerCase() ?? '';
  const normalizedSize = filters.tamanho?.trim().toLowerCase() ?? '';

  const filtered = products.filter((product) => {
    const store = storeMap.get(product.lojaId);
    if (!isProductPubliclyVisible(product, store)) {
      return false;
    }
    if (filters.lojaId && product.lojaId !== filters.lojaId) {
      return false;
    }
    if (filters.categoria && filters.categoria !== 'TODAS' && product.categoria !== filters.categoria) {
      return false;
    }
    if (filters.apenasCuradoriaEarec && product.statusMidia !== 'CURADORIA_EAREC') {
      return false;
    }
    if (normalizedQuery) {
      const matchText = [
        product.titulo,
        product.descricao,
        product.categoria,
        store?.nomeFantasia ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!matchText.includes(normalizedQuery)) {
        return false;
      }
    }
    if (normalizedSize && normalizedSize !== 'todos') {
      const hasAvailableSize = variants.some(
        (v) =>
          v.produtoId === product.id &&
          v.tamanhoOuNumeracao.toLowerCase() === normalizedSize &&
          v.estoqueDisponivel > 0
      );
      if (!hasAvailableSize) {
        return false;
      }
    }
    return true;
  });

  return rankProductsForStorefront(filtered, stores, plans);
}
