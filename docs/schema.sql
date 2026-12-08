-- ============================================================================
-- EAMODA — Schema Canônico PostgreSQL / Supabase (Goianinha/RN)
-- Alinhado ao SRS EAMODA + extensões transacionais (concorrência & auditoria)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. USUÁRIOS & RBAC
CREATE TABLE usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_uid UUID UNIQUE,
  nome TEXT NOT NULL,
  telefone_whatsapp TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN (
    'CLIENTE',
    'LOJISTA_GESTOR',
    'VENDEDOR_BALCAO',
    'MOTOTAXI_PARCEIRO',
    'ADMIN_EAREC'
  )),
  status_conta TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status_conta IN ('ATIVO', 'PENDENTE', 'SUSPENSO')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. PLANOS COMERCIAIS & CONFIGURAÇÃO GLOBAL (RN-03, RN-06, RF-17)
CREATE TABLE planos_comerciais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  mensalidade_centavos INTEGER NOT NULL CHECK (mensalidade_centavos >= 0),
  taxa_adesao_centavos INTEGER NOT NULL CHECK (taxa_adesao_centavos >= 0),
  cota_producoes_earec_mes INTEGER NOT NULL DEFAULT 0 CHECK (cota_producoes_earec_mes >= 0),
  destaque_vitrine BOOLEAN NOT NULL DEFAULT false,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE configuracoes_plataforma (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  frete_dentro_centavos INTEGER NOT NULL DEFAULT 700 CHECK (frete_dentro_centavos >= 0),
  frete_viaduto_centavos INTEGER NOT NULL DEFAULT 1400 CHECK (frete_viaduto_centavos >= 0),
  reserva_ttl_minutos INTEGER NOT NULL DEFAULT 30 CHECK (reserva_ttl_minutos BETWEEN 5 AND 1440),
  permitir_publicacao_previa_imediata BOOLEAN NOT NULL DEFAULT true,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. LOJAS PARCEIRAS & EQUIPE
CREATE TABLE lojas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_gestor_id UUID NOT NULL REFERENCES usuarios(id),
  slug TEXT NOT NULL UNIQUE,
  nome_fantasia TEXT NOT NULL,
  categoria_principal TEXT NOT NULL,
  endereco TEXT NOT NULL,
  bairro TEXT NOT NULL,
  referencia_viaduto TEXT NOT NULL CHECK (referencia_viaduto IN ('LADO_CENTRO', 'ALEM_VIADUTO')),
  whatsapp_comercial TEXT NOT NULL,
  referencias_comerciais TEXT NOT NULL DEFAULT '',
  status_aprovacao TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status_aprovacao IN (
    'PENDENTE', 'APROVADO', 'AJUSTE_SOLICITADO', 'RECUSADO', 'SUSPENSO'
  )),
  motivo_revisao TEXT,
  plano_id UUID REFERENCES planos_comerciais(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_lojas_status ON lojas (status_aprovacao);

CREATE TABLE membros_loja (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES lojas(id) ON DELETE CASCADE,
  usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  papel TEXT NOT NULL CHECK (papel IN ('GESTOR', 'VENDEDOR')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (loja_id, usuario_id)
);

CREATE TABLE assinaturas_loja (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL UNIQUE REFERENCES lojas(id) ON DELETE CASCADE,
  plano_id UUID NOT NULL REFERENCES planos_comerciais(id),
  status TEXT NOT NULL CHECK (status IN ('ATIVA', 'PENDENTE_PAGAMENTO', 'SUSPENSA')),
  taxa_adesao_paga BOOLEAN NOT NULL DEFAULT false,
  proximo_vencimento TIMESTAMPTZ NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. CATÁLOGO MULTIMARCAS, GRADE E CURADORIA DE MÍDIA (RN-02, RN-05)
CREATE TABLE produtos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES lojas(id) ON DELETE CASCADE,
  categoria TEXT NOT NULL,
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  preco_centavos INTEGER NOT NULL CHECK (preco_centavos > 0),
  status_midia TEXT NOT NULL DEFAULT 'PREVIA_LOJISTA' CHECK (status_midia IN (
    'EM_FILA_REVISAO', 'PREVIA_LOJISTA', 'EM_PRODUCAO_EAREC', 'CURADORIA_EAREC', 'REJEITADA_AJUSTE'
  )),
  observacao_curadoria TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_produtos_loja_status ON produtos (loja_id, status_midia, ativo);

CREATE TABLE variacoes_produto (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  tamanho_ou_numeracao TEXT NOT NULL,
  cor TEXT NOT NULL,
  estampa TEXT,
  estoque_disponivel INTEGER NOT NULL DEFAULT 0 CHECK (estoque_disponivel >= 0),
  estoque_reservado INTEGER NOT NULL DEFAULT 0 CHECK (estoque_reservado >= 0),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1)
);

CREATE INDEX idx_variacoes_produto_id ON variacoes_produto (produto_id);

CREATE TABLE midias_produto (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id UUID NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('FOTO', 'VIDEO')),
  url TEXT NOT NULL,
  poster_url TEXT,
  origem_curadoria TEXT NOT NULL CHECK (origem_curadoria IN ('EAREC', 'LOJISTA')),
  ordem INTEGER NOT NULL DEFAULT 1
);

-- 5. RESERVAS TEMPORÁRIAS & LEDGER DE ESTOQUE (RN-04, RNF-03)
CREATE TABLE pedidos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT NOT NULL UNIQUE,
  loja_id UUID NOT NULL REFERENCES lojas(id),
  cliente_nome TEXT NOT NULL,
  cliente_whatsapp TEXT NOT NULL,
  endereco_entrega TEXT,
  bairro_entrega TEXT,
  canal_checkout TEXT NOT NULL CHECK (canal_checkout IN ('WHATSAPP', 'ONLINE')),
  pagamento_status TEXT NOT NULL CHECK (pagamento_status IN ('PENDENTE', 'APROVADO', 'ESTORNADO')),
  tipo_entrega TEXT NOT NULL CHECK (tipo_entrega IN ('RETIRADA', 'ENTREGA')),
  zona_viaduto TEXT NOT NULL CHECK (zona_viaduto IN ('NENHUMA', 'DENTRO_7', 'VIADUTO_14')),
  valor_subtotal_centavos INTEGER NOT NULL CHECK (valor_subtotal_centavos >= 0),
  valor_frete_centavos INTEGER NOT NULL CHECK (valor_frete_centavos >= 0),
  valor_total_centavos INTEGER NOT NULL CHECK (valor_total_centavos >= 0),
  status_pedido TEXT NOT NULL CHECK (status_pedido IN (
    'CRIADO_AGUARDANDO_LOJA',
    'RESERVADO',
    'PAGO_EM_PREPARO',
    'PRONTO_RETIRADA',
    'AGUARDANDO_MOTOTAXI',
    'EM_ROTA',
    'CONCLUIDO',
    'EXPIRADO',
    'CANCELADO'
  )),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_pedidos_loja_status ON pedidos (loja_id, status_pedido, criado_em DESC);

CREATE TABLE itens_pedido (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  produto_id UUID NOT NULL REFERENCES produtos(id),
  variacao_id UUID NOT NULL REFERENCES variacoes_produto(id),
  titulo_snapshot TEXT NOT NULL,
  variacao_snapshot TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  preco_unitario_centavos INTEGER NOT NULL CHECK (preco_unitario_centavos > 0)
);

CREATE TABLE reservas_estoque (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loja_id UUID NOT NULL REFERENCES lojas(id),
  variacao_id UUID NOT NULL REFERENCES variacoes_produto(id),
  pedido_id UUID REFERENCES pedidos(id) ON DELETE SET NULL,
  criado_por_usuario_id UUID NOT NULL REFERENCES usuarios(id),
  cliente_referencia TEXT NOT NULL,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  status TEXT NOT NULL DEFAULT 'ATIVA' CHECK (status IN ('ATIVA', 'CONVERTIDA', 'LIBERADA', 'EXPIRADA')),
  expira_em TIMESTAMPTZ NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reservas_ativas_expira ON reservas_estoque (status, expira_em) WHERE status = 'ATIVA';

CREATE TABLE movimentacoes_estoque (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variacao_id UUID NOT NULL REFERENCES variacoes_produto(id),
  delta_disponivel INTEGER NOT NULL,
  delta_reservado INTEGER NOT NULL,
  motivo TEXT NOT NULL,
  ator_usuario_id UUID NOT NULL REFERENCES usuarios(id),
  referencia_id TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. MOTOTÁXIS & CORRIDAS ATÔMICAS (RF-11..14, RNF-03)
CREATE TABLE mototaxis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID NOT NULL UNIQUE REFERENCES usuarios(id),
  nome_exibicao TEXT NOT NULL,
  telefone_whatsapp TEXT NOT NULL,
  veiculo_modelo TEXT NOT NULL,
  placa_ou_identificacao TEXT NOT NULL,
  chave_pix TEXT NOT NULL,
  status_aprovacao TEXT NOT NULL DEFAULT 'PENDENTE' CHECK (status_aprovacao IN (
    'PENDENTE', 'APROVADO', 'AJUSTE_SOLICITADO', 'RECUSADO', 'SUSPENSO'
  )),
  motivo_revisao TEXT,
  disponivel_online BOOLEAN NOT NULL DEFAULT false,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE corridas_entrega (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id UUID NOT NULL UNIQUE REFERENCES pedidos(id),
  loja_id UUID NOT NULL REFERENCES lojas(id),
  mototaxi_id UUID REFERENCES mototaxis(id),
  origem_endereco TEXT NOT NULL,
  destino_endereco TEXT NOT NULL,
  zona_viaduto TEXT NOT NULL CHECK (zona_viaduto IN ('DENTRO_7', 'VIADUTO_14')),
  valor_corrida_centavos INTEGER NOT NULL CHECK (valor_corrida_centavos >= 0),
  status_corrida TEXT NOT NULL DEFAULT 'SOLICITADA' CHECK (status_corrida IN (
    'SOLICITADA', 'ACEITA', 'RETIRADA_NA_LOJA', 'EM_DESLOCAMENTO', 'ENTREGUE', 'CANCELADA'
  )),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  solicitada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  aceita_em TIMESTAMPTZ,
  coletada_em TIMESTAMPTZ,
  entregue_em TIMESTAMPTZ
);

CREATE INDEX idx_corridas_disponiveis ON corridas_entrega (status_corrida, solicitada_em) WHERE status_corrida = 'SOLICITADA';

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) BASELINE PARA SUPABASE
-- ============================================================================
ALTER TABLE lojas ENABLE ROW LEVEL SECURITY;
ALTER TABLE produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE variacoes_produto ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE corridas_entrega ENABLE ROW LEVEL SECURITY;

-- Exemplo de política otimizada para vitrine pública
CREATE POLICY "vitrine_publica_lojas" ON lojas
  FOR SELECT USING (status_aprovacao = 'APROVADO');

CREATE POLICY "vitrine_publica_produtos" ON produtos
  FOR SELECT USING (
    ativo = true
    AND status_midia IN ('CURADORIA_EAREC', 'PREVIA_LOJISTA', 'EM_PRODUCAO_EAREC')
  );

-- Exemplo de política de isolamento multi-tenant para pedidos da loja
CREATE POLICY "loja_le_proprios_pedidos" ON pedidos
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM membros_loja m
      JOIN usuarios u ON u.id = m.usuario_id
      WHERE m.loja_id = pedidos.loja_id
        AND m.ativo = true
        AND u.auth_uid = (SELECT auth.uid())
    )
  );
