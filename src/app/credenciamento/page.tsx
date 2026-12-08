'use client';

import { useState } from 'react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import {
  Button,
  ButtonLink,
  Input,
  Kicker,
  Label,
  Segmented,
  Select,
} from '@/components/ui/primitives';
import { formatBRL } from '@/domain/value-objects/money';
import type { ViaductSide } from '@/domain/entities/types';

export default function CredenciamentoPage() {
  const { state, app, runAction } = useEamoda();
  const [tab, setTab] = useState<'LOJA' | 'MOTOTAXI'>('LOJA');
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  // Store form
  const [nomeResponsavel, setNomeResponsavel] = useState('');
  const [nomeFantasia, setNomeFantasia] = useState('');
  const [categoriaPrincipal, setCategoriaPrincipal] = useState('Moda Feminina & Acessórios');
  const [endereco, setEndereco] = useState('');
  const [bairro, setBairro] = useState('Centro');
  const [referenciaViaduto, setReferenciaViaduto] = useState<ViaductSide>('LADO_CENTRO');
  const [whatsappComercial, setWhatsappComercial] = useState('');
  const [referenciasComerciais, setReferenciasComerciais] = useState('');
  const [planoId, setPlanoId] = useState(state.plans[0]?.id ?? 'plan_essencial');

  // Mototaxi form
  const [nomeExibicao, setNomeExibicao] = useState('');
  const [telefoneWhatsapp, setTelefoneWhatsapp] = useState('');
  const [veiculoModelo, setVeiculoModelo] = useState('');
  const [placaOuIdentificacao, setPlacaOuIdentificacao] = useState('');
  const [chavePix, setChavePix] = useState('');

  const handleSubmitStore = (e: React.FormEvent) => {
    e.preventDefault();
    const res = runAction(
      () =>
        app.submitStoreApplication({
          nomeResponsavel,
          nomeFantasia,
          categoriaPrincipal,
          endereco,
          bairro,
          referenciaViaduto,
          whatsappComercial,
          referenciasComerciais,
          planoId,
        }),
      'Solicitação de credenciamento enviada.'
    );
    if (res) {
      setSubmittedMessage(
        `A loja "${res.nomeFantasia}" entrou na fila de aprovação (status: PENDENTE). Acesse Gestão para aprovar.`
      );
      setNomeResponsavel('');
      setNomeFantasia('');
      setEndereco('');
      setWhatsappComercial('');
      setReferenciasComerciais('');
    }
  };

  const handleSubmitMototaxi = (e: React.FormEvent) => {
    e.preventDefault();
    const res = runAction(
      () =>
        app.submitMototaxiApplication({
          nomeExibicao,
          telefoneWhatsapp,
          veiculoModelo,
          placaOuIdentificacao,
          chavePix,
        }),
      'Solicitação de afiliação enviada.'
    );
    if (res) {
      setSubmittedMessage(
        `O cadastro de "${res.nomeExibicao}" aguarda aprovação. Acesse Gestão para liberar corridas.`
      );
      setNomeExibicao('');
      setTelefoneWhatsapp('');
      setVeiculoModelo('');
      setPlacaOuIdentificacao('');
      setChavePix('');
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="space-y-2">
        <Kicker>Plataforma fechada e curada</Kicker>
        <h1 className="font-serif text-3xl font-normal text-ivory md:text-4xl">
          Credenciamento
        </h1>
        <p className="text-sm text-muted">
          Nenhuma loja ou entregador entra ativo automaticamente. Envie seus dados para análise.
        </p>
      </div>

      {submittedMessage && (
        <div className="space-y-3 border border-line bg-surface p-5">
          <p className="text-sm font-medium text-ivory">Solicitação registrada</p>
          <p className="text-[13px] text-muted">{submittedMessage}</p>
          <ButtonLink href="/admin" variant="secondary">
            Ir para Gestão
          </ButtonLink>
        </div>
      )}

      <Segmented
        options={[
          { value: 'LOJA' as const, label: 'Loja' },
          { value: 'MOTOTAXI' as const, label: 'Mototáxi' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'LOJA' ? (
        <form
          onSubmit={handleSubmitStore}
          className="space-y-5 border border-line bg-surface p-6"
        >
          <h2 className="font-serif text-2xl font-normal text-ivory">
            Solicitação de loja
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Nome fantasia da loja</Label>
              <Input
                type="text"
                required
                value={nomeFantasia}
                onChange={(e) => setNomeFantasia(e.target.value)}
                placeholder="Ex.: Boutique Potiguar"
              />
            </div>
            <div>
              <Label>Nome do responsável / gestor</Label>
              <Input
                type="text"
                required
                value={nomeResponsavel}
                onChange={(e) => setNomeResponsavel(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Segmento / mix multimarcas</Label>
              <Input
                type="text"
                required
                value={categoriaPrincipal}
                onChange={(e) => setCategoriaPrincipal(e.target.value)}
              />
            </div>
            <div>
              <Label>WhatsApp comercial</Label>
              <Input
                type="tel"
                required
                value={whatsappComercial}
                onChange={(e) => setWhatsappComercial(e.target.value)}
                placeholder="(84) 99900-0000"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label>Endereço em Goianinha, RN</Label>
              <Input
                type="text"
                required
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                placeholder="Rua, número..."
              />
            </div>
            <div>
              <Label>Bairro</Label>
              <Input
                type="text"
                required
                value={bairro}
                onChange={(e) => setBairro(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Localização em relação ao viaduto</Label>
              <Select
                value={referenciaViaduto}
                onChange={(e) => setReferenciaViaduto(e.target.value as ViaductSide)}
              >
                <option value="LADO_CENTRO">Lado centro</option>
                <option value="ALEM_VIADUTO">Além do viaduto</option>
              </Select>
            </div>

            <div>
              <Label>Plano pretendido</Label>
              <Select value={planoId} onChange={(e) => setPlanoId(e.target.value)}>
                {state.plans
                  .filter((p) => p.ativo)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} — {formatBRL(p.mensalidadeCentavos)}/mês
                    </option>
                  ))}
              </Select>
            </div>
          </div>

          <div>
            <Label>Referências da loja / Instagram</Label>
            <Input
              type="text"
              value={referenciasComerciais}
              onChange={(e) => setReferenciasComerciais(e.target.value)}
              placeholder="Ex.: @boutiquepotiguar, próximo ao mercado"
            />
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full">
            Enviar solicitação de loja
          </Button>
        </form>
      ) : (
        <form
          onSubmit={handleSubmitMototaxi}
          className="space-y-5 border border-line bg-surface p-6"
        >
          <h2 className="font-serif text-2xl font-normal text-ivory">
            Solicitação de mototáxi
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Nome / identificação</Label>
              <Input
                type="text"
                required
                value={nomeExibicao}
                onChange={(e) => setNomeExibicao(e.target.value)}
                placeholder="Ex.: Marcos Moto Express"
              />
            </div>
            <div>
              <Label>WhatsApp de contato</Label>
              <Input
                type="tel"
                required
                value={telefoneWhatsapp}
                onChange={(e) => setTelefoneWhatsapp(e.target.value)}
                placeholder="(84) 99800-0000"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Moto / modelo e cor</Label>
              <Input
                type="text"
                required
                value={veiculoModelo}
                onChange={(e) => setVeiculoModelo(e.target.value)}
                placeholder="Ex.: Honda CG 160 Vermelha"
              />
            </div>
            <div>
              <Label>Placa ou nº de identificação</Label>
              <Input
                type="text"
                required
                value={placaOuIdentificacao}
                onChange={(e) => setPlacaOuIdentificacao(e.target.value)}
                placeholder="Ex.: RGN-3A45"
              />
            </div>
          </div>

          <div>
            <Label>Chave Pix para repasses</Label>
            <Input
              type="text"
              required
              value={chavePix}
              onChange={(e) => setChavePix(e.target.value)}
              placeholder="CPF, telefone ou e-mail Pix"
            />
          </div>

          <Button type="submit" variant="primary" size="lg" className="w-full">
            Enviar cadastro de mototáxi
          </Button>
        </form>
      )}
    </div>
  );
}
