import { z } from 'zod';

const SAFE_MEDIA_URL_REGEX = /^(https:\/\/|\/media\/|reel:\/\/|data:image\/(webp|jpeg|png);base64,)/i;

export const SafeMediaUrlSchema = z
  .string()
  .trim()
  .min(1, 'Informe uma mídia válida.')
  .max(2_500_000, 'Arquivo codificado excede o limite permitido.')
  .refine(
    (val) => SAFE_MEDIA_URL_REGEX.test(val),
    'URL de mídia deve usar HTTPS, asset /media/, reel:// ou imagem válida.'
  );

export const LoginSchema = z.object({
  whatsapp: z.string().trim().min(8, 'Informe o WhatsApp cadastrado.').max(24),
  password: z.string().min(4, 'Informe sua senha.').max(120),
});

export const AdjustStockSchema = z.object({
  variacaoId: z.string().min(1),
  delta: z.number().int().min(-100).max(100).refine((v) => v !== 0, 'Delta não pode ser zero.'),
  expectedVersion: z.number().int().min(1),
  motivo: z.string().max(120).optional(),
});

export const ExchangeVariantStockSchema = z.object({
  lojaId: z.string().min(1),
  fromVariantId: z.string().min(1),
  toVariantId: z.string().min(1),
  quantidade: z.number().int().min(1).max(20),
  motivo: z.string().trim().max(120).optional(),
}).refine((d) => d.fromVariantId !== d.toVariantId, {
  message: 'Selecione variações diferentes para realizar a troca.',
});

export const CreateReservationSchema = z.object({
  lojaId: z.string().min(1),
  variacaoId: z.string().min(1),
  quantidade: z.number().int().min(1).max(20),
  clienteReferencia: z.string().trim().min(2, 'Informe o nome ou referência do cliente.').max(80),
  ttlMinutosOverride: z.number().int().min(5).max(1440).optional(),
});

export const CheckoutOrderSchema = z
  .object({
    lojaId: z.string().min(1),
    clienteNome: z.string().trim().min(2, 'Informe seu nome completo.').max(80),
    clienteWhatsapp: z
      .string()
      .trim()
      .min(10, 'Informe um WhatsApp válido com DDD.')
      .max(20),
    canalCheckout: z.enum(['WHATSAPP', 'ONLINE']),
    tipoEntrega: z.enum(['RETIRADA', 'ENTREGA']),
    zonaViaduto: z.enum(['NENHUMA', 'DENTRO_7', 'VIADUTO_14']),
    enderecoEntrega: z.string().trim().max(160).optional(),
    bairroEntrega: z.string().trim().max(80).optional(),
    aceiteTermos: z.literal(true, {
      error: 'É necessário aceitar os Termos de Uso e Política de Privacidade.',
    }),
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
    itens: z
      .array(
        z.object({
          produtoId: z.string().min(1),
          variacaoId: z.string().min(1),
          quantidade: z.number().int().min(1).max(20),
        })
      )
      .min(1, 'A sacola não pode estar vazia.')
      .max(30),
  })
  .superRefine((data, ctx) => {
    if (data.tipoEntrega === 'ENTREGA') {
      if (!data.enderecoEntrega || data.enderecoEntrega.length < 5) {
        ctx.addIssue({
          code: 'custom',
          path: ['enderecoEntrega'],
          message: 'Informe o endereço de entrega em Goianinha.',
        });
      }
      if (data.zonaViaduto === 'NENHUMA') {
        ctx.addIssue({
          code: 'custom',
          path: ['zonaViaduto'],
          message: 'Selecione a condição da rota do viaduto.',
        });
      }
    }
  });

export const CreateProductDraftSchema = z.object({
  lojaId: z.string().min(1),
  categoria: z.enum(['Vestidos', 'Conjuntos', 'Calçados', 'Bolsas & Acessórios', 'Masculino']),
  titulo: z.string().trim().min(3, 'Título precisa ter ao menos 3 caracteres.').max(120),
  descricao: z.string().trim().min(5, 'Descreva a peça para o cliente e curadoria.').max(600),
  precoCentavos: z.number().int().min(500, 'Valor mínimo de R$ 5,00.').max(10_000_000),
  observacaoCuradoria: z.string().trim().max(300).optional(),
  variacoes: z
    .array(
      z.object({
        tamanhoOuNumeracao: z.string().trim().min(1).max(20),
        cor: z.string().trim().min(1).max(40),
        estampa: z.string().trim().max(40).optional(),
        estoqueDisponivel: z.number().int().min(0).max(500),
      })
    )
    .min(1, 'Adicione ao menos uma variação na grade.')
    .max(30),
  midias: z
    .array(
      z.object({
        tipo: z.enum(['FOTO', 'VIDEO']),
        url: SafeMediaUrlSchema,
        posterUrl: SafeMediaUrlSchema.optional(),
      })
    )
    .min(1, 'Inclua ao menos uma foto ou vídeo.')
    .max(10),
});

export const UpdateProductSchema = z.object({
  produtoId: z.string().min(1),
  categoria: z.enum(['Vestidos', 'Conjuntos', 'Calçados', 'Bolsas & Acessórios', 'Masculino']).optional(),
  titulo: z.string().trim().min(3).max(120).optional(),
  descricao: z.string().trim().min(5).max(600).optional(),
  precoCentavos: z.number().int().min(500).max(10_000_000).optional(),
  ativo: z.boolean().optional(),
});

export const AddProductVariantSchema = z.object({
  produtoId: z.string().min(1),
  tamanhoOuNumeracao: z.string().trim().min(1).max(20),
  cor: z.string().trim().min(1).max(40),
  estampa: z.string().trim().max(40).optional(),
  estoqueDisponivel: z.number().int().min(0).max(500),
});

export const StoreApplicationSchema = z.object({
  nomeResponsavel: z.string().trim().min(2).max(80),
  nomeFantasia: z.string().trim().min(2).max(100),
  razaoSocial: z.string().trim().min(3, 'Informe a Razão Social ou nome empresarial.').max(140),
  cnpjOuCpf: z.string().trim().min(11, 'Informe o CNPJ ou CPF/MEI válido.').max(20),
  categoriaPrincipal: z.string().trim().min(2).max(60),
  endereco: z.string().trim().min(5).max(160),
  bairro: z.string().trim().min(2).max(80),
  referenciaViaduto: z.enum(['LADO_CENTRO', 'ALEM_VIADUTO']),
  whatsappComercial: z.string().trim().min(10).max(20),
  referenciasComerciais: z.string().trim().max(300).default(''),
  planoId: z.string().min(1),
  aceiteTermos: z.literal(true, {
    error: 'É necessário aceitar os Termos de Uso e Política de Privacidade.',
  }),
});

export const MototaxiApplicationSchema = z.object({
  nomeExibicao: z.string().trim().min(2).max(80),
  telefoneWhatsapp: z.string().trim().min(10).max(20),
  veiculoModelo: z.string().trim().min(3).max(80),
  placaOuIdentificacao: z.string().trim().min(4).max(20),
  cnhNumero: z.string().trim().min(5, 'Informe o número da CNH categoria A.').max(30),
  crlvIdentificacao: z.string().trim().min(4, 'Informe o CRLV / Renavam do veículo.').max(30),
  meiCnpj: z.string().trim().max(24).optional(),
  chavePix: z.string().trim().min(5).max(120),
  declaracaoAutonomia: z.literal(true, {
    error: 'Confirme a declaração de atuação autônoma independente e termos LGPD.',
  }),
});

export const CurateProductMediaSchema = z.object({
  produtoId: z.string().min(1),
  nextStatus: z.enum([
    'EM_FILA_REVISAO',
    'PREVIA_LOJISTA',
    'EM_PRODUCAO_EAREC',
    'CURADORIA_EAREC',
    'REJEITADA_AJUSTE',
  ]),
  observacaoCuradoria: z.string().trim().max(300).optional(),
  novaMidiaUrl: SafeMediaUrlSchema.optional(),
  novaMidiaTipo: z.enum(['FOTO', 'VIDEO']).optional(),
});

export const UpdatePlatformConfigSchema = z.object({
  freteDentroCentavos: z.number().int().min(0).max(50000),
  freteViadutoCentavos: z.number().int().min(0).max(50000),
  reservaTtlMinutos: z.number().int().min(5).max(1440),
  permitirPublicacaoPreviaImediata: z.boolean(),
});

export const UpsertCommercialPlanSchema = z.object({
  id: z.string().optional(),
  nome: z.string().trim().min(2).max(60),
  descricao: z.string().trim().min(3).max(200),
  mensalidadeCentavos: z.number().int().min(0).max(1_000_000),
  taxaAdesaoCentavos: z.number().int().min(0).max(1_000_000),
  cotaProducoesEarecMes: z.number().int().min(0).max(500),
  destaqueVitrine: z.boolean(),
  ativo: z.boolean(),
});

export const AddStoreSellerSchema = z.object({
  lojaId: z.string().min(1),
  nome: z.string().trim().min(2).max(80),
  telefoneWhatsapp: z.string().trim().min(10).max(20),
});
