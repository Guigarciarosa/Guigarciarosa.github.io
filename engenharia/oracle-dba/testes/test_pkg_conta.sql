-- Testes do pkg_conta. Cada teste imprime "OK|nome" ou "FALHA|nome|motivo" via DBMS_OUTPUT.
-- Tudo roda dentro de uma transação que é desfeita no final (só a auditoria autônoma fica).
DECLARE
  a NUMBER; b NUMBER; tx NUMBER; v NUMBER; n NUMBER; total_antes NUMBER; erro NUMBER;

  PROCEDURE ok(p_nome VARCHAR2) IS BEGIN DBMS_OUTPUT.PUT_LINE('OK|' || p_nome); END;
  PROCEDURE falha(p_nome VARCHAR2, p_msg VARCHAR2) IS BEGIN DBMS_OUTPUT.PUT_LINE('FALHA|' || p_nome || '|' || p_msg); END;
  PROCEDURE afirmar(p_nome VARCHAR2, p_cond BOOLEAN, p_msg VARCHAR2 DEFAULT NULL) IS
  BEGIN
    IF p_cond THEN ok(p_nome); ELSE falha(p_nome, nvl(p_msg, 'condição falsa')); END IF;
  END;
  FUNCTION nova_conta(p_limite NUMBER DEFAULT 0) RETURN NUMBER IS r NUMBER;
  BEGIN
    INSERT INTO contas (cliente_id, agencia, numero, limite) VALUES (1, '9999', 'T' || seq_transacao.NEXTVAL, p_limite)
    RETURNING id INTO r;
    RETURN r;
  END;
BEGIN
  SAVEPOINT inicio;
  a := nova_conta; b := nova_conta;

  -- 1. depósito
  tx := pkg_conta.depositar(a, 100);
  afirmar('depósito soma no saldo', pkg_conta.saldo(a) = 100, 'saldo=' || pkg_conta.saldo(a));

  -- 2. saque acima do saldo é recusado e não altera nada
  BEGIN
    tx := pkg_conta.sacar(a, 150.50);
    falha('saque sem saldo é recusado', 'não levantou erro');
  EXCEPTION WHEN pkg_conta.e_saldo_insuficiente THEN
    afirmar('saque sem saldo é recusado', pkg_conta.saldo(a) = 100);
  END;

  -- 3. a recusa ficou na auditoria (transação autônoma)
  SELECT count(*) INTO n FROM auditoria WHERE evento = 'SALDO_INSUFICIENTE' AND conta_id = a;
  afirmar('recusa gravada na auditoria (autonomous transaction)', n = 1, 'registros=' || n);

  -- 4. transferência conserva o total
  total_antes := pkg_conta.saldo(a) + pkg_conta.saldo(b);
  tx := pkg_conta.transferir(a, b, 40.25);
  afirmar('transferência conserva o total',
          pkg_conta.saldo(a) + pkg_conta.saldo(b) = total_antes AND pkg_conta.saldo(b) = 40.25);
  SELECT count(*) INTO n FROM lancamentos WHERE transacao_id = tx;
  afirmar('transferência gera débito e crédito com a mesma transação', n = 2, 'lançamentos=' || n);

  -- 5. mesma conta
  BEGIN
    tx := pkg_conta.transferir(a, a, 1);
    falha('transferência para a mesma conta é recusada', 'não levantou erro');
  EXCEPTION WHEN pkg_conta.e_mesma_conta THEN ok('transferência para a mesma conta é recusada');
  END;

  -- 6. valores inválidos
  erro := 0;
  FOR i IN 1 .. 3 LOOP
    BEGIN
      tx := pkg_conta.depositar(a, CASE i WHEN 1 THEN -10 WHEN 2 THEN 0 ELSE 10.001 END);
    EXCEPTION WHEN pkg_conta.e_valor_invalido THEN erro := erro + 1;
    END;
  END LOOP;
  afirmar('valores negativos, zero e com 3 casas são recusados', erro = 3, 'recusados=' || erro);

  -- 7. conta bloqueada: operação recusada e mudança de status auditada pelo trigger
  UPDATE contas SET status = 'BLOQUEADA' WHERE id = b;
  BEGIN
    tx := pkg_conta.depositar(b, 10);
    falha('conta bloqueada não movimenta', 'não levantou erro');
  EXCEPTION WHEN pkg_conta.e_conta_inativa THEN ok('conta bloqueada não movimenta');
  END;
  SELECT count(*) INTO n FROM auditoria WHERE evento = 'STATUS' AND conta_id = b;
  afirmar('trigger audita mudança de status', n = 1, 'registros=' || n);

  -- 8. cheque especial: pode ficar negativo até o limite, nem um centavo além
  a := nova_conta(500);
  tx := pkg_conta.sacar(a, 500);
  afirmar('saque até o limite do cheque especial', pkg_conta.saldo(a) = -500);
  BEGIN
    tx := pkg_conta.sacar(a, 0.01);
    falha('saque além do limite é recusado', 'não levantou erro');
  EXCEPTION WHEN pkg_conta.e_saldo_insuficiente THEN ok('saque além do limite é recusado');
  END;

  -- 9. a constraint protege o saldo até contra UPDATE direto (fora do pacote)
  BEGIN
    UPDATE contas SET saldo = -501 WHERE id = a;
    falha('CHECK impede saldo abaixo do limite', 'UPDATE passou');
  EXCEPTION WHEN OTHERS THEN
    afirmar('CHECK impede saldo abaixo do limite', SQLCODE = -2290, SQLERRM);
  END;

  -- 10. extrato: o último saldo_apos bate com o saldo da conta (conta real da carga)
  SELECT saldo_apos INTO v FROM (
    SELECT saldo_apos, rownum rn FROM TABLE(pkg_conta.extrato(1, DATE '2024-01-01', SYSDATE + 1))
  ) WHERE rn = (SELECT count(*) FROM TABLE(pkg_conta.extrato(1, DATE '2024-01-01', SYSDATE + 1)));
  afirmar('extrato termina no saldo atual', v = pkg_conta.saldo(1), 'extrato=' || v || ' saldo=' || pkg_conta.saldo(1));

  -- 11. conciliação: nenhuma conta com saldo diferente da soma dos lançamentos
  n := pkg_conta.divergencias;
  afirmar('conciliação sem divergências', n = 0, 'divergências=' || n);

  -- 12. particionamento por intervalo criou uma partição por mês
  SELECT count(*) INTO n FROM user_tab_partitions WHERE table_name = 'LANCAMENTOS';
  afirmar('partição mensal criada automaticamente', n >= 23, 'partições=' || n);

  ROLLBACK TO inicio;
EXCEPTION WHEN OTHERS THEN
  falha('erro inesperado', SQLERRM || ' ' || DBMS_UTILITY.FORMAT_ERROR_BACKTRACE);
  ROLLBACK TO inicio;
END;
/
