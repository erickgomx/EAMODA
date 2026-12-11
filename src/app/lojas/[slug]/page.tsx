import type { Metadata } from 'next';
import { StoreDetailClient } from '@/components/storefront/StoreDetailClient';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { payload } = await NeonServerStore.readSnapshot();
  const store = payload.stores.find((s) => s.slug === slug);

  if (!store) {
    return { title: 'Loja — EAMODA' };
  }

  return {
    title: `${store.nomeFantasia} — EAMODA Goianinha, RN`,
    description: `${store.categoriaPrincipal} em ${store.bairro}, Goianinha/RN.`,
    openGraph: {
      title: `${store.nomeFantasia} — EAMODA`,
      description: `${store.categoriaPrincipal} · ${store.endereco}, ${store.bairro}`,
      type: 'website',
    },
  };
}

export default async function StorefrontByStorePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <StoreDetailClient slug={slug} />;
}
