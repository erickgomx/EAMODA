export type UserRole =
  | 'CLIENTE'
  | 'LOJISTA_GESTOR'
  | 'VENDEDOR_BALCAO'
  | 'MOTOTAXI_PARCEIRO'
  | 'ADMIN_EAREC';

export type AccountStatus = 'ATIVO' | 'PENDENTE' | 'SUSPENSO';

export type ApprovalStatus =
  | 'PENDENTE'
  | 'APROVADO'
  | 'AJUSTE_SOLICITADO'
  | 'RECUSADO'
  | 'SUSPENSO';

export type ViaductSide = 'LADO_CENTRO' | 'ALEM_VIADUTO';

export type ViaductZone = 'NENHUMA' | 'DENTRO_7' | 'VIADUTO_14';

export type DeliveryType = 'RETIRADA' | 'ENTREGA';

export type CheckoutChannel = 'WHATSAPP' | 'ONLINE';

export type PaymentStatus = 'PENDENTE' | 'APROVADO' | 'ESTORNADO';

export type MediaCurationStatus =
  | 'EM_FILA_REVISAO'
  | 'PREVIA_LOJISTA'
  | 'EM_PRODUCAO_EAREC'
  | 'CURADORIA_EAREC'
  | 'REJEITADA_AJUSTE';

export type MediaType = 'FOTO' | 'VIDEO';
export type MediaOrigin = 'EAREC' | 'LOJISTA';

export type OrderStatus =
  | 'CRIADO_AGUARDANDO_LOJA'
  | 'RESERVADO'
  | 'PAGO_EM_PREPARO'
  | 'PRONTO_RETIRADA'
  | 'AGUARDANDO_MOTOTAXI'
  | 'EM_ROTA'
  | 'CONCLUIDO'
  | 'EXPIRADO'
  | 'CANCELADO';

export type DeliveryRideStatus =
  | 'SOLICITADA'
  | 'ACEITA'
  | 'RETIRADA_NA_LOJA'
  | 'EM_DESLOCAMENTO'
  | 'ENTREGUE'
  | 'CANCELADA';

export type ReservationStatus = 'ATIVA' | 'CONVERTIDA' | 'LIBERADA' | 'EXPIRADA';

export type ProductCategory =
  | 'Vestidos'
  | 'Conjuntos'
  | 'Calçados'
  | 'Bolsas & Acessórios'
  | 'Masculino';

export interface User {
  id: string;
  nome: string;
  telefoneWhatsapp: string;
  email?: string;
  passwordHash?: string;
  perfil: UserRole;
  statusConta: AccountStatus;
  criadoEm: string;
}

export interface CommercialPlan {
  id: string;
  nome: string;
  descricao: string;
  mensalidadeCentavos: number;
  taxaAdesaoCentavos: number;
  cotaProducoesEarecMes: number;
  destaqueVitrine: boolean;
  ativo: boolean;
}

export interface Store {
  id: string;
  usuarioGestorId: string;
  slug: string;
  nomeFantasia: string;
  razaoSocial: string;
  cnpjOuCpf: string;
  categoriaPrincipal: string;
  endereco: string;
  bairro: string;
  referenciaViaduto: ViaductSide;
  whatsappComercial: string;
  referenciasComerciais: string;
  statusAprovacao: ApprovalStatus;
  motivoRevisao?: string;
  planoId: string;
  criadoEm: string;
}

export interface StoreMember {
  id: string;
  lojaId: string;
  usuarioId: string;
  papel: 'GESTOR' | 'VENDEDOR';
  ativo: boolean;
}

export interface StoreSubscription {
  id: string;
  lojaId: string;
  planoId: string;
  status: 'ATIVA' | 'PENDENTE_PAGAMENTO' | 'SUSPENSA';
  taxaAdesaoPaga: boolean;
  proximoVencimento: string;
}

export interface Product {
  id: string;
  lojaId: string;
  categoria: ProductCategory;
  titulo: string;
  descricao: string;
  precoCentavos: number;
  statusMidia: MediaCurationStatus;
  observacaoCuradoria?: string;
  ativo: boolean;
  criadoEm: string;
}

export interface ProductVariant {
  id: string;
  produtoId: string;
  sku: string;
  tamanhoOuNumeracao: string;
  cor: string;
  estampa?: string;
  estoqueDisponivel: number;
  estoqueReservado: number;
  version: number;
}

export interface ProductMedia {
  id: string;
  produtoId: string;
  tipo: MediaType;
  url: string;
  posterUrl?: string;
  origemCuradoria: MediaOrigin;
  ordem: number;
}

export interface StockReservation {
  id: string;
  lojaId: string;
  variacaoId: string;
  pedidoId?: string;
  criadoPorUsuarioId: string;
  clienteReferencia: string;
  quantidade: number;
  status: ReservationStatus;
  expiraEm: string;
  criadoEm: string;
}

export type StockMovementReason =
  | 'AJUSTE_BALCAO'
  | 'RESERVA_CRIADA'
  | 'RESERVA_CONVERTIDA'
  | 'RESERVA_LIBERADA'
  | 'EXPIRACAO_RESERVA'
  | 'VENDA_ONLINE'
  | 'CANCELAMENTO_PEDIDO'
  | 'CADASTRO_INICIAL'
  | 'TROCA_TAMANHO';

export interface StockMovement {
  id: string;
  variacaoId: string;
  deltaDisponivel: number;
  deltaReservado: number;
  motivo: StockMovementReason;
  atorUsuarioId: string;
  referenciaId?: string;
  criadoEm: string;
}

export interface Mototaxi {
  id: string;
  usuarioId: string;
  nomeExibicao: string;
  telefoneWhatsapp: string;
  veiculoModelo: string;
  placaOuIdentificacao: string;
  cnhNumero: string;
  crlvIdentificacao: string;
  meiCnpj?: string;
  chavePix: string;
  statusAprovacao: ApprovalStatus;
  motivoRevisao?: string;
  disponivelOnline: boolean;
  criadoEm: string;
}

export interface Order {
  id: string;
  codigo: string;
  trackingToken: string;
  deliveryPin?: string;
  lojaId: string;
  clienteNome: string;
  clienteWhatsapp: string;
  enderecoEntrega?: string;
  bairroEntrega?: string;
  canalCheckout: CheckoutChannel;
  pagamentoStatus: PaymentStatus;
  tipoEntrega: DeliveryType;
  zonaViaduto: ViaductZone;
  valorSubtotalCentavos: number;
  valorFreteCentavos: number;
  valorTotalCentavos: number;
  statusPedido: OrderStatus;
  aceiteTermosEm?: string;
  idempotencyKey?: string;
  version: number;
  criadoEm: string;
}

export interface OrderItem {
  id: string;
  pedidoId: string;
  produtoId: string;
  variacaoId: string;
  tituloSnapshot: string;
  variacaoSnapshot: string;
  quantidade: number;
  precoUnitarioCentavos: number;
}

export interface DeliveryRide {
  id: string;
  pedidoId: string;
  lojaId: string;
  mototaxiId: string | null;
  origemEndereco: string;
  destinoEndereco: string;
  zonaViaduto: Exclude<ViaductZone, 'NENHUMA'>;
  valorCorridaCentavos: number;
  statusCorrida: DeliveryRideStatus;
  version: number;
  solicitadaEm: string;
  aceitaEm?: string;
  coletadaEm?: string;
  entregueEm?: string;
}

export interface PaymentTransaction {
  id: string;
  pedidoId: string;
  lojaId: string;
  gateway: 'SANDBOX' | 'ASAAS';
  externalId: string;
  status: 'PENDENTE' | 'PAGO' | 'ESTORNADO' | 'FALHOU';
  valorTotalCentavos: number;
  splitLojaCentavos: number;
  splitFreteCentavos: number;
  idempotencyKey: string;
  criadoEm: string;
  pagoEm?: string;
}

export interface CourierPayout {
  id: string;
  corridaId: string;
  pedidoId: string;
  mototaxiId: string;
  valorCentavos: number;
  chavePixSnapshot: string;
  status: 'PENDENTE' | 'PAGO';
  comprovanteRef?: string;
  criadoEm: string;
  pagoEm?: string;
}

export interface LgpdConsent {
  id: string;
  usuarioId?: string;
  identificador: string;
  tipo: 'CHECKOUT' | 'LOJA' | 'MOTOTAXI';
  versaoTermos: string;
  aceitoEm: string;
}

export interface AuditLog {
  id: string;
  atorUsuarioId: string;
  acao: string;
  alvoId?: string;
  detalhes?: string;
  criadoEm: string;
}

export interface PlatformConfig {
  id: 1;
  freteDentroCentavos: number;
  freteViadutoCentavos: number;
  reservaTtlMinutos: number;
  permitirPublicacaoPreviaImediata: boolean;
  atualizadoEm: string;
}

export interface CartItem {
  lojaId: string;
  produtoId: string;
  variacaoId: string;
  quantidade: number;
}

export interface EamodaDatabase {
  users: User[];
  plans: CommercialPlan[];
  stores: Store[];
  storeMembers: StoreMember[];
  subscriptions: StoreSubscription[];
  products: Product[];
  variants: ProductVariant[];
  media: ProductMedia[];
  reservations: StockReservation[];
  stockMovements: StockMovement[];
  mototaxis: Mototaxi[];
  orders: Order[];
  orderItems: OrderItem[];
  deliveryRides: DeliveryRide[];
  paymentTransactions: PaymentTransaction[];
  courierPayouts: CourierPayout[];
  lgpdConsents: LgpdConsent[];
  auditLogs: AuditLog[];
  config: PlatformConfig;
}
