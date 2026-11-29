-- Incidente de 28/11: proteções para que nenhum caminho apague histórico financeiro/auditoria.
-- 1) llm_calls: nunca DELETE/TRUNCATE; UPDATE só dos vínculos (message_id, conversation_id).
CREATE OR REPLACE FUNCTION tinygpt_llm_calls_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'llm_calls é histórico de custo: DELETE não é permitido';
  END IF;
  IF (to_jsonb(NEW) - 'message_id' - 'conversation_id') <> (to_jsonb(OLD) - 'message_id' - 'conversation_id') THEN
    RAISE EXCEPTION 'llm_calls: só os vínculos (message_id, conversation_id) podem ser atualizados';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER llm_calls_guard BEFORE UPDATE OR DELETE ON "llm_calls"
  FOR EACH ROW EXECUTE FUNCTION tinygpt_llm_calls_guard();
--> statement-breakpoint
CREATE TRIGGER llm_calls_no_truncate BEFORE TRUNCATE ON "llm_calls"
  FOR EACH STATEMENT EXECUTE FUNCTION tinygpt_forbid_mutation();
--> statement-breakpoint
-- 2) Bloqueia desligar/apagar os triggers de proteção e apagar as tabelas protegidas (event triggers).
--    Exige superusuário para criar; sem ele, só registra um aviso.
CREATE OR REPLACE FUNCTION tinygpt_protect_append_only_ddl() RETURNS event_trigger AS $$
DECLARE obj record;
BEGIN
  FOR obj IN SELECT * FROM pg_event_trigger_ddl_commands() LOOP
    IF obj.object_identity ~ '(audit_events|credit_ledger|llm_calls)'
       AND current_query() ~* '(disable\s+trigger|drop\s+trigger|disable\s+rule)' THEN
      RAISE EXCEPTION 'Proteção append-only: "%" em % não é permitido', obj.command_tag, obj.object_identity;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION tinygpt_protect_append_only_drop() RETURNS event_trigger AS $$
DECLARE obj record;
BEGIN
  FOR obj IN SELECT * FROM pg_event_trigger_dropped_objects() LOOP
    IF obj.object_identity ~ '(audit_events|credit_ledger|llm_calls)'
       AND obj.object_type IN ('table', 'trigger') THEN
      RAISE EXCEPTION 'Proteção append-only: não é permitido apagar %', obj.object_identity;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DO $$
BEGIN
  IF (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    EXECUTE 'CREATE EVENT TRIGGER tinygpt_guard_ddl ON ddl_command_end EXECUTE FUNCTION tinygpt_protect_append_only_ddl()';
    EXECUTE 'CREATE EVENT TRIGGER tinygpt_guard_drop ON sql_drop EXECUTE FUNCTION tinygpt_protect_append_only_drop()';
  ELSE
    RAISE NOTICE 'Sem superusuário: event triggers de proteção não criados';
  END IF;
END $$;
