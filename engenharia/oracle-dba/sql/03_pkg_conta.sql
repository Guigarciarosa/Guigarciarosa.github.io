-- Regras da conta corrente em PL/SQL: depósito, saque, transferência, extrato e conciliação.
CREATE OR REPLACE PACKAGE pkg_conta AS
  e_saldo_insuficiente EXCEPTION;  PRAGMA EXCEPTION_INIT(e_saldo_insuficiente, -20001);
  e_conta_inativa      EXCEPTION;  PRAGMA EXCEPTION_INIT(e_conta_inativa,      -20002);
  e_valor_invalido     EXCEPTION;  PRAGMA EXCEPTION_INIT(e_valor_invalido,     -20003);
  e_mesma_conta        EXCEPTION;  PRAGMA EXCEPTION_INIT(e_mesma_conta,        -20004);

  FUNCTION  depositar (p_conta IN NUMBER, p_valor IN NUMBER, p_historico IN VARCHAR2 DEFAULT 'DEPOSITO') RETURN NUMBER;
  FUNCTION  sacar     (p_conta IN NUMBER, p_valor IN NUMBER, p_historico IN VARCHAR2 DEFAULT 'SAQUE') RETURN NUMBER;
  FUNCTION  transferir(p_origem IN NUMBER, p_destino IN NUMBER, p_valor IN NUMBER) RETURN NUMBER;
  FUNCTION  saldo     (p_conta IN NUMBER) RETURN NUMBER;
  FUNCTION  extrato   (p_conta IN NUMBER, p_de IN DATE, p_ate IN DATE) RETURN t_extrato PIPELINED;
  -- quantas contas têm saldo diferente da soma dos lançamentos (o esperado é zero)
  FUNCTION  divergencias RETURN NUMBER;
END pkg_conta;
/
CREATE OR REPLACE PACKAGE BODY pkg_conta AS

  -- Trava a conta (SELECT ... FOR UPDATE com espera limitada) e valida o status.
  PROCEDURE travar(p_conta IN NUMBER, p_saldo OUT NUMBER, p_limite OUT NUMBER) IS
    v_status contas.status%TYPE;
  BEGIN
    SELECT saldo, limite, status INTO p_saldo, p_limite, v_status
      FROM contas WHERE id = p_conta
       FOR UPDATE WAIT 5;
    IF v_status <> 'ATIVA' THEN
      RAISE_APPLICATION_ERROR(-20002, 'Conta ' || p_conta || ' está ' || v_status);
    END IF;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN
      RAISE_APPLICATION_ERROR(-20002, 'Conta ' || p_conta || ' não existe');
  END travar;

  PROCEDURE validar_valor(p_valor IN NUMBER) IS
  BEGIN
    IF p_valor IS NULL OR p_valor <= 0 OR p_valor <> round(p_valor, 2) THEN
      RAISE_APPLICATION_ERROR(-20003, 'Valor inválido: ' || p_valor);
    END IF;
  END validar_valor;

  PROCEDURE lancar(p_conta NUMBER, p_tipo CHAR, p_valor NUMBER, p_hist VARCHAR2, p_tx NUMBER) IS
  BEGIN
    INSERT INTO lancamentos (conta_id, data_hora, tipo, valor, historico, transacao_id)
    VALUES (p_conta, SYSTIMESTAMP, p_tipo, p_valor, p_hist, p_tx);
    UPDATE contas
       SET saldo = saldo + CASE p_tipo WHEN 'C' THEN p_valor ELSE -p_valor END
     WHERE id = p_conta;
  END lancar;

  FUNCTION depositar(p_conta IN NUMBER, p_valor IN NUMBER, p_historico IN VARCHAR2 DEFAULT 'DEPOSITO') RETURN NUMBER IS
    v_saldo NUMBER; v_limite NUMBER; v_tx NUMBER := seq_transacao.NEXTVAL;
  BEGIN
    validar_valor(p_valor);
    travar(p_conta, v_saldo, v_limite);
    lancar(p_conta, 'C', p_valor, p_historico, v_tx);
    RETURN v_tx;
  END depositar;

  FUNCTION sacar(p_conta IN NUMBER, p_valor IN NUMBER, p_historico IN VARCHAR2 DEFAULT 'SAQUE') RETURN NUMBER IS
    v_saldo NUMBER; v_limite NUMBER; v_tx NUMBER := seq_transacao.NEXTVAL;
  BEGIN
    validar_valor(p_valor);
    travar(p_conta, v_saldo, v_limite);
    IF v_saldo - p_valor < -v_limite THEN
      pkg_auditoria.registrar('SALDO_INSUFICIENTE', p_conta, 'saque de ' || p_valor || ' com saldo ' || v_saldo);
      RAISE_APPLICATION_ERROR(-20001, 'Saldo insuficiente na conta ' || p_conta);
    END IF;
    lancar(p_conta, 'D', p_valor, p_historico, v_tx);
    RETURN v_tx;
  END sacar;

  -- Transferência atômica. As duas contas são travadas sempre na mesma ordem (menor id primeiro):
  -- duas transferências cruzadas (A->B e B->A) ao mesmo tempo nunca entram em deadlock.
  FUNCTION transferir(p_origem IN NUMBER, p_destino IN NUMBER, p_valor IN NUMBER) RETURN NUMBER IS
    v_saldo NUMBER; v_limite NUMBER; s2 NUMBER; l2 NUMBER;
    v_tx NUMBER;
  BEGIN
    IF p_origem = p_destino THEN
      RAISE_APPLICATION_ERROR(-20004, 'Origem e destino são a mesma conta');
    END IF;
    validar_valor(p_valor);
    IF p_origem < p_destino THEN
      travar(p_origem, v_saldo, v_limite);
      travar(p_destino, s2, l2);
    ELSE
      travar(p_destino, s2, l2);
      travar(p_origem, v_saldo, v_limite);
    END IF;
    IF v_saldo - p_valor < -v_limite THEN
      pkg_auditoria.registrar('SALDO_INSUFICIENTE', p_origem, 'transferência de ' || p_valor || ' para ' || p_destino);
      RAISE_APPLICATION_ERROR(-20001, 'Saldo insuficiente na conta ' || p_origem);
    END IF;
    v_tx := seq_transacao.NEXTVAL;
    lancar(p_origem,  'D', p_valor, 'TRANSF PARA ' || p_destino, v_tx);
    lancar(p_destino, 'C', p_valor, 'TRANSF DE '   || p_origem,  v_tx);
    RETURN v_tx;
  END transferir;

  FUNCTION saldo(p_conta IN NUMBER) RETURN NUMBER IS
    v NUMBER;
  BEGIN
    SELECT saldo INTO v FROM contas WHERE id = p_conta;
    RETURN v;
  END saldo;

  -- Extrato com saldo após cada lançamento (função analítica) entregue linha a linha (PIPELINED).
  FUNCTION extrato(p_conta IN NUMBER, p_de IN DATE, p_ate IN DATE) RETURN t_extrato PIPELINED IS
    v_anterior NUMBER;
  BEGIN
    SELECT nvl(sum(CASE tipo WHEN 'C' THEN valor ELSE -valor END), 0) INTO v_anterior
      FROM lancamentos WHERE conta_id = p_conta AND data_hora < p_de;
    FOR r IN (
      SELECT data_hora, historico,
             CASE tipo WHEN 'C' THEN valor END AS credito,
             CASE tipo WHEN 'D' THEN valor END AS debito,
             v_anterior + sum(CASE tipo WHEN 'C' THEN valor ELSE -valor END)
               OVER (ORDER BY data_hora, id ROWS UNBOUNDED PRECEDING) AS saldo_apos
        FROM lancamentos
       WHERE conta_id = p_conta
         AND data_hora >= p_de AND data_hora < p_ate + 1
       ORDER BY data_hora, id
    ) LOOP
      PIPE ROW (t_linha_extrato(r.data_hora, r.historico, r.credito, r.debito, r.saldo_apos));
    END LOOP;
    RETURN;
  END extrato;

  FUNCTION divergencias RETURN NUMBER IS
    v NUMBER;
  BEGIN
    SELECT count(*) INTO v
      FROM contas c
      LEFT JOIN (SELECT conta_id, sum(CASE tipo WHEN 'C' THEN valor ELSE -valor END) AS soma
                   FROM lancamentos GROUP BY conta_id) l ON l.conta_id = c.id
     WHERE c.saldo <> nvl(l.soma, 0);
    RETURN v;
  END divergencias;

END pkg_conta;
/
