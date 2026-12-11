'use client';

import Link from 'next/link';
import type {
  Product,
  ProductMedia,
  ProductVariant,
  Store,
} from '@/domain/entities/types';
import { formatBRL } from '@/domain/value-objects/money';

interface ProductCardProps {
  product: Product;
  store: Store | undefined;
  media: ProductMedia[];
  variants: ProductVariant[];
}

export function ProductCard({ product, store, media, variants }: ProductCardProps) {
  const sortedMedia = [...media].sort((a, b) => a.ordem - b.ordem);
  const cover = sortedMedia.find((m) => m.tipo === 'FOTO') ?? sortedMedia[0];
  const hasVideo = sortedMedia.some((m) => m.tipo === 'VIDEO');

  const availableVariants = variants.filter((v) => v.estoqueDisponivel > 0);
  const totalAvailable = availableVariants.reduce((sum, v) => sum + v.estoqueDisponivel, 0);
  const sizes = Array.from(new Set(availableVariants.map((v) => v.tamanhoOuNumeracao)));
  const isCurated = product.statusMidia === 'CURADORIA_EAREC';

  return (
    <Link href={`/produto/${product.id}`} className="group block">
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface">
        {cover ? (
          <img
            src={
              cover.tipo === 'FOTO'
                ? cover.url
                : cover.posterUrl ?? '/media/vestido-linho-champagne.webp'
            }
            alt={product.titulo}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted">
            Sem imagem
          </div>
        )}

        {totalAvailable === 0 && (
          <div className="absolute inset-x-0 bottom-0 bg-ink/80 py-2 text-center">
            <span className="text-[11px] uppercase tracking-[0.16em] text-ivory">
              Esgotado
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-1">
        <p className="truncate text-[11px] uppercase tracking-[0.14em] text-muted">
          {store?.nomeFantasia ?? 'Loja parceira'}
        </p>

        <h3 className="line-clamp-2 text-[14px] leading-snug text-ivory">
          {product.titulo}
        </h3>

        <p className="text-[14px] text-ivory tabular-nums">
          {formatBRL(product.precoCentavos)}
        </p>

        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
          <span className="truncate text-muted">
            {sizes.length > 0 ? sizes.join(' · ') : 'Sem grade'}
          </span>
          <span className="shrink-0 space-x-2">
            {hasVideo && <span className="text-muted">Vídeo</span>}
            {isCurated && <span className="text-champagne">Curadoria</span>}
          </span>
        </div>
      </div>
    </Link>
  );
}
