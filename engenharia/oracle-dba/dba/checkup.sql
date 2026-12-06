-- Check-up de saúde do banco, executado como SYSTEM no PDB.
-- Cada bloco "-- @chave: título" é uma consulta; o executar.py transforma o resultado em JSON.
-- Também roda direto no SQL*Plus / SQLcl.

-- @versao: Versão do banco
SELECT banner_full AS versao FROM v$version
/
-- @parametros: Parâmetros de memória e limites
SELECT name AS parametro, display_value AS valor
  FROM v$parameter
 WHERE name IN ('sga_target', 'pga_aggregate_target', 'db_block_size', 'open_cursors',
                'processes', 'optimizer_mode', 'compatible', 'undo_retention')
 ORDER BY name
/
-- @tablespaces: Ocupação dos tablespaces
SELECT m.tablespace_name                                   AS tablespace,
       t.contents                                          AS tipo,
       ROUND(m.used_space * t.block_size / 1024 / 1024, 1) AS usado_mb,
       ROUND(m.tablespace_size * t.block_size / 1024 / 1024, 1) AS max_mb,
       ROUND(m.used_percent, 2)                             AS pct_usado
  FROM dba_tablespace_usage_metrics m
  JOIN dba_tablespaces t ON t.tablespace_name = m.tablespace_name
 ORDER BY m.used_space DESC
/
-- @segmentos: Maiores segmentos do schema BANCO
SELECT segment_name AS segmento, segment_type AS tipo,
       COUNT(*) AS particoes,
       ROUND(SUM(bytes) / 1024 / 1024, 1) AS mb
  FROM dba_segments
 WHERE owner = 'BANCO'
 GROUP BY segment_name, segment_type
 ORDER BY SUM(bytes) DESC
 FETCH FIRST 10 ROWS ONLY
/
-- @particoes: Partições de LANCAMENTOS (linhas e blocos por mês)
SELECT partition_name AS particao, partition_position AS posicao,
       num_rows AS linhas, blocks AS blocos,
       TO_CHAR(last_analyzed, 'YYYY-MM-DD HH24:MI') AS analisada_em
  FROM dba_tab_partitions
 WHERE table_owner = 'BANCO' AND table_name = 'LANCAMENTOS'
 ORDER BY partition_position
/
-- @top_sql: Top SQL do schema por tempo total (V$SQL)
SELECT sql_id,
       executions                                          AS execucoes,
       ROUND(elapsed_time / 1000, 1)                       AS tempo_total_ms,
       ROUND(elapsed_time / NULLIF(executions, 0) / 1000, 3) AS ms_por_exec,
       buffer_gets                                         AS buffer_gets,
       ROUND(buffer_gets / NULLIF(executions, 0))          AS gets_por_exec,
       rows_processed                                      AS linhas,
       SUBSTR(REGEXP_REPLACE(sql_text, '\s+', ' '), 1, 160) AS sql_texto
  FROM v$sql
 WHERE parsing_schema_name = 'BANCO'
   AND sql_text NOT LIKE '%v$sql%'
   AND command_type IN (2, 3, 6, 7, 47, 189)
 ORDER BY elapsed_time DESC
 FETCH FIRST 12 ROWS ONLY
/
-- @esperas: Principais eventos de espera (fora os ociosos)
SELECT event AS evento, wait_class AS classe,
       total_waits AS esperas,
       ROUND(time_waited_micro / 1000) AS tempo_ms
  FROM v$system_event
 WHERE wait_class <> 'Idle'
 ORDER BY time_waited_micro DESC
 FETCH FIRST 10 ROWS ONLY
/
-- @indices: Índices do schema BANCO (altura, folhas e clustering factor)
SELECT i.index_name AS indice, i.table_name AS tabela, i.uniqueness AS unicidade,
       i.partitioned AS particionado, i.blevel AS altura, i.leaf_blocks AS folhas,
       i.clustering_factor AS clustering_factor, t.blocks AS blocos_tabela, t.num_rows AS linhas_tabela,
       i.status
  FROM dba_indexes i
  JOIN dba_tables t ON t.owner = i.table_owner AND t.table_name = i.table_name
 WHERE i.owner = 'BANCO' AND i.index_type <> 'LOB'
 ORDER BY i.table_name, i.index_name
/
-- @fk_sem_indice: Chaves estrangeiras sem índice (risco de lock de tabela)
SELECT c.table_name AS tabela, c.constraint_name AS fk, cc.column_name AS coluna
  FROM dba_constraints c
  JOIN dba_cons_columns cc ON cc.owner = c.owner AND cc.constraint_name = c.constraint_name AND cc.position = 1
 WHERE c.owner = 'BANCO' AND c.constraint_type = 'R'
   AND NOT EXISTS (SELECT 1 FROM dba_ind_columns ic
                    WHERE ic.table_owner = c.owner AND ic.table_name = c.table_name
                      AND ic.column_name = cc.column_name AND ic.column_position = 1)
/
-- @estatisticas: Estatísticas das tabelas (desatualizadas?)
SELECT table_name AS tabela, num_rows AS linhas, blocks AS blocos,
       TO_CHAR(last_analyzed, 'YYYY-MM-DD HH24:MI') AS analisada_em,
       NVL(stale_stats, '-') AS desatualizada
  FROM dba_tab_statistics
 WHERE owner = 'BANCO' AND object_type = 'TABLE'
 ORDER BY table_name
/
-- @invalidos: Objetos inválidos
SELECT owner AS dono, object_type AS tipo, object_name AS objeto
  FROM dba_objects
 WHERE status = 'INVALID' AND owner = 'BANCO'
/
-- @objetos: Objetos do schema por tipo
SELECT object_type AS tipo, COUNT(*) AS quantidade
  FROM dba_objects
 WHERE owner = 'BANCO' AND object_name NOT LIKE 'SYS\_%' ESCAPE '\'
 GROUP BY object_type
 ORDER BY 2 DESC
/
-- @auditoria: Eventos de auditoria gravados
SELECT evento, COUNT(*) AS quantidade
  FROM banco.auditoria
 GROUP BY evento
 ORDER BY 2 DESC
/
