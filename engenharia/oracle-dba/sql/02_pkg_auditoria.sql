-- Auditoria em transação autônoma: o registro fica gravado mesmo quando a operação
-- de negócio que o chamou sofre ROLLBACK (ex.: tentativa de saque sem saldo).
CREATE OR REPLACE PACKAGE pkg_auditoria AS
  PROCEDURE registrar(p_evento IN VARCHAR2, p_conta_id IN NUMBER, p_detalhe IN VARCHAR2);
END pkg_auditoria;
/
CREATE OR REPLACE PACKAGE BODY pkg_auditoria AS
  PROCEDURE registrar(p_evento IN VARCHAR2, p_conta_id IN NUMBER, p_detalhe IN VARCHAR2) IS
    PRAGMA AUTONOMOUS_TRANSACTION;
  BEGIN
    INSERT INTO auditoria (evento, conta_id, detalhe)
    VALUES (p_evento, p_conta_id, substr(p_detalhe, 1, 400));
    COMMIT;
  END registrar;
END pkg_auditoria;
/
-- Mudanças de status e de limite são sempre auditadas, venham de onde vierem
CREATE OR REPLACE TRIGGER trg_contas_auditoria
  AFTER UPDATE OF status, limite ON contas
  FOR EACH ROW
BEGIN
  IF :old.status <> :new.status THEN
    pkg_auditoria.registrar('STATUS', :new.id, :old.status || ' -> ' || :new.status);
  END IF;
  IF :old.limite <> :new.limite THEN
    pkg_auditoria.registrar('LIMITE', :new.id, :old.limite || ' -> ' || :new.limite);
  END IF;
END;
/
