'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { NavArrowLeft } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { ProductCard } from '@/components/storefront/ProductCard';
import { ButtonLink, Kicker, SectionTitle } from '@/components/ui/primitives';
import { filterStorefrontProducts } from '@/domain/policies/catalogRankingPolicy';
import { buildWhatsAppUrl } from '@/domain/value-objects/whatsapp';

export function StoreDetailClient({ slug }: { slug: string }) {
  const { state } = useEamoda();

  const store = useMemo(
    () => state.stores.find((s) => s.slug === slug),
    [state.stores, slug]
  );

  const products = useMemo(() => {
    if (!store) return [];
    return filterStorefrontProducts(
      state.products,
      state.variants,
      state.stores,
      state.plans,
      { lojaId: store.id }
    );
  }, [store, state.products, state.variants, state.stores, state.plans]);

  if (!store || store.statusAprovacao !== 'APROVADO') {
    return (
      <div className="mx-auto max-w-lg border border-line bg-surface p-8 text-center">
        <h1 className="font-serif text-2xl font-normal text-ivory">
          Loja não disponível
        </h1>
        <p className="mt-2 text-sm text-muted">
          Esta loja não foi encontrada ou ainda está em processo de credenciamento.
        </p>
        <ButtonLink href="/" variant="secondary" className="mt-6">
          Voltar para a vitrine
        </ButtonLink>
      </div>
    );
  }

  const storeWhatsAppHref = buildWhatsAppUrl(
    store.whatsappComercial,
    `Olá ${store.nomeFantasia}! Vi sua vitrine no EAMODA Goianinha.`
  );

  return (
    <div className="space-y-10">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-ivory"
      >
        <NavArrowLeft width={16} height={16} strokeWidth={1.3} />
        Todas as lojas
      </Link>

      <section className="flex flex-col gap-6 border-b border-line pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Kicker>Loja parceira</Kicker>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-ivory md:text-4xl">
            {store.nomeFantasia}
          </h1>
          <p className="text-sm text-muted">{store.categoriaPrincipal}</p>
          <p className="text-[13px] text-ivory/80">
            {store.endereco}, {store.bairro} — Goianinha, RN ·{' '}
            {store.referenciaViaduto === 'LADO_CENTRO' ? 'Lado centro' : 'Além do viaduto'}
          </p>
          <p className="text-[11px] text-muted tabular-nums">
            {store.razaoSocial} · CNPJ/CPF {store.cnpjOuCpf}
          </p>
        </div>

        <a
          href={storeWhatsAppHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 shrink-0 items-center justify-center border border-line px-5 text-[13px] font-medium text-ivory transition-colors hover:border-ivory/60"
        >
          Conversar no WhatsApp
        </a>
      </section>

      <section className="space-y-6">
        <SectionTitle title="Catálogo" meta={`${products.length} peças`} />

        <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              store={store}
              media={state.media.filter((m) => m.produtoId === product.id)}
              variants={state.variants.filter((v) => v.produtoId === product.id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
