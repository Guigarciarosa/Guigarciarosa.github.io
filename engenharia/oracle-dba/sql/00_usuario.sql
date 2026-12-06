-- Executado como SYS no PDB FREEPDB1: (re)cria o dono do schema da aplicação com o mínimo de privilégios.
-- Script idempotente: derruba o usuário se já existir.
DECLARE
  n NUMBER;
BEGIN
  SELECT count(*) INTO n FROM dba_users WHERE username = 'BANCO';
  IF n > 0 THEN
    EXECUTE IMMEDIATE 'DROP USER banco CASCADE';
  END IF;
END;
/
CREATE USER banco IDENTIFIED BY "&senha_app"
  DEFAULT TABLESPACE users
  QUOTA UNLIMITED ON users
/
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE PROCEDURE,
      CREATE TRIGGER, CREATE TYPE, CREATE VIEW TO banco
/
-- leitura das views dinâmicas para o DBMS_XPLAN.DISPLAY_CURSOR (planos reais, com estatísticas de execução)
GRANT SELECT ON v_$session TO banco
/
GRANT SELECT ON v_$sql TO banco
/
GRANT SELECT ON v_$sql_plan TO banco
/
GRANT SELECT ON v_$sql_plan_statistics_all TO banco
/
GRANT SELECT ON v_$mystat TO banco
/
GRANT SELECT ON v_$statname TO banco
/
