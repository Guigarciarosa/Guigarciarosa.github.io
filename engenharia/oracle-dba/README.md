# Conta corrente no Oracle Database

Schema particionado, regras em PL/SQL, testes, planos de execução, teste de deadlock e check-up de DBA.
A documentação completa está em [`docs/oracle-dba.md`](../../docs/oracle-dba.md) e o resultado em
[guigarciarosa.github.io/projetos/oracle-dba](https://guigarciarosa.github.io/projetos/oracle-dba/).

```bash
docker compose up -d               # Oracle Database Free (gvenzl/oracle-free), porta 1521 só em localhost
pip install -r requirements.txt    # python-oracledb
python executar.py                 # grava ../../data/oracle_dba.json
```

| Pasta / arquivo | Conteúdo |
|---|---|
| `sql/00_usuario.sql` | usuário `BANCO` e privilégios (roda como SYS) |
| `sql/01_schema.sql` | tabelas, constraints, partição por intervalo, tipos |
| `sql/02_pkg_auditoria.sql` | auditoria em transação autônoma + trigger |
| `sql/03_pkg_conta.sql` | depósito, saque, transferência, extrato pipelined, conciliação |
| `sql/04_carga.sql` | massa de dados em SQL de conjunto + estatísticas |
| `testes/test_pkg_conta.sql` | 15 testes em PL/SQL |
| `dba/checkup.sql` | consultas de saúde do banco (roda como SYSTEM) |
| `executar.py` | orquestra tudo e gera o JSON |

Os scripts seguem o estilo do SQL*Plus (cada instrução termina com `/` numa linha sozinha) e também rodam no SQL*Plus ou SQLcl.
Variáveis opcionais: `ORACLE_DSN` (padrão `localhost:1521/FREEPDB1`), `ORACLE_PWD`, `APP_PWD`, `SAIDA`.
