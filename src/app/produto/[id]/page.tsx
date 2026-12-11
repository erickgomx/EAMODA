import type { Metadata } from 'next';
import { ProductDetailClient } from '@/components/storefront/ProductDetailClient';
import { formatBRL } from '@/domain/value-objects/money';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { payload } = await NeonServerStore.readSnapshot();
  const product = payload.products.find((p) => p.id === id);

  if (!product) {
    return { title: 'Peça — EAMODA' };
  }

  const store = payload.stores.find((s) => s.id === product.lojaId);
  const cover = payload.media
    .filter((m) => m.produtoId === product.id && m.tipo === 'FOTO')
    .sort((a, b) => a.ordem - b.ordem)[0];

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://eamoda.vercel.app';
  const imageUrl =
    cover && !cover.url.startsWith('data:')
      ? cover.url.startsWith('http')
        ? cover.url
        : `${baseUrl}${cover.url}`
      : `${baseUrl}/media/vestido-linho-champagne.webp`;

  const title = `${product.titulo} (${formatBRL(product.precoCentavos)}) — ${store?.nomeFantasia ?? 'EAMODA'}`;

  return {
    title,
    description: product.descricao,
    openGraph: {
      title,
      description: product.descricao,
      type: 'website',
      images: [{ url: imageUrl, width: 960, height: 1280, alt: product.titulo }],
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProductDetailClient id={id} />;
}
