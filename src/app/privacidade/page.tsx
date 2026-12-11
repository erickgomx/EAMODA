'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { Button, Kicker, SectionTitle } from '@/components/ui/primitives';

export default function PrivacidadePage() {
  const { activeUser, dispatchAction } = useEamoda();
  const [confirming, setConfirming] = useState(false);

  const handleAnonymize = async () => {
    if (!activeUser) return;
    await dispatchAction(
      'requestLgpdDataDeletion',
      {},
      'Seus dados pessoais foram anonimizados conforme a LGPD.'
    );
    setConfirming(false);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-2 border-b border-line pb-6">
        <Kicker>Lei nº 13.709/2018 · LGPD</Kicker>
        <h1 className="font-serif text-3xl font-normal text-ivory md:text-4xl">
          Política de Privacidade
        </h1>
        <p className="text-sm text-muted">
          Tratamento mínimo de dados pessoais para viabilizar compras, reservas e entregas locais em Goianinha, RN.
        </p>
      </div>

      <section className="space-y-3">
        <SectionTitle title="1. Dados coletados e finalidade" />
        <p className="text-sm leading-relaxed text-muted">
          Coletamos apenas nome, número de WhatsApp e endereço de entrega (quando selecionada a modalidade entrega) estritamente para preparar o pedido na loja, gerar o código de rastreio e permitir a entrega pelo mototáxi. De lojistas e mototáxis coletamos dados cadastrais e fiscais exigidos pelo Decreto nº 7.962/2013 e para repasses via Pix.
        </p>
      </section>

      <section className="space-y-3">
        <SectionTitle title="2. Minimização após a entrega" />
        <p className="text-sm leading-relaxed text-muted">
          Assim que uma corrida é concluída, o endereço completo do cliente é mascarado no histórico do entregador. A página de acompanhamento do pedido exige token exclusivo ou verificação dos últimos dígitos do WhatsApp para evitar acesso indevido.
        </p>
      </section>

      <section className="space-y-4">
        <SectionTitle title="3. Direitos do titular e exclusão" />
        <p className="text-sm leading-relaxed text-muted">
          Você pode solicitar a anonimização dos seus dados cadastrais a qualquer momento, preservando apenas registros fiscais obrigatórios por lei.
        </p>

        {activeUser ? (
          <div className="border border-line bg-surface p-5">
            <p className="text-[13px] text-ivory">
              Conta autenticada: <span className="font-medium">{activeUser.nome}</span>
            </p>
            {!confirming ? (
              <Button
                variant="secondary"
                className="mt-4"
                onClick={() => setConfirming(true)}
              >
                Solicitar anonimização dos meus dados
              </Button>
            ) : (
              <div className="mt-4 space-y-3">
                <p className="text-[12px] text-accent">
                  Esta ação substitui seu nome, telefone e endereços nos pedidos vinculados por registros anônimos. Confirmar?
                </p>
                <div className="flex gap-3">
                  <Button variant="accent" onClick={handleAnonymize}>
                    Confirmar anonimização
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirming(false)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[12px] text-muted">
            Para solicitar anonimização automatizada, acesse sua conta em{' '}
            <Link href="/entrar" className="text-ivory underline underline-offset-4">
              Entrar
            </Link>
            .
          </p>
        )}
      </section>
    </div>
  );
}
