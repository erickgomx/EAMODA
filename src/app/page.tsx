'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { ProductCard } from '@/components/storefront/ProductCard';
import {
  Button,
  ButtonLink,
  Input,
  Kicker,
  SectionTitle,
  Segmented,
  Select,
} from '@/components/ui/primitives';
import { filterStorefrontProducts } from '@/domain/policies/catalogRankingPolicy';
import { formatBRL } from '@/domain/value-objects/money';
import type { ProductCategory } from '@/domain/entities/types';

const CATEGORIES: Array<{ value: ProductCategory | 'TODAS'; label: string }> = [
  { value: 'TODAS', label: 'Todas' },
  { value: 'Vestidos', label: 'Vestidos' },
  { value: 'Conjuntos', label: 'Conjuntos' },
  { value: 'Calçados', label: 'Calçados' },
  { value: 'Bolsas & Acessórios', label: 'Bolsas e Acessórios' },
  { value: 'Masculino', label: 'Masculino' },
];

const QUICK_SIZES = ['Todos', 'P', 'M', 'G', 'GG', '36', '37', '38', '40', '41', 'Único'];

type SortOrder = 'CURADORIA' | 'MENOR_PRECO' | 'MAIOR_PRECO' | 'RECENTES';

export default function HomePage() {
  const { state } = useEamoda();
  const [query, setQuery] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory | 'TODAS'>('TODAS');
  const [tamanho, setTamanho] = useState('Todos');
  const [onlyCurated, setOnlyCurated] = useState(false);
  const [hideSoldOut, setHideSoldOut] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>('CURADORIA');

  const approvedStores = useMemo(
    () => state.stores.filter((s) => s.statusAprovacao === 'APROVADO'),
    [state.stores]
  );

  const products = useMemo(() => {
    const base = filterStorefrontProducts(
      state.products,
      state.variants,
      state.stores,
      state.plans,
      {
        query,
        categoria,
        tamanho,
        apenasCuradoriaEarec: onlyCurated,
      }
    );

    const filtered = hideSoldOut
      ? base.filter((p) =>
          state.variants.some((v) => v.produtoId === p.id && v.estoqueDisponivel > 0)
        )
      : base;

    if (sortOrder === 'MENOR_PRECO') {
      return [...filtered].sort((a, b) => a.precoCentavos - b.precoCentavos);
    }
    if (sortOrder === 'MAIOR_PRECO') {
      return [...filtered].sort((a, b) => b.precoCentavos - a.precoCentavos);
    }
    if (sortOrder === 'RECENTES') {
      return [...filtered].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    }
    return filtered;
  }, [
    state.products,
    state.variants,
    state.stores,
    state.plans,
    query,
    categoria,
    tamanho,
    onlyCurated,
    hideSoldOut,
    sortOrder,
  ]);

  return (
    <div className="space-y-12">
      {/* Editorial Hero */}
      <section className="grid items-center gap-8 border-b border-line pb-10 md:grid-cols-12">
        <div className="space-y-5 md:col-span-7">
          <Kicker>Goianinha, RN — Coleção da semana</Kicker>
          <h1 className="font-serif text-4xl font-normal leading-[1.05] tracking-tight text-ivory md:text-6xl">
            Moda local, escolhida com olhar editorial.
          </h1>
          <p className="max-w-lg text-sm leading-relaxed text-muted">
            Peças em estoque real nas lojas de Goianinha. Retirada grátis no balcão ou entrega no mesmo dia ({formatBRL(state.config.freteDentroCentavos)} por dentro ou {formatBRL(state.config.freteViadutoCentavos)} atravessando o viaduto).
          </p>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <ButtonLink href="#vitrine" variant="primary" size="lg">
              Ver vitrine
            </ButtonLink>
            <Link
              href="/credenciamento"
              className="min-h-11 inline-flex items-center text-[13px] font-medium text-ivory underline decoration-line underline-offset-4 transition-colors hover:decoration-ivory"
            >
              Credenciar loja ou mototáxi
            </Link>
          </div>
        </div>

        <div className="md:col-span-5">
          <div className="aspect-[16/10] w-full overflow-hidden bg-surface md:aspect-[4/5]">
            <img
              src="/media/vestido-linho-champagne.webp"
              alt="Editorial EAMODA Goianinha"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Partner Stores */}
      <section className="space-y-5">
        <SectionTitle
          title="Lojas parceiras"
          meta={`${approvedStores.length} ativas`}
        />

        <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
          {approvedStores.map((store) => {
            const count = state.products.filter(
              (p) =>
                p.lojaId === store.id &&
                p.ativo &&
                p.statusMidia !== 'EM_FILA_REVISAO' &&
                p.statusMidia !== 'REJEITADA_AJUSTE'
            ).length;

            return (
              <Link
                key={store.id}
                href={`/lojas/${store.slug}`}
                className="min-w-[240px] shrink-0 border border-line bg-surface p-4 transition-colors hover:border-ivory/50"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-serif text-lg font-normal text-ivory">
                    {store.nomeFantasia}
                  </p>
                  <span className="text-[11px] text-muted tabular-nums">
                    {count}
                  </span>
                </div>
                <p className="mt-1 truncate text-[12px] text-muted">
                  {store.categoriaPrincipal}
                </p>
                <p className="mt-3 text-[12px] text-ivory/80">
                  {store.bairro} ·{' '}
                  {store.referenciaViaduto === 'LADO_CENTRO'
                    ? 'Lado centro'
                    : 'Além do viaduto'}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Filters & Product Grid */}
      <section id="vitrine" className="space-y-6">
        <SectionTitle title="Vitrine" meta={`${products.length} peças`} />

        <div className="space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 md:max-w-md">
              <Search
                width={16}
                height={16}
                strokeWidth={1.3}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar peça, tecido ou loja..."
                aria-label="Buscar peças ou lojas"
                className="pl-10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => setOnlyCurated((v) => !v)}
                className={`min-h-11 border-b text-[13px] font-medium transition-colors ${
                  onlyCurated
                    ? 'border-champagne text-champagne'
                    : 'border-transparent text-muted hover:text-ivory'
                }`}
              >
                {onlyCurated ? 'Curadoria ativa' : 'Curadoria'}
              </button>

              <button
                type="button"
                onClick={() => setHideSoldOut((v) => !v)}
                className={`min-h-11 border-b text-[13px] font-medium transition-colors ${
                  hideSoldOut
                    ? 'border-ivory text-ivory'
                    : 'border-transparent text-muted hover:text-ivory'
                }`}
              >
                {hideSoldOut ? 'Ocultando esgotados' : 'Ocultar esgotados'}
              </button>

              <Select
                aria-label="Ordenar vitrine"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                className="w-44"
              >
                <option value="CURADORIA">Ordenar: Curadoria</option>
                <option value="MENOR_PRECO">Menor preço</option>
                <option value="MAIOR_PRECO">Maior preço</option>
                <option value="RECENTES">Mais recentes</option>
              </Select>
            </div>
          </div>

          <Segmented
            options={CATEGORIES}
            value={categoria}
            onChange={setCategoria}
          />

          <div className="no-scrollbar flex items-center gap-4 overflow-x-auto pb-1">
            <span className="shrink-0 text-[11px] uppercase tracking-[0.16em] text-muted">
              Grade
            </span>
            {QUICK_SIZES.map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setTamanho(sz)}
                className={`min-h-9 shrink-0 border-b px-1 text-[12px] tabular-nums transition-colors ${
                  tamanho === sz
                    ? 'border-ivory font-medium text-ivory'
                    : 'border-transparent text-muted hover:text-ivory'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        {products.length === 0 ? (
          <div className="border border-line bg-surface p-10 text-center">
            <p className="text-sm text-ivory">
              Nenhuma peça encontrada com esse filtro e estoque disponível.
            </p>
            <Button
              variant="secondary"
              className="mt-5"
              onClick={() => {
                setQuery('');
                setCategoria('TODAS');
                setTamanho('Todos');
                setOnlyCurated(false);
                setHideSoldOut(false);
              }}
            >
              Limpar filtros
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                store={state.stores.find((s) => s.id === product.lojaId)}
                media={state.media.filter((m) => m.produtoId === product.id)}
                variants={state.variants.filter((v) => v.produtoId === product.id)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
