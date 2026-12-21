-- 009_whatsapp_trigger_alias_and_mascot_skin.sql
-- Permite configurar o @alias de chamamento do Vito no WhatsApp (com @vito como fallback)
-- e sincronizar a aparência/skin do mascote entre mobile e desktop via user_ai_settings.

ALTER TABLE whatsapp_integrations ADD COLUMN trigger_alias TEXT NOT NULL DEFAULT 'vito';
ALTER TABLE user_ai_settings ADD COLUMN mascot_skin_json TEXT NOT NULL DEFAULT '';
