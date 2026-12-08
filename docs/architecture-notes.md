# Notas de Arquitetura & Reconciliação do SRS — EAMODA

## 1. Decisões Arquiteturais (Clean / Hexagonal Architecture)

- **Separação estrita de camadas:**
  - `src/domain/`: entidades puras, value objects (`Money` em centavos, `WhatsApp`), 4 máquinas de estado explícitas e políticas (`freightPolicy`, `rbacPolicy`, `catalogRankingPolicy`). Zero imports de React, Next.js ou armazenamento.
  - `src/application/`: portas (`EamodaRepositoryPort`, `ClockPort`, `IdGeneratorPort`), validação de borda com Zod e casos de uso transacionais (`EamodaApplication`).
  - `src/infrastructure/`: adaptador transacional local (`LocalEamodaRepository`) com controle de concorrência otimista (`version`), persistência em `localStorage`, sincronização entre abas via evento `storage` e seed realista de Goianinha/RN.
  - `src/app/` e `src/components/`: UI mobile-first desacoplada da lógica de negócio.

## 2. Lacunas e Ambiguidades do SRS Resolvidas

1. **Sacola vs. `Pedidos.loja_id` único (RF-01/RF-04 vs. Seção 6):**
   - O SRS exige exploração multi-loja na vitrine, mas a tabela `Pedidos` possui um único `loja_id` e frete único do viaduto.
   - **Resolução:** A sacola opera por loja (**1 pedido = 1 loja**), evitando cálculo ambíguo de múltiplos viadutos e garantindo link direto ao WhatsApp da loja responsável e 1 coleta de mototáxi. Ao adicionar peça de outra loja, o usuário confirma a troca da sacola.

2. **Vínculo de Vendedores de Balcão (Seção 2 vs. Seção 6):**
   - A tabela `Lojas` no SRS contempla apenas `usuario_id`.
   - **Resolução:** Introduzida a tabela `membros_loja` (`GESTOR | VENDEDOR`) permitindo múltiplos operadores na mesma loja com RBAC estrito na camada de aplicação (Vendedor bloqueado de plano, financeiro, dados cadastrais e equipe).

3. **Reservas Temporárias Auditáveis (RN-04, RF-08):**
   - `variacoes_produto.estoque_reservado` isolado não registra expiração (`expira_em`) nem origem.
   - **Resolução:** Criadas `reservas_estoque` e `movimentacoes_estoque` + função idempotente `sweepExpiredReservations()` executada antes de leituras e mutações críticas (lazy sweep), devolvendo automaticamente itens expirados ao `estoque_disponivel`.

4. **Concorrência de Corridas de Mototáxi (RF-13, RNF-03):**
   - `Pedidos.mototaxi_id` direto dificultava histórico de tentativas e aceite atômico.
   - **Resolução:** Entidade dedicada `corridas_entrega` com `version` (Compare-And-Swap). Dois mototáxis disputando a mesma corrida resultam em sucesso para o primeiro e `DomainError('RACE_CONFLICT')` para o segundo.

5. **Checkout WhatsApp e Integridade de Estoque (RN-07, RNF-03):**
   - Ao finalizar pelo WhatsApp, o pagamento ainda será confirmado pela loja.
   - **Resolução:** Checkout `WHATSAPP` cria o pedido em `CRIADO_AGUARDANDO_LOJA` e gera automaticamente `reservas_estoque` vinculadas com TTL configurável. Se o cliente não concluir no prazo, as peças retornam automaticamente ao estoque.

## 3. Caminho de Migração para Produção (Supabase / Neon)

1. Aplicar `docs/schema.sql` no PostgreSQL (Supabase ou Neon).
2. Implementar `PostgresEamodaRepository` seguindo `EamodaRepositoryPort`, trocando `transact()` por `BEGIN ... COMMIT` com:
   - `UPDATE variacoes_produto SET estoque_disponivel = estoque_disponivel + $1, version = version + 1 WHERE id = $2 AND version = $3 AND estoque_disponivel + $1 >= 0`
   - `UPDATE corridas_entrega SET mototaxi_id = $1, status_corrida = 'ACEITA', version = version + 1 WHERE id = $2 AND status_corrida = 'SOLICITADA' AND mototaxi_id IS NULL AND version = $3`
3. Substituir o `DemoAuthSwitcher` por Supabase Auth / sessão HttpOnly mantendo as mesmas verificações `rbacPolicy`.
4. Configurar Storage (Supabase Storage / S3 / Mux) para fotos e vídeos curtos otimizados.
