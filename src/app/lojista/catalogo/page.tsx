'use client';

import { useMemo, useState } from 'react';
import { Xmark } from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { RbacNotice } from '@/components/layout/RbacNotice';
import { MerchantNav } from '@/components/merchant/MerchantNav';
import {
  Button,
  Input,
  Kicker,
  Label,
  SectionTitle,
  Select,
  StatusText,
  Textarea,
} from '@/components/ui/primitives';
import { MEDIA_STATUS_META } from '@/domain/state-machines/mediaCurationMachine';
import { formatBRL } from '@/domain/value-objects/money';
import type { MediaType, Product, ProductCategory } from '@/domain/entities/types';

export default function LojistaCatalogoPage() {
  const { state, activeUser, activeStoreId, dispatchAction, uploadMedia } = useEamoda();

  const isAllowed =
    activeUser?.perfil === 'LOJISTA_GESTOR' || activeUser?.perfil === 'VENDEDOR_BALCAO';

  const store = useMemo(
    () => (activeStoreId ? state.stores.find((s) => s.id === activeStoreId) : undefined),
    [state.stores, activeStoreId]
  );

  const [titulo, setTitulo] = useState('');
  const [categoria, setCategoria] = useState<ProductCategory>('Vestidos');
  const [precoReais, setPrecoReais] = useState('189.90');
  const [descricao, setDescricao] = useState('');
  const [observacaoCuradoria, setObservacaoCuradoria] = useState('');
  const [mediaUrl, setMediaUrl] = useState('/media/vestido-linho-champagne.webp');
  const [mediaTipo, setMediaTipo] = useState<MediaType>('FOTO');
  const [uploading, setUploading] = useState(false);
  const [variacoes, setVariacoes] = useState([
    { tamanhoOuNumeracao: 'P', cor: 'Champagne', estoqueDisponivel: 2 },
    { tamanhoOuNumeracao: 'M', cor: 'Champagne', estoqueDisponivel: 3 },
  ]);

  // Edit product modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPriceReais, setEditPriceReais] = useState('');
  const [editDesc, setEditDesc] = useState('');

  // Add variant modal state
  const [addingVariantFor, setAddingVariantFor] = useState<Product | null>(null);
  const [newSize, setNewSize] = useState('G');
  const [newColor, setNewColor] = useState('Preto');
  const [newStock, setNewStock] = useState(2);

  if (!isAllowed || !store || !activeUser) {
    return (
      <RbacNotice
        title="Catálogo da loja"
        description="Alterne para o perfil de Lojista Gestor para cadastrar peças e acompanhar a fila de curadoria."
        suggestedUserId="usr_gestora_camila"
        suggestedLabel="Gestora Camila"
      />
    );
  }

  const canManageCatalog = activeUser.perfil === 'LOJISTA_GESTOR';
  const storeProducts = state.products.filter((p) => p.lojaId === store.id);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMedia(file);
      if (uploaded) {
        setMediaTipo(uploaded.tipo);
        setMediaUrl(uploaded.url);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Number(precoReais.replace(',', '.'));
    const precoCentavos = Math.round((Number.isFinite(numericPrice) ? numericPrice : 0) * 100);

    const created = await dispatchAction(
      'createProductDraft',
      {
        lojaId: store.id,
        categoria,
        titulo,
        descricao,
        precoCentavos,
        observacaoCuradoria:
          observacaoCuradoria || 'Aguardando captação audiovisual na próxima pauta.',
        variacoes,
        midias: [{ tipo: mediaTipo, url: mediaUrl }],
      },
      state.config.permitirPublicacaoPreviaImediata
        ? 'Peça publicada como Prévia da loja e enviada para pauta de curadoria.'
        : 'Peça enviada para fila de revisão.'
    );

    if (created) {
      setTitulo('');
      setDescricao('');
      setObservacaoCuradoria('');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const numericPrice = Number(editPriceReais.replace(',', '.'));
    const precoCentavos = Math.round((Number.isFinite(numericPrice) ? numericPrice : 0) * 100);

    const res = await dispatchAction(
      'updateProduct',
      {
        produtoId: editingProduct.id,
        titulo: editTitle,
        descricao: editDesc,
        precoCentavos,
      },
      'Peça atualizada.'
    );
    if (res) {
      setEditingProduct(null);
    }
  };

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingVariantFor) return;
    const res = await dispatchAction(
      'addProductVariant',
      {
        produtoId: addingVariantFor.id,
        tamanhoOuNumeracao: newSize,
        cor: newColor,
        estoqueDisponivel: newStock,
      },
      'Variação adicionada à grade.'
    );
    if (res) {
      setAddingVariantFor(null);
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Kicker>Fluxo híbrido de mídia</Kicker>
          <h1 className="mt-1 font-serif text-3xl font-normal text-ivory">
            Peças e curadoria
          </h1>
        </div>
        <MerchantNav />
      </div>

      {canManageCatalog ? (
        <form
          onSubmit={handleCreateProduct}
          className="space-y-5 border border-line bg-surface p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
            <h2 className="font-serif text-2xl font-normal text-ivory">
              Cadastrar peça
            </h2>
            <StatusText
              tone={state.config.permitirPublicacaoPreviaImediata ? 'amber' : 'neutral'}
            >
              {state.config.permitirPublicacaoPreviaImediata
                ? 'Publica como Prévia + pauta'
                : 'Vai para revisão inicial'}
            </StatusText>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Título da peça</Label>
              <Input
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: Vestido Longo Viscose Terracota"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Categoria</Label>
                <Select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value as ProductCategory)}
                >
                  <option value="Vestidos">Vestidos</option>
                  <option value="Conjuntos">Conjuntos</option>
                  <option value="Calçados">Calçados</option>
                  <option value="Bolsas & Acessórios">Bolsas e Acessórios</option>
                  <option value="Masculino">Masculino</option>
                </Select>
              </div>
              <div>
                <Label>Preço (R$)</Label>
                <Input
                  type="text"
                  required
                  value={precoReais}
                  onChange={(e) => setPrecoReais(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>
          </div>

          <div>
            <Label>Descrição e detalhes de tecido / caimento</Label>
            <Textarea
              rows={2}
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Detalhes do material, modelagem e indicação de uso..."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Foto ou vídeo provisório (otimizado no servidor)</Label>
              <label className="flex min-h-11 cursor-pointer items-center justify-center border border-dashed border-line px-3 text-[13px] text-ivory transition-colors hover:border-ivory/60">
                {uploading ? 'Enviando...' : 'Selecionar foto ou vídeo'}
                <input
                  type="file"
                  accept="image/*,video/*"
                  disabled={uploading}
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            </div>
            <div>
              <Label>Nota para a pauta de curadoria</Label>
              <Input
                type="text"
                value={observacaoCuradoria}
                onChange={(e) => setObservacaoCuradoria(e.target.value)}
                placeholder="Ex.: Gravar vídeo de movimento na quarta-feira"
              />
            </div>
          </div>

          {/* Grade de Variações */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[12px] text-muted">Grade de variações</span>
              <button
                type="button"
                onClick={() =>
                  setVariacoes((prev) => [
                    ...prev,
                    { tamanhoOuNumeracao: 'G', cor: 'Preto', estoqueDisponivel: 2 },
                  ])
                }
                className="text-[12px] font-medium text-ivory underline decoration-line underline-offset-4 hover:decoration-ivory"
              >
                + Adicionar variação
              </button>
            </div>

            {variacoes.map((v, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <Input
                  type="text"
                  required
                  value={v.tamanhoOuNumeracao}
                  onChange={(e) =>
                    setVariacoes((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, tamanhoOuNumeracao: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Tam."
                  className="col-span-3"
                />
                <Input
                  type="text"
                  required
                  value={v.cor}
                  onChange={(e) =>
                    setVariacoes((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, cor: e.target.value } : item))
                    )
                  }
                  placeholder="Cor"
                  className="col-span-4"
                />
                <Input
                  type="number"
                  min={0}
                  value={v.estoqueDisponivel}
                  onChange={(e) =>
                    setVariacoes((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, estoqueDisponivel: Number(e.target.value) || 0 }
                          : item
                      )
                    )
                  }
                  className="col-span-3 tabular-nums"
                />
                <button
                  type="button"
                  disabled={variacoes.length <= 1}
                  onClick={() => setVariacoes((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-2 min-h-11 text-[12px] text-muted hover:text-accent disabled:opacity-30"
                >
                  Remover
                </button>
              </div>
            ))}
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={uploading}>
            Enviar peça ao catálogo
          </Button>
        </form>
      ) : (
        <div className="border border-line bg-surface p-4 text-[13px] text-muted">
          O perfil <span className="text-ivory">Vendedor de Balcão</span> consulta o status abaixo, mas apenas o <span className="text-ivory">Lojista Gestor</span> publica ou edita peças.
        </div>
      )}

      {/* List */}
      <section className="space-y-4">
        <SectionTitle title="Status editorial" meta={`${storeProducts.length} peças`} />
        <div className="divide-y divide-line border-b border-line">
          {storeProducts.map((p) => {
            const media = state.media.filter((m) => m.produtoId === p.id);
            const hasVideo = media.some((m) => m.tipo === 'VIDEO');
            const meta = MEDIA_STATUS_META[p.statusMidia];

            return (
              <div key={p.id} className="space-y-3 py-5">
                <div className="flex gap-4">
                  <img
                    src={
                      media.find((m) => m.tipo === 'FOTO')?.url ??
                      '/media/vestido-linho-champagne.webp'
                    }
                    alt={p.titulo}
                    className="h-24 w-20 shrink-0 object-cover bg-surface"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <StatusText
                        tone={
                          p.statusMidia === 'CURADORIA_EAREC'
                            ? 'champagne'
                            : p.statusMidia === 'REJEITADA_AJUSTE'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {meta.shortLabel}
                      </StatusText>
                      {!p.ativo && <StatusText tone="neutral">Pausada</StatusText>}
                      {hasVideo && <span className="text-[11px] text-muted">Vídeo</span>}
                    </div>
                    <p className="truncate text-sm font-medium text-ivory">{p.titulo}</p>
                    <p className="text-sm text-ivory tabular-nums">
                      {formatBRL(p.precoCentavos)}
                    </p>
                    {p.observacaoCuradoria && (
                      <p className="line-clamp-2 text-[12px] text-muted">
                        {p.observacaoCuradoria}
                      </p>
                    )}
                  </div>
                </div>

                {canManageCatalog && (
                  <div className="flex flex-wrap gap-3">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditingProduct(p);
                        setEditTitle(p.titulo);
                        setEditPriceReais((p.precoCentavos / 100).toFixed(2));
                        setEditDesc(p.descricao);
                      }}
                    >
                      Editar peça
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setAddingVariantFor(p);
                        setNewSize('G');
                        setNewColor('Preto');
                        setNewStock(2);
                      }}
                    >
                      + Variação
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void dispatchAction(
                          'updateProduct',
                          { produtoId: p.id, ativo: !p.ativo },
                          p.ativo ? 'Peça pausada na vitrine.' : 'Peça reativada na vitrine.'
                        )
                      }
                    >
                      {p.ativo ? 'Pausar na vitrine' : 'Reativar na vitrine'}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md space-y-4 border border-line bg-surface p-6"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="font-serif text-xl font-normal text-ivory">Editar peça</h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1 text-muted hover:text-ivory"
                aria-label="Fechar"
              >
                <Xmark width={18} height={18} strokeWidth={1.3} />
              </button>
            </div>
            <div>
              <Label>Título</Label>
              <Input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
              />
            </div>
            <div>
              <Label>Preço (R$)</Label>
              <Input
                type="text"
                required
                value={editPriceReais}
                onChange={(e) => setEditPriceReais(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Textarea
                rows={3}
                required
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
              />
            </div>
            <Button type="submit" variant="primary" size="lg" className="w-full">
              Salvar alterações
            </Button>
          </form>
        </div>
      )}

      {/* Add Variant Modal */}
      {addingVariantFor && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center">
          <form
            onSubmit={handleAddVariant}
            className="w-full max-w-md space-y-4 border border-line bg-surface p-6"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h2 className="font-serif text-xl font-normal text-ivory">
                Nova variação
              </h2>
              <button
                type="button"
                onClick={() => setAddingVariantFor(null)}
                className="p-1 text-muted hover:text-ivory"
                aria-label="Fechar"
              >
                <Xmark width={18} height={18} strokeWidth={1.3} />
              </button>
            </div>
            <p className="text-[12px] text-muted">{addingVariantFor.titulo}</p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Tamanho</Label>
                <Input
                  type="text"
                  required
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                />
              </div>
              <div>
                <Label>Cor</Label>
                <Input
                  type="text"
                  required
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                />
              </div>
              <div>
                <Label>Estoque</Label>
                <Input
                  type="number"
                  min={0}
                  value={newStock}
                  onChange={(e) => setNewStock(Number(e.target.value) || 0)}
                  className="tabular-nums"
                />
              </div>
            </div>
            <Button type="submit" variant="primary" size="lg" className="w-full">
              Adicionar à grade
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
