'use client';

import { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { NavArrowLeft } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { EditorialMediaPlayer } from '@/components/ui/EditorialMediaPlayer';
import { Button, ButtonLink, Kicker } from '@/components/ui/primitives';
import { formatBRL } from '@/domain/value-objects/money';

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { state, addToCart } = useEamoda();

  const product = useMemo(
    () => state.products.find((p) => p.id === id),
    [state.products, id]
  );

  const store = useMemo(
    () => (product ? state.stores.find((s) => s.id === product.lojaId) : undefined),
    [state.stores, product]
  );

  const mediaList = useMemo(
    () =>
      product
        ? state.media
            .filter((m) => m.produtoId === product.id)
            .sort((a, b) => a.ordem - b.ordem)
        : [],
    [state.media, product]
  );

  const variants = useMemo(
    () => (product ? state.variants.filter((v) => v.produtoId === product.id) : []),
    [state.variants, product]
  );

  const [selectedMediaIndex, setSelectedMediaIndex] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string>(() => {
    const firstAvailable = variants.find((v) => v.estoqueDisponivel > 0);
    return firstAvailable?.id ?? variants[0]?.id ?? '';
  });
  const [crossStorePrompt, setCrossStorePrompt] = useState<string | null>(null);

  if (!product || !store) {
    return (
      <div className="mx-auto max-w-lg border border-line bg-surface p-8 text-center">
        <p className="font-serif text-2xl font-normal text-ivory">Peça não encontrada</p>
        <ButtonLink href="/" variant="secondary" className="mt-6">
          Voltar à vitrine
        </ButtonLink>
      </div>
    );
  }

  const activeVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const activeMedia = mediaList[selectedMediaIndex] ?? mediaList[0];

  const handleAdd = (replaceDifferentStore = false) => {
    if (!activeVariant || activeVariant.estoqueDisponivel <= 0) return;

    const result = addToCart(
      {
        lojaId: store.id,
        produtoId: product.id,
        variacaoId: activeVariant.id,
        quantidade: 1,
      },
      replaceDifferentStore
    );

    if (!result.ok && result.conflictStoreName) {
      setCrossStorePrompt(result.conflictStoreName);
      return;
    }

    if (result.ok) {
      setCrossStorePrompt(null);
      router.push('/sacola');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-ivory"
        >
          <NavArrowLeft width={16} height={16} strokeWidth={1.3} />
          Voltar à vitrine
        </Link>
        <Link
          href={`/lojas/${store.slug}`}
          className="text-[12px] text-ivory underline decoration-line underline-offset-4 hover:decoration-ivory"
        >
          {store.nomeFantasia}
        </Link>
      </div>

      <div className="grid gap-10 md:grid-cols-12">
        {/* Media Gallery + Short Video */}
        <div className="space-y-4 md:col-span-6">
          {activeMedia ? (
            <EditorialMediaPlayer media={activeMedia} title={product.titulo} />
          ) : (
            <div className="flex aspect-[3/4] items-center justify-center bg-surface text-xs text-muted">
              Sem mídia cadastrada
            </div>
          )}

          {mediaList.length > 1 && (
            <div className="flex items-center gap-5 border-b border-line pb-2">
              {mediaList.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMediaIndex(idx)}
                  className={`min-h-9 border-b pb-1 text-[12px] font-medium transition-colors ${
                    idx === selectedMediaIndex
                      ? 'border-ivory text-ivory'
                      : 'border-transparent text-muted hover:text-ivory'
                  }`}
                >
                  {m.tipo === 'VIDEO' ? 'Vídeo' : `Foto ${idx + 1}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info & Real-Time Variant Stock */}
        <div className="space-y-6 md:col-span-6">
          <div className="space-y-3 border-b border-line pb-6">
            <Kicker>{store.nomeFantasia}</Kicker>

            <h1 className="font-serif text-3xl font-normal leading-tight tracking-tight text-ivory md:text-4xl">
              {product.titulo}
            </h1>

            <p className="text-[18px] text-ivory tabular-nums">
              {formatBRL(product.precoCentavos)}
            </p>

            <p className="pt-1 text-sm leading-relaxed text-muted">
              {product.descricao}
            </p>

            <p
              className={`pt-1 text-[12px] ${
                product.statusMidia === 'CURADORIA_EAREC'
                  ? 'text-champagne'
                  : 'text-muted'
              }`}
            >
              {product.statusMidia === 'CURADORIA_EAREC'
                ? 'Fotografia e vídeo: EAREC'
                : 'Fotos enviadas pela loja'}
            </p>
          </div>

          {/* Store location */}
          <div className="border-b border-line pb-5 text-[13px] text-muted">
            <p className="text-ivory">{store.nomeFantasia}</p>
            <p className="mt-0.5">
              {store.endereco}, {store.bairro} ·{' '}
              {store.referenciaViaduto === 'LADO_CENTRO'
                ? 'Lado centro'
                : 'Além do viaduto'}
            </p>
          </div>

          {/* Variant Grid */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] text-muted">Tamanho e cor</span>
              {activeVariant && (
                <span
                  className={`text-[12px] tabular-nums ${
                    activeVariant.estoqueDisponivel === 0
                      ? 'text-accent'
                      : activeVariant.estoqueDisponivel === 1
                        ? 'text-accent'
                        : 'text-muted'
                  }`}
                >
                  {activeVariant.estoqueDisponivel === 0
                    ? 'Esgotado'
                    : activeVariant.estoqueDisponivel === 1
                      ? 'Última unidade'
                      : `${activeVariant.estoqueDisponivel} disponíveis`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {variants.map((v) => {
                const isSelected = activeVariant?.id === v.id;
                const soldOut = v.estoqueDisponivel <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`flex min-h-[54px] flex-col items-start justify-center border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-ivory bg-surface'
                        : soldOut
                          ? 'border-line opacity-55'
                          : 'border-line hover:border-ivory/50'
                    }`}
                  >
                    <span
                      className={`text-sm font-medium ${
                        soldOut ? 'text-muted/50 line-through' : 'text-ivory'
                      }`}
                    >
                      {v.tamanhoOuNumeracao}
                    </span>
                    <span className="text-[11px] text-muted">{v.cor}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {crossStorePrompt && (
            <div className="space-y-3 border border-line bg-surface p-4 text-[13px]">
              <p className="font-medium text-ivory">
                Sua sacola já possui itens de {crossStorePrompt}.
              </p>
              <p className="text-[12px] text-muted">
                Cada pedido reúne peças de uma loja para cálculo único do viaduto. Deseja substituir sua sacola por esta peça?
              </p>
              <div className="flex gap-3">
                <Button variant="primary" onClick={() => handleAdd(true)}>
                  Sim, trocar sacola
                </Button>
                <Button variant="secondary" onClick={() => setCrossStorePrompt(null)}>
                  Cancelar
                </Button>
              </div>
            </div>
          )}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={!activeVariant || activeVariant.estoqueDisponivel <= 0}
            onClick={() => handleAdd(false)}
          >
            {activeVariant && activeVariant.estoqueDisponivel > 0
              ? `Adicionar à sacola — ${formatBRL(product.precoCentavos)}`
              : 'Variação esgotada'}
          </Button>
        </div>
      </div>
    </div>
  );
}
