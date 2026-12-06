"""Monta o banco de conta corrente no Oracle, roda os testes, mede planos e concorrência
e gera o relatório JSON lido pela página do projeto.

Uso:
    docker compose up -d            # sobe o Oracle Database Free
    pip install -r requirements.txt
    python executar.py              # grava ../../data/oracle_dba.json

Variáveis (todas opcionais): ORACLE_DSN, ORACLE_PWD (SYS/SYSTEM), APP_PWD, SAIDA.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import statistics
import sys
import threading
import time
from pathlib import Path

import oracledb

AQUI = Path(__file__).resolve().parent
DSN = os.environ.get("ORACLE_DSN", "localhost:1521/FREEPDB1")
SENHA_SYS = os.environ.get("ORACLE_PWD", "Oracle_123")
SENHA_APP = os.environ.get("APP_PWD", "Banco_123")
SAIDA = Path(os.environ.get("SAIDA", AQUI / "../../data/oracle_dba.json")).resolve()

etapas: list[dict] = []


def log(msg: str) -> None:
    print(f"[{dt.datetime.now():%H:%M:%S}] {msg}", flush=True)


def etapa(nome: str):
    """Decorador simples que cronometra cada etapa do processo."""
    def deco(fn):
        def wrap(*a, **k):
            log(nome)
            t0 = time.perf_counter()
            r = fn(*a, **k)
            etapas.append({"nome": nome, "ms": round((time.perf_counter() - t0) * 1000)})
            return r
        return wrap
    return deco


def conectar(usuario: str, senha: str, sysdba: bool = False) -> oracledb.Connection:
    modo = oracledb.AUTH_MODE_SYSDBA if sysdba else oracledb.AUTH_MODE_DEFAULT
    return oracledb.connect(user=usuario, password=senha, dsn=DSN, mode=modo)


def aguardar_banco(limite_s: int = 600) -> None:
    t0 = time.time()
    while True:
        try:
            conectar("system", SENHA_SYS).close()
            return
        except oracledb.Error as e:
            if time.time() - t0 > limite_s:
                raise
            log(f"aguardando o banco… ({str(e).splitlines()[0][:70]})")
            time.sleep(5)


def instrucoes(caminho: Path) -> list[str]:
    """Separa um script no estilo SQL*Plus: cada instrução termina numa linha com só '/'."""
    texto = caminho.read_text(encoding="utf-8").replace("&senha_app", SENHA_APP)
    blocos, atual = [], []
    for linha in texto.splitlines():
        if linha.strip() == "/":
            sql = "\n".join(atual).strip()
            # tira comentários de linha que ficam antes da instrução
            sql = re.sub(r"^(\s*--[^\n]*\n)+", "", sql + "\n").strip()
            if sql:
                blocos.append(sql)
            atual = []
        else:
            atual.append(linha)
    return blocos


def rodar_script(con: oracledb.Connection, caminho: Path) -> None:
    cur = con.cursor()
    for sql in instrucoes(caminho):
        try:
            cur.execute(sql)
        except oracledb.Error as e:
            raise SystemExit(f"Erro em {caminho.name}:\n{sql[:300]}\n→ {e}")
    con.commit()
    # DDL (ex.: ALTER TABLE) invalida dependentes: recompila e falha cedo se algo continuar inválido
    if con.username.upper() != "SYS":
        cur.callproc("dbms_utility.compile_schema", [con.username.upper(), False])
    cur.execute("SELECT object_type || ' ' || object_name FROM user_objects WHERE status = 'INVALID'"
                " AND user <> 'SYS'")
    invalidos = [r[0] for r in cur]
    if invalidos:
        cur.execute("SELECT name, line, text FROM user_errors ORDER BY name, sequence")
        raise SystemExit(f"Objetos inválidos após {caminho.name}: {invalidos}\n{cur.fetchall()}")


def saida_dbms(cur: oracledb.Cursor) -> list[str]:
    linhas = []
    linha, status = cur.var(str), cur.var(int)
    while True:
        cur.callproc("dbms_output.get_line", (linha, status))
        if status.getvalue() != 0:
            return linhas
        linhas.append(linha.getvalue() or "")


def lidas_logicas(cur: oracledb.Cursor) -> int:
    cur.execute("""SELECT m.value FROM v$mystat m JOIN v$statname n ON n.statistic# = m.statistic#
                   WHERE n.name = 'session logical reads'""")
    return cur.fetchone()[0]


def medir_consulta(con: oracledb.Connection, sql: str, binds: dict, rep: int = 5) -> dict:
    cur = con.cursor()
    cur.execute(sql, binds).fetchall()  # aquece o cache e o cursor
    tempos = []
    for _ in range(rep):
        t0 = time.perf_counter()
        linhas = cur.execute(sql, binds).fetchall()
        tempos.append((time.perf_counter() - t0) * 1000)
    antes = lidas_logicas(cur)
    cur.execute(sql, binds).fetchall()
    gets = lidas_logicas(cur) - antes
    # plano real da última execução do cursor, com as estatísticas de linha (hint GATHER_PLAN_STATISTICS)
    cur.execute(sql, binds).fetchall()
    cur.execute("SELECT plan_table_output FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR(NULL, NULL, 'ALLSTATS LAST +COST -NOTE'))")
    plano = [r[0] for r in cur]
    return {"ms": round(statistics.median(tempos), 3), "buffer_gets": gets, "linhas": len(linhas),
            "plano": plano, "operacoes": operacoes(plano)}


def operacoes(plano: list[str]) -> list[str]:
    """Extrai a coluna 'Operation' do plano de texto, para destacar as linhas na página."""
    ops = []
    for l in plano:
        m = re.match(r"^\|\*?\s*\d+\s*\|(.+?)\|", l)
        if m:
            ops.append(m.group(1).rstrip())
    return ops


@etapa("Criando usuário e privilégios (SYS)")
def criar_usuario():
    with conectar("sys", SENHA_SYS, sysdba=True) as con:
        rodar_script(con, AQUI / "sql/00_usuario.sql")


@etapa("Criando schema, pacotes e carga")
def criar_schema() -> dict:
    with conectar("banco", SENHA_APP) as con:
        for arq in sorted((AQUI / "sql").glob("0[1-9]_*.sql")):
            t0 = time.perf_counter()
            rodar_script(con, arq)
            log(f"  {arq.name} ({time.perf_counter() - t0:.1f}s)")
        cur = con.cursor()
        cur.execute("""SELECT (SELECT count(*) FROM clientes), (SELECT count(*) FROM contas),
                              (SELECT count(*) FROM lancamentos),
                              (SELECT count(*) FROM user_tab_partitions WHERE table_name = 'LANCAMENTOS'),
                              (SELECT sum(saldo) FROM contas)
                         FROM dual""")
        c, k, l, p, s = cur.fetchone()
        return {"clientes": c, "contas": k, "lancamentos": l, "particoes": p, "saldo_total": float(s)}


@etapa("Rodando os testes do pkg_conta")
def testes() -> list[dict]:
    with conectar("banco", SENHA_APP) as con:
        cur = con.cursor()
        cur.callproc("dbms_output.enable", (None,))
        for sql in instrucoes(AQUI / "testes/test_pkg_conta.sql"):
            cur.execute(sql)
        res = []
        for linha in saida_dbms(cur):
            partes = linha.split("|")
            res.append({"nome": partes[1], "ok": partes[0] == "OK", "msg": partes[2] if len(partes) > 2 else ""})
        con.rollback()
        return res


PLANOS = [
    {
        "id": "indice_local",
        "titulo": "Extrato do mês: partition pruning + índice local",
        "descricao": "Lançamentos de uma conta em um mês. Sem índice, o Oracle já lê só a partição do mês "
                     "(PARTITION RANGE SINGLE), mas varre ela inteira. Com um índice LOCAL em (conta_id, data_hora), "
                     "cada partição ganha seu pedaço do índice e a leitura vira um INDEX RANGE SCAN.",
        "sql": "SELECT /*+ GATHER_PLAN_STATISTICS */ data_hora, tipo, valor, historico\n"
               "  FROM lancamentos\n WHERE conta_id = :conta\n"
               "   AND data_hora >= TIMESTAMP '2026-03-01 00:00:00'\n"
               "   AND data_hora <  TIMESTAMP '2026-04-01 00:00:00'\n ORDER BY data_hora",
        "binds": {"conta": 1234},
        "ddl_depois": ["CREATE INDEX ix_lanc_conta_data ON lancamentos (conta_id, data_hora) LOCAL"],
    },
    {
        "id": "pruning",
        "titulo": "Função na chave de partição desliga o pruning",
        "descricao": "O total de um mês. Com TO_CHAR(data_hora, 'YYYY-MM') o Oracle não consegue saber qual partição "
                     "contém o mês e lê todas (PARTITION RANGE ALL). Reescrevendo como intervalo na coluna pura, "
                     "ele lê uma só (PARTITION RANGE SINGLE).",
        "sql": "SELECT /*+ GATHER_PLAN_STATISTICS */ count(*), sum(valor)\n  FROM lancamentos\n"
               " WHERE TO_CHAR(data_hora, 'YYYY-MM') = '2026-10'",
        "sql_depois": "SELECT /*+ GATHER_PLAN_STATISTICS */ count(*), sum(valor)\n  FROM lancamentos\n"
                      " WHERE data_hora >= TIMESTAMP '2026-10-01 00:00:00'\n"
                      "   AND data_hora <  TIMESTAMP '2026-11-01 00:00:00'",
        "binds": {},
    },
]


@etapa("Medindo planos de execução (antes x depois)")
def planos() -> list[dict]:
    res = []
    with conectar("banco", SENHA_APP) as con:
        for p in PLANOS:
            antes = medir_consulta(con, p["sql"], p["binds"])
            cur = con.cursor()
            for ddl in p.get("ddl_depois", []):
                cur.execute(ddl)
            if p.get("ddl_depois"):
                cur.callproc("dbms_stats.gather_table_stats", (None, "LANCAMENTOS"))
            depois = medir_consulta(con, p.get("sql_depois", p["sql"]), p["binds"])
            res.append({**{k: v for k, v in p.items() if k != "binds"}, "antes": antes, "depois": depois})
            log(f"  {p['id']}: {antes['ms']:.2f} ms / {antes['buffer_gets']} gets -> "
                f"{depois['ms']:.2f} ms / {depois['buffer_gets']} gets")
    return res


# Duas transferências cruzadas (A->B e B->A) ao mesmo tempo. A única diferença entre as versões é a ordem
# em que as contas são travadas; as duas fazem a mesma pausa de 5 ms entre um lock e outro (o "trabalho" da app).
BLOCO_TRANSFERENCIA = """
DECLARE
  v_primeira NUMBER; v_segunda NUMBER; v_saldo NUMBER; v_tx NUMBER;
BEGIN
  IF :ordenado = 1 THEN
    v_primeira := LEAST(:origem, :destino); v_segunda := GREATEST(:origem, :destino);
  ELSE
    v_primeira := :origem; v_segunda := :destino;
  END IF;
  SELECT saldo INTO v_saldo FROM contas WHERE id = v_primeira FOR UPDATE;
  DBMS_SESSION.SLEEP(0.005);
  SELECT saldo INTO v_saldo FROM contas WHERE id = v_segunda FOR UPDATE;
  UPDATE contas SET saldo = saldo - :valor WHERE id = :origem;
  UPDATE contas SET saldo = saldo + :valor WHERE id = :destino;
  v_tx := seq_transacao.NEXTVAL;
  INSERT INTO lancamentos (conta_id, data_hora, tipo, valor, historico, transacao_id)
  VALUES (:origem, SYSTIMESTAMP, 'D', :valor, 'TESTE CONCORRENCIA', v_tx);
  INSERT INTO lancamentos (conta_id, data_hora, tipo, valor, historico, transacao_id)
  VALUES (:destino, SYSTIMESTAMP, 'C', :valor, 'TESTE CONCORRENCIA', v_tx);
END;"""


def rodada_concorrente(ordenado: bool, n: int = 20) -> dict:
    a, b = 10, 11
    cont = {"ok": 0, "deadlocks": 0, "outros_erros": 0}
    trava = threading.Lock()

    def trabalhador(origem, destino):
        with conectar("banco", SENHA_APP) as con:
            cur = con.cursor()
            for _ in range(n):
                try:
                    cur.execute(BLOCO_TRANSFERENCIA, ordenado=int(ordenado), origem=origem, destino=destino, valor=1)
                    con.commit()
                    k = "ok"
                except oracledb.DatabaseError as e:
                    con.rollback()
                    k = "deadlocks" if "ORA-00060" in str(e) else "outros_erros"
                with trava:
                    cont[k] += 1

    with conectar("banco", SENHA_APP) as con:
        cur = con.cursor()
        cur.execute("SELECT sum(saldo) FROM contas WHERE id IN (:1, :2)", [a, b])
        soma_antes = float(cur.fetchone()[0])
    t0 = time.perf_counter()
    ts = [threading.Thread(target=trabalhador, args=(a, b)), threading.Thread(target=trabalhador, args=(b, a))]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    seg = time.perf_counter() - t0
    with conectar("banco", SENHA_APP) as con:
        cur = con.cursor()
        cur.execute("SELECT sum(saldo) FROM contas WHERE id IN (:1, :2)", [a, b])
        soma_depois = float(cur.fetchone()[0])
    return {**cont, "tentativas": 2 * n, "segundos": round(seg, 2),
            "tps": round(cont["ok"] / seg, 1), "soma_preservada": abs(soma_antes - soma_depois) < 0.001}


@etapa("Teste de concorrência (deadlock)")
def concorrencia() -> dict:
    sem = rodada_concorrente(ordenado=False)
    log(f"  sem ordem: {sem}")
    com = rodada_concorrente(ordenado=True)
    log(f"  com ordem: {com}")
    # carga real pelo pacote: 4 sessões fazendo transferências aleatórias entre 50 contas
    cont = {"ok": 0, "saldo_insuficiente": 0, "erros": 0}
    trava = threading.Lock()

    def trabalhador(semente):
        import random
        rnd = random.Random(semente)
        with conectar("banco", SENHA_APP) as con:
            cur = con.cursor()
            for _ in range(150):
                o, d = rnd.sample(range(1, 51), 2)
                try:
                    cur.callfunc("pkg_conta.transferir", int, [o, d, round(rnd.uniform(1, 300), 2)])
                    con.commit()
                    k = "ok"
                except oracledb.DatabaseError as e:
                    con.rollback()
                    k = "saldo_insuficiente" if "ORA-20001" in str(e) else "erros"
                with trava:
                    cont[k] += 1

    t0 = time.perf_counter()
    ts = [threading.Thread(target=trabalhador, args=(i,)) for i in range(4)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    seg = time.perf_counter() - t0
    with conectar("banco", SENHA_APP) as con:
        div = con.cursor().callfunc("pkg_conta.divergencias", int)
    pacote = {**cont, "sessoes": 4, "segundos": round(seg, 2), "tps": round(cont["ok"] / seg, 1), "divergencias": div}
    log(f"  pacote: {pacote}")
    return {"sem_ordem": sem, "com_ordem": com, "pacote": pacote}


@etapa("Check-up de DBA (SYSTEM)")
def checkup() -> dict:
    texto = (AQUI / "dba/checkup.sql").read_text(encoding="utf-8")
    res = {}
    with conectar("system", SENHA_SYS) as con:
        cur = con.cursor()
        cur.callproc("dbms_stats.flush_database_monitoring_info")
        for bloco in re.split(r"^-- @", texto, flags=re.M)[1:]:
            cab, corpo = bloco.split("\n", 1)
            chave, titulo = [x.strip() for x in cab.split(":", 1)]
            sql = corpo.rsplit("\n/", 1)[0].strip()
            cur.execute(sql)
            cols = [d[0].lower() for d in cur.description]
            linhas = [[(float(v) if isinstance(v, float) else v) for v in r] for r in cur]
            res[chave] = {"titulo": titulo, "colunas": cols, "linhas": linhas}
    return res


def main() -> None:
    t0 = time.perf_counter()
    aguardar_banco()
    criar_usuario()
    carga = criar_schema()
    ts = testes()
    falhas = [t for t in ts if not t["ok"]]
    for t in ts:
        log(f"  {'OK   ' if t['ok'] else 'FALHA'} {t['nome']} {t['msg']}")
    pl = planos()
    conc = concorrencia()
    ck = checkup()
    rel = {
        "gerado_em": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "duracao_s": round(time.perf_counter() - t0, 1),
        "versao": ck["versao"]["linhas"][0][0],
        "carga": carga,
        "etapas": etapas,
        "testes": ts,
        "planos": pl,
        "concorrencia": conc,
        "checkup": ck,
    }
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    SAIDA.write_text(json.dumps(rel, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    log(f"relatório gravado em {SAIDA} ({len(ts) - len(falhas)}/{len(ts)} testes ok)")
    if falhas:
        sys.exit(1)


if __name__ == "__main__":
    main()
