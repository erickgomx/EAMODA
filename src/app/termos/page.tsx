import Link from 'next/link';
import { Kicker, SectionTitle } from '@/components/ui/primitives';

export const metadata = {
  title: 'Termos de Uso — EAMODA',
};

export default function TermosPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-2 border-b border-line pb-6">
        <Kicker>Conformidade e transparência · Versão 2026-12</Kicker>
        <h1 className="font-serif text-3xl font-normal text-ivory md:text-4xl">
          Termos de Uso
        </h1>
        <p className="text-sm text-muted">
          Regras aplicáveis a consumidores, lojas parceiras e mototáxis independentes no polo comercial de Goianinha, RN.
        </p>
      </div>

      <section className="space-y-3">
        <SectionTitle title="1. Papel da plataforma" />
        <p className="text-sm leading-relaxed text-muted">
          O EAMODA atua como vitrine curada e infraestrutura tecnológica de conexão entre lojas físicas credenciadas em Goianinha, consumidores e entregadores autônomos. Cada venda é faturada diretamente pela loja identificada na ficha do produto e no resumo do pedido, cabendo à loja a emissão do documento fiscal e a garantia da autenticidade e disponibilidade das peças.
        </p>
      </section>

      <section className="space-y-3">
        <SectionTitle title="2. Trocas, devoluções e arrependimento (CDC)" />
        <p className="text-sm leading-relaxed text-muted">
          Para compras concluídas pelo canal online, o consumidor possui direito de arrependimento em até 7 (sete) dias corridos a contar do recebimento (Art. 49 do Código de Defesa do Consumidor), desde que a peça esteja sem sinais de uso e com etiquetas preservadas. Trocas por tamanho ou numeração podem ser realizadas diretamente no balcão da loja parceira conforme disponibilidade de grade.
        </p>
      </section>

      <section className="space-y-3">
        <SectionTitle title="3. Reservas temporárias e regra do viaduto" />
        <p className="text-sm leading-relaxed text-muted">
          Pedidos iniciados pelo canal WhatsApp geram reserva temporária com prazo exibido no momento da solicitação. Caso a confirmação não ocorra dentro do prazo, os itens retornam automaticamente ao estoque da vitrine. As entregas em Goianinha seguem os valores vigentes exibidos no checkout para entregas por dentro ou atravessando o viaduto, sendo a retirada em loja sempre gratuita.
        </p>
      </section>

      <section className="space-y-3">
        <SectionTitle title="4. Mototáxis parceiros (autonomia)" />
        <p className="text-sm leading-relaxed text-muted">
          Os mototáxis credenciados atuam de forma autônoma e independente, sem vínculo empregatício, sem exclusividade, sem meta mínima e com total liberdade para alternar entre Online e Offline ou recusar chamados. Para proteção contra fraudes, entregas exigem confirmação do PIN de 4 dígitos fornecido pelo cliente.
        </p>
      </section>

      <section className="space-y-3">
        <SectionTitle title="5. Direitos de imagem e conteúdo" />
        <p className="text-sm leading-relaxed text-muted">
          As lojas parceiras autorizam a produção e exibição de fotografias e vídeos curados na plataforma enquanto mantiverem vínculo ativo. O uso comercial externo do acervo audiovisual produzido pela equipe de curadoria segue os termos do plano contratado.
        </p>
      </section>

      <div className="border-t border-line pt-6 text-[13px]">
        <Link
          href="/privacidade"
          className="text-ivory underline decoration-line underline-offset-4 hover:decoration-ivory"
        >
          Ler Política de Privacidade (LGPD)
        </Link>
      </div>
    </div>
  );
}
