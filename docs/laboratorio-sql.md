# Projeto 2: laboratório de tuning SQL

Página: [projetos/laboratorio-sql](projetos/laboratorio-sql/). Tudo roda no navegador de quem visita: não há servidor de banco.

## O que é

Um banco SQLite de verdade, compilado para WebAssembly ([sql.js](https://sql.js.org)), rodando num Web Worker. Ao abrir a página, o worker gera uma base de e-commerce com **60 mil clientes e 600 mil pedidos** (cerca de 33 MB em memória) usando só SQL (`WITH RECURSIVE`). Depois disso o visitante pode:

- rodar **sete cenários de performance**, cada um com estado inicial, consulta, correção e lição;
- usar o **console SQL** livre (com plano de execução de cada consulta);
- acompanhar o **Top SQL da sessão**, agrupado pelo SQL normalizado, como a `V$SQL` do Oracle ou a `pg_stat_statements` do PostgreSQL;
- ver o **dicionário de dados** (tabelas e índices existentes naquele momento).

## Os cenários

| # | Problema | Correção | Ganho típico |
|---|---|---|---|
| 1 | Busca por FK sem índice + ordenação em área temporária | `INDEX (cliente_id, data_pedido)` | ~200× |
| 2 | JOIN com filtro por cidade varrendo 600 mil pedidos | índice no filtro + índice de cobertura na FK | ~30× |
| 3 | `strftime()` na coluna impede o uso do índice | reescrever como intervalo semiaberto | ~15× |
| 4 | Índice composto com a coluna de intervalo na frente | igualdade primeiro, intervalo depois | ~3× |
| 5 | Índice que obriga a voltar na tabela | índice de cobertura `(canal, uf, valor)` | ~6× |
| 6 | `lower(email)` com índice só em `email` | índice de expressão | ~70× |
| 7 | Paginação com `OFFSET 500000` | paginação por chave (keyset) | ~60× |

Os números variam com o aparelho; a página mostra os medidos na hora.

## Como a medição funciona

- O plano vem de `EXPLAIN QUERY PLAN`. A página pinta `SCAN` (leitura completa) de laranja, `SEARCH ... USING INDEX` de verde e `USE TEMP B-TREE` (ordenação/agrupamento em área temporária) de amarelo.
- Consultas que levam 5 ms ou mais rodam 5 vezes e vale a **mediana**. Consultas mais rápidas rodam em lote até somar ~40 ms e vale a **média do lote**, porque o relógio do navegador tem resolução de cerca de 0,1 ms.
- Antes de cada cenário todos os índices são removidos, então um cenário não interfere no outro.

## Arquivos

- `projetos/laboratorio-sql/index.html`: a página.
- `projetos/laboratorio-sql/lab.js`: cenários, interface, gráfico (ECharts) e console.
- `projetos/laboratorio-sql/motor.worker.js`: o banco (geração da base, medição, plano, Top SQL).
- `assets/vendor/sqljs/`: sql.js 1.17 (SQLite 3.54), licença MIT.

## Do SQLite para Oracle e PostgreSQL

Os princípios são os mesmos; mudam os nomes no plano:

| SQLite | Oracle | PostgreSQL |
|---|---|---|
| `SCAN tabela` | `TABLE ACCESS FULL` | `Seq Scan` |
| `SEARCH ... USING INDEX` | `INDEX RANGE SCAN` + `TABLE ACCESS BY INDEX ROWID` | `Index Scan` |
| `USING COVERING INDEX` | `INDEX RANGE SCAN` sem acesso à tabela | `Index Only Scan` |
| `USE TEMP B-TREE FOR ORDER BY` | `SORT ORDER BY` | `Sort` |
| índice de expressão | *function-based index* | índice de expressão |

O [Projeto 3](docs.html?doc=oracle-dba) mostra os mesmos conceitos num Oracle Database de verdade.
