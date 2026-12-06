# Projeto 3: conta corrente no Oracle

Página: [projetos/oracle-dba](projetos/oracle-dba/). Código: `engenharia/oracle-dba/`.

O Oracle não roda no GitHub Pages, então o projeto é dividido em duas partes: o **código** (schema, PL/SQL, testes, check-up e um orquestrador em Python), que sobe um Oracle Database Free em Docker, e a **página**, que mostra o relatório JSON gerado pela última execução (`data/oracle_dba.json`).

## Modelo

| Tabela | Destaques |
|---|---|
| `CLIENTES` | identidade, CPF único |
| `CONTAS` | `CHECK (saldo >= -limite)`: o saldo nunca passa do cheque especial, nem com `UPDATE` direto |
| `LANCAMENTOS` | `PARTITION BY RANGE (data_hora) INTERVAL (NUMTOYMINTERVAL(1,'MONTH'))`: o Oracle cria a partição de cada mês sozinho; índice `LOCAL (conta_id, data_hora)` |
| `AUDITORIA` | gravada por trigger e por transação autônoma |

## PL/SQL

- **`pkg_conta`**: `depositar`, `sacar`, `transferir`, `saldo`, `extrato` (função `PIPELINED` com saldo corrido via função analítica) e `divergencias` (conciliação saldo × lançamentos).
  - Travas com `SELECT ... FOR UPDATE WAIT 5`.
  - Exceções nomeadas com `PRAGMA EXCEPTION_INIT` (-20001 saldo insuficiente, -20002 conta inativa, -20003 valor inválido, -20004 mesma conta).
  - `transferir` trava as duas contas sempre na mesma ordem (menor id primeiro): transferências cruzadas simultâneas não entram em deadlock.
- **`pkg_auditoria`**: `PRAGMA AUTONOMOUS_TRANSACTION`. A tentativa de saque sem saldo é registrada mesmo que a transação principal sofra `ROLLBACK`.
- **`trg_contas_auditoria`**: audita mudança de status e de limite.

## Carga

3.000 clientes, 4.000 contas e ~404 mil lançamentos (jan/2025 a nov/2026) gerados com `INSERT ... SELECT` + `CONNECT BY LEVEL` + `DBMS_RANDOM` (semente fixa). O saldo de cada conta é consolidado com um `MERGE` a partir dos lançamentos, e as estatísticas são coletadas com `DBMS_STATS.GATHER_SCHEMA_STATS`.

## O que o `executar.py` faz

1. Como **SYS**: recria o usuário `BANCO` com o mínimo de privilégios (`00_usuario.sql`).
2. Como **BANCO**: roda `01` a `04` (schema, pacotes, carga), recompila e falha se algo ficar inválido.
3. **Testes**: o bloco `testes/test_pkg_conta.sql` imprime `OK|nome` ou `FALHA|nome|motivo` no `DBMS_OUTPUT`; o script lê e sai com erro se algum falhar.
4. **Planos**: roda cada consulta com `GATHER_PLAN_STATISTICS`, mede a mediana de 5 execuções, conta os *buffers* lidos pela `V$MYSTAT` e guarda a saída do `DBMS_XPLAN.DISPLAY_CURSOR('ALLSTATS LAST')`, antes e depois da correção.
5. **Concorrência**: duas sessões fazendo transferências cruzadas, primeiro travando a origem antes (gera `ORA-00060`), depois travando o menor id antes (zero deadlocks). Em seguida, 4 sessões chamam `pkg_conta.transferir` em paralelo e a conciliação confere que nada se perdeu.
6. Como **SYSTEM**: roda `dba/checkup.sql` (tablespaces, maiores segmentos, partições, Top SQL da `V$SQL`, eventos de espera, índices e clustering factor, FKs sem índice, estatísticas desatualizadas, objetos inválidos, auditoria).
7. Grava tudo em `data/oracle_dba.json`.

## Como rodar

```bash
cd engenharia/oracle-dba
docker compose up -d
pip install -r requirements.txt
python executar.py
```

A imagem `gvenzl/oracle-free:23-slim-faststart` traz o Oracle Database Free pronto (gratuito para desenvolvimento). O driver é o `python-oracledb` em modo *thin*, sem Instant Client.

## Integração contínua

`.github/workflows/oracle-dba.yml` roda o mesmo script no GitHub Actions a cada mudança em `engenharia/oracle-dba/`, com o Oracle como *service container*, e publica o JSON como artefato. Para atualizar a página com uma execução nova, basta copiar o artefato para `data/oracle_dba.json`.
