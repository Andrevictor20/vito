-- 019_vito2_senso_v5_normalize.sql
-- Normalização aditiva e idempotente dos identificadores legados de embeddings e turnos
-- após a unificação no motor único Vito Senso v5 (ZERO DROP, ZERO DELETE).
-- Nota: a tabela memory_embeddings usa a coluna `model_name` (não `model_id`).

UPDATE memory_embeddings
SET model_name = 'senso-256d-v5'
WHERE model_name = 'minilaya-256d-v1';

UPDATE conversation_turns
SET model_used = REPLACE(model_used, 'minilaya', 'senso-v5')
WHERE model_used LIKE '%minilaya%';
