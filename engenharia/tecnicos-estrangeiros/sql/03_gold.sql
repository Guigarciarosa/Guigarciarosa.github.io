-- =====================================================================
-- CAMADA GOLD: as tabelas que o dashboard lê.
-- Escopo: trabalhos com pelo menos um jogo da Série A entre 2019 e 2026.
-- "PAE" = pontos acima do esperado: pontos reais menos os pontos que as odds de fechamento
-- davam ao time. PAE positivo = o técnico tirou do elenco mais do que o mercado esperava.
-- =====================================================================

-- Jogo enriquecido: quem era o técnico e quão forte era o time naquela temporada
CREATE OR REPLACE VIEW v_jogo AS
SELECT j.*, p.tecnico_id, p.interino, t.nome AS tecnico, t.estrangeiro, t.pais_nome,
       f.rank_forca, f.rank_valor, f.valor_elenco_eur,
       CASE WHEN f.rank_forca <= 3 THEN '1. Top 3'
            WHEN f.rank_forca <= 8 THEN '2. 4º a 8º'
            WHEN f.rank_forca <= 14 THEN '3. 9º a 14º'
            ELSE '4. 15º a 20º' END AS faixa_forca,
       CASE WHEN f.rank_valor <= 3 THEN '1. Top 3'
            WHEN f.rank_valor <= 8 THEN '2. 4º a 8º'
            WHEN f.rank_valor <= 14 THEN '3. 9º a 14º'
            ELSE '4. 15º a 20º' END AS faixa_valor
FROM fato_jogo j
LEFT JOIN fato_passagem p USING (passagem_id)
LEFT JOIN dim_tecnico t USING (tecnico_id)
LEFT JOIN dim_forca_temporada f ON f.temporada = j.temporada AND f.clube_id = j.clube_id;

-- ---------------------------------------------------------------- por passagem
CREATE OR REPLACE TABLE gold_passagem AS
WITH jogos AS (
    SELECT passagem_id,
           COUNT(*)                                            AS jogos,
           SUM(CASE WHEN pontos = 3 THEN 1 ELSE 0 END)         AS v,
           SUM(CASE WHEN pontos = 1 THEN 1 ELSE 0 END)         AS e,
           SUM(CASE WHEN pontos = 0 THEN 1 ELSE 0 END)         AS d,
           SUM(pontos)                                         AS pontos,
           SUM(pontos_esperados)                               AS xpts,
           MIN(data)                                           AS primeiro_jogo,
           MAX(data)                                           AS ultimo_jogo,
           STRING_AGG(DISTINCT temporada::VARCHAR, ', ' ORDER BY temporada::VARCHAR) AS temporadas,
           MIN(rank_forca)                                     AS melhor_rank_forca,
           MIN(rank_valor)                                     AS melhor_rank_valor,
           AVG(valor_elenco_eur)                               AS valor_elenco_eur
    FROM v_jogo WHERE passagem_id IS NOT NULL
    GROUP BY passagem_id
),
tacas AS (
    SELECT passagem_id, COUNT(*) AS titulos,
           STRING_AGG(competicao || ' ' || edicao, ' · ' ORDER BY data_decisao) AS titulos_lista
    FROM fato_titulo GROUP BY passagem_id
)
SELECT p.passagem_id, t.nome AS tecnico, t.tecnico_chave, t.pais_codigo, t.pais_nome, t.estrangeiro,
       c.nome AS clube, c.clube_id, p.interino,
       p.inicio, p.fim, p.em_aberto, p.dias, p.inicio_aproximado, p.motivo_saida,
       j.temporadas, j.primeiro_jogo, j.ultimo_jogo,
       j.jogos, j.v, j.e, j.d, j.pontos,
       ROUND(100.0 * j.pontos / (3 * j.jogos), 1)              AS aproveitamento,
       ROUND(j.xpts / j.jogos, 3)                              AS xpts_jogo,
       ROUND(j.pontos * 1.0 / j.jogos, 3)                      AS pts_jogo,
       ROUND((j.pontos - j.xpts) / j.jogos, 3)                 AS pae_jogo,
       ROUND(j.pontos - j.xpts, 1)                             AS pae_total,
       j.melhor_rank_forca, j.melhor_rank_valor,
       ROUND(j.valor_elenco_eur / 1e6, 1)                      AS valor_elenco_mi,
       COALESCE(k.titulos, 0)                                  AS titulos,
       k.titulos_lista
FROM fato_passagem p
JOIN jogos j USING (passagem_id)
JOIN dim_tecnico t USING (tecnico_id)
JOIN dim_clube c USING (clube_id)
LEFT JOIN tacas k USING (passagem_id)
ORDER BY j.primeiro_jogo;

-- ---------------------------------------------------------------- por técnico (sem interinos)
CREATE OR REPLACE TABLE gold_tecnico AS
SELECT tecnico, tecnico_chave, pais_codigo, pais_nome, estrangeiro,
       COUNT(*)                                                AS passagens,
       COUNT(DISTINCT clube_id)                                AS clubes,
       STRING_AGG(DISTINCT clube, ', ')                        AS clubes_lista,
       SUM(jogos)                                              AS jogos,
       SUM(pontos)                                             AS pontos,
       ROUND(100.0 * SUM(pontos) / (3 * SUM(jogos)), 1)        AS aproveitamento,
       ROUND(SUM(xpts_jogo * jogos) / SUM(jogos), 3)           AS xpts_jogo,
       ROUND(SUM(valor_elenco_mi * jogos) / SUM(jogos), 1)     AS valor_elenco_mi,
       ROUND(SUM(pae_total) / SUM(jogos), 3)                   AS pae_jogo,
       ROUND(SUM(pae_total), 1)                                AS pae_total,
       MEDIAN(dias) FILTER (WHERE NOT em_aberto)               AS dias_mediana,
       SUM(titulos)                                            AS titulos,
       STRING_AGG(titulos_lista, ' · ')                        AS titulos_lista,
       MIN(primeiro_jogo)                                      AS primeiro_jogo,
       MAX(ultimo_jogo)                                        AS ultimo_jogo
FROM gold_passagem
WHERE NOT interino
GROUP BY ALL
ORDER BY jogos DESC;

-- ---------------------------------------------------------------- estrangeiros x brasileiros
CREATE OR REPLACE TABLE gold_resumo AS
WITH jogos AS (
    SELECT estrangeiro,
           COUNT(*)                                             AS jogos,
           AVG(pontos)                                          AS pts_jogo,
           AVG(pontos_esperados)                                AS xpts_jogo,
           AVG(valor_elenco_eur) / 1e6                          AS valor_elenco_mi,
           MEDIAN(rank_valor)                                   AS rank_valor_mediano,
           AVG(pontos - pontos_esperados)                       AS pae_jogo,
           -- erro-padrão do PAE por jogo: IC de 95% = ±1,96 EP (jogos tratados como independentes)
           STDDEV_SAMP(pontos - pontos_esperados) / SQRT(COUNT(*)) AS pae_ep
    FROM v_jogo WHERE passagem_id IS NOT NULL AND NOT interino
    GROUP BY estrangeiro
),
passagens AS (
    SELECT estrangeiro,
           COUNT(DISTINCT tecnico_chave)                        AS tecnicos,
           COUNT(*)                                             AS passagens,
           MEDIAN(dias) FILTER (WHERE NOT em_aberto)            AS dias_mediana,
           COUNT(*) FILTER (WHERE NOT em_aberto AND dias IS NOT NULL) AS passagens_com_duracao,
           ROUND(100.0 * COUNT(*) FILTER (WHERE NOT em_aberto AND dias < 90)
                 / COUNT(*) FILTER (WHERE NOT em_aberto AND dias IS NOT NULL), 1) AS pct_menos_90_dias,
           ROUND(100.0 * COUNT(*) FILTER (WHERE NOT em_aberto AND dias < 180)
                 / COUNT(*) FILTER (WHERE NOT em_aberto AND dias IS NOT NULL), 1) AS pct_menos_180_dias
    FROM gold_passagem WHERE NOT interino
    GROUP BY estrangeiro
),
tacas AS (
    SELECT t.estrangeiro,
           COUNT(*)                                             AS titulos,
           COUNT(*) FILTER (WHERE f.rank_forca <= 3)            AS titulos_elenco_top3,
           COUNT(*) FILTER (WHERE f.rank_valor <= 3)            AS titulos_valor_top3,
           COUNT(*) FILTER (WHERE f.rank_valor = 1)             AS titulos_valor_1o,
           COUNT(*) FILTER (WHERE f.rank_valor <= 5)            AS titulos_valor_top5,
           STRING_AGG(f.competicao || ' ' || f.edicao || ' (' || t.nome || ', ' || f.rank_valor || 'º)', ' · ' ORDER BY f.data_decisao)
               FILTER (WHERE f.rank_valor > 5)                  AS titulos_fora_top5,
           COUNT(DISTINCT f.tecnico_id)                         AS tecnicos_campeoes,
           COUNT(*) FILTER (WHERE f.competicao IN ('Brasileirão', 'Libertadores', 'Copa do Brasil')) AS titulos_grandes
    FROM fato_titulo f JOIN dim_tecnico t USING (tecnico_id)
    GROUP BY t.estrangeiro
)
SELECT CASE WHEN j.estrangeiro THEN 'Estrangeiros' ELSE 'Brasileiros' END AS grupo,
       j.estrangeiro, p.tecnicos, p.passagens, j.jogos,
       ROUND(100.0 * j.pts_jogo / 3, 1)                         AS aproveitamento,
       ROUND(j.pts_jogo, 3)                                     AS pts_jogo,
       ROUND(j.xpts_jogo, 3)                                    AS xpts_jogo,
       ROUND(j.valor_elenco_mi, 1)                              AS valor_elenco_mi,
       j.rank_valor_mediano,
       ROUND(j.pae_jogo, 3)                                     AS pae_jogo,
       ROUND(j.pae_jogo - 1.96 * j.pae_ep, 3)                   AS pae_ic_min,
       ROUND(j.pae_jogo + 1.96 * j.pae_ep, 3)                   AS pae_ic_max,
       p.dias_mediana, p.passagens_com_duracao, p.pct_menos_90_dias, p.pct_menos_180_dias,
       COALESCE(k.titulos, 0)                                   AS titulos,
       COALESCE(k.titulos_grandes, 0)                           AS titulos_grandes,
       COALESCE(k.titulos_elenco_top3, 0)                       AS titulos_elenco_top3,
       COALESCE(k.titulos_valor_top3, 0)                        AS titulos_valor_top3,
       COALESCE(k.titulos_valor_1o, 0)                          AS titulos_valor_1o,
       COALESCE(k.titulos_valor_top5, 0)                        AS titulos_valor_top5,
       k.titulos_fora_top5,
       COALESCE(k.tecnicos_campeoes, 0)                         AS tecnicos_campeoes,
       ROUND(100.0 * COALESCE(k.tecnicos_campeoes, 0) / p.tecnicos, 1) AS pct_tecnicos_campeoes
FROM jogos j
JOIN passagens p USING (estrangeiro)
LEFT JOIN tacas k USING (estrangeiro)
ORDER BY j.estrangeiro DESC;

-- ---------------------------------------------------------------- temporada a temporada
CREATE OR REPLACE TABLE gold_temporada AS
SELECT temporada,
       COUNT(DISTINCT tecnico_id) FILTER (WHERE estrangeiro AND NOT interino)       AS tecnicos_estrangeiros,
       COUNT(DISTINCT tecnico_id) FILTER (WHERE NOT estrangeiro AND NOT interino)   AS tecnicos_brasileiros,
       COUNT(DISTINCT passagem_id) FILTER (WHERE NOT interino)                      AS passagens,
       ROUND(100.0 * COUNT(*) FILTER (WHERE estrangeiro AND NOT interino) / COUNT(*), 1) AS pct_jogos_estrangeiros,
       ROUND(100.0 * COUNT(*) FILTER (WHERE passagem_id IS NULL OR interino) / COUNT(*), 1) AS pct_jogos_interinos,
       ROUND(100.0 * SUM(pontos) FILTER (WHERE estrangeiro AND NOT interino)
             / (3 * COUNT(*) FILTER (WHERE estrangeiro AND NOT interino)), 1)        AS aprov_estrangeiros,
       ROUND(100.0 * SUM(pontos) FILTER (WHERE NOT estrangeiro AND NOT interino)
             / (3 * COUNT(*) FILTER (WHERE NOT estrangeiro AND NOT interino)), 1)    AS aprov_brasileiros,
       ROUND(AVG(valor_elenco_eur) FILTER (WHERE estrangeiro AND NOT interino) / 1e6, 1)       AS valor_estrangeiros_mi,
       ROUND(AVG(valor_elenco_eur) FILTER (WHERE NOT estrangeiro AND NOT interino) / 1e6, 1)   AS valor_brasileiros_mi,
       ROUND(AVG(pontos - pontos_esperados) FILTER (WHERE estrangeiro AND NOT interino), 3)     AS pae_estrangeiros,
       ROUND(AVG(pontos - pontos_esperados) FILTER (WHERE NOT estrangeiro AND NOT interino), 3) AS pae_brasileiros,
       STRING_AGG(DISTINCT tecnico || ' (' || pais_nome || ')', ', ') FILTER (WHERE estrangeiro AND NOT interino) AS estrangeiros_lista
FROM v_jogo
GROUP BY temporada
ORDER BY temporada;

-- ---------------------------------------------------------------- duração dos trabalhos
CREATE OR REPLACE TABLE gold_duracao AS
WITH base AS (
    SELECT estrangeiro, dias,
           CASE WHEN dias < 90 THEN '1. até 3 meses'
                WHEN dias < 180 THEN '2. 3 a 6 meses'
                WHEN dias < 365 THEN '3. 6 a 12 meses'
                WHEN dias < 730 THEN '4. 1 a 2 anos'
                ELSE '5. mais de 2 anos' END AS faixa
    FROM gold_passagem
    WHERE NOT interino AND NOT em_aberto AND dias IS NOT NULL
)
SELECT faixa, estrangeiro, COUNT(*) AS passagens,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY estrangeiro), 1) AS pct
FROM base GROUP BY faixa, estrangeiro ORDER BY faixa, estrangeiro;

-- ---------------------------------------------------------------- força do elenco x resultado
-- A pergunta da tese: com o mesmo nível de elenco, estrangeiro rende mais?
CREATE OR REPLACE TABLE gold_forca_vs_resultado AS
SELECT faixa_forca, estrangeiro,
       COUNT(*)                                                 AS jogos,
       COUNT(DISTINCT passagem_id)                              AS passagens,
       ROUND(100.0 * AVG(pontos) / 3, 1)                        AS aproveitamento,
       ROUND(AVG(pontos_esperados), 3)                          AS xpts_jogo,
       ROUND(AVG(pontos - pontos_esperados), 3)                 AS pae_jogo,
       ROUND(1.96 * STDDEV_SAMP(pontos - pontos_esperados) / SQRT(COUNT(*)), 3) AS pae_ic95
FROM v_jogo
WHERE passagem_id IS NOT NULL AND NOT interino
GROUP BY ALL ORDER BY faixa_forca, estrangeiro;

-- Mesma pergunta com a régua do Transfermarkt: com o mesmo nível de valor de elenco, quem rende mais?
CREATE OR REPLACE TABLE gold_valor_vs_resultado AS
SELECT faixa_valor, estrangeiro,
       COUNT(*)                                                 AS jogos,
       COUNT(DISTINCT passagem_id)                              AS passagens,
       ROUND(AVG(valor_elenco_eur) / 1e6, 1)                    AS valor_elenco_mi,
       ROUND(100.0 * AVG(pontos) / 3, 1)                        AS aproveitamento,
       ROUND(1.96 * 100.0 / 3 * STDDEV_SAMP(pontos) / SQRT(COUNT(*)), 1) AS aproveitamento_ic95,
       ROUND(AVG(pontos - pontos_esperados), 3)                 AS pae_jogo,
       ROUND(1.96 * STDDEV_SAMP(pontos - pontos_esperados) / SQRT(COUNT(*)), 3) AS pae_ic95
FROM v_jogo
WHERE passagem_id IS NOT NULL AND NOT interino
GROUP BY ALL ORDER BY faixa_valor, estrangeiro;

-- ---------------------------------------------------------------- títulos
CREATE OR REPLACE TABLE gold_titulo AS
SELECT f.competicao, f.edicao, f.data_decisao, c.nome AS clube, f.clube_id,
       t.nome AS tecnico, t.pais_nome, t.estrangeiro,
       f.rank_forca, ROUND(f.xpts_jogo, 3) AS xpts_jogo, f.posicao_final,
       f.rank_valor, ROUND(f.valor_elenco_eur / 1e6, 1) AS valor_elenco_mi,
       f.fonte
FROM fato_titulo f
JOIN dim_clube c USING (clube_id)
LEFT JOIN dim_tecnico t USING (tecnico_id)
ORDER BY f.data_decisao;

-- ---------------------------------------------------------------- por clube
CREATE OR REPLACE TABLE gold_clube AS
WITH j AS (
    SELECT clube_id,
           COUNT(DISTINCT temporada)                                                AS temporadas_serie_a,
           COUNT(*)                                                                 AS jogos,
           COUNT(DISTINCT tecnico_id) FILTER (WHERE NOT interino)                   AS tecnicos,
           COUNT(DISTINCT tecnico_id) FILTER (WHERE estrangeiro AND NOT interino)   AS tecnicos_estrangeiros,
           COUNT(DISTINCT passagem_id) FILTER (WHERE NOT interino)                  AS passagens,
           ROUND(100.0 * COUNT(*) FILTER (WHERE estrangeiro AND NOT interino) / COUNT(*), 1) AS pct_jogos_estrangeiros,
           ROUND(100.0 * SUM(pontos) FILTER (WHERE estrangeiro AND NOT interino)
                 / NULLIF(3 * COUNT(*) FILTER (WHERE estrangeiro AND NOT interino), 0), 1) AS aprov_estrangeiros,
           ROUND(100.0 * SUM(pontos) FILTER (WHERE NOT estrangeiro AND NOT interino)
                 / NULLIF(3 * COUNT(*) FILTER (WHERE NOT estrangeiro AND NOT interino), 0), 1) AS aprov_brasileiros,
           ROUND(AVG(pontos_esperados), 3)                                          AS xpts_jogo,
           ROUND(AVG(rank_forca), 1)                                                AS rank_forca_medio,
           ROUND(AVG(valor_elenco_eur) / 1e6, 1)                                    AS valor_elenco_mi,
           ROUND(AVG(rank_valor), 1)                                                AS rank_valor_medio
    FROM v_jogo GROUP BY clube_id
),
k AS (
    SELECT f.clube_id, COUNT(*) AS titulos,
           COUNT(*) FILTER (WHERE t.estrangeiro) AS titulos_estrangeiros
    FROM fato_titulo f LEFT JOIN dim_tecnico t USING (tecnico_id) GROUP BY f.clube_id
)
SELECT c.nome AS clube, c.clube_id, c.uf, j.*  EXCLUDE (clube_id),
       COALESCE(k.titulos, 0) AS titulos, COALESCE(k.titulos_estrangeiros, 0) AS titulos_estrangeiros
FROM j JOIN dim_clube c USING (clube_id) LEFT JOIN k USING (clube_id)
ORDER BY j.xpts_jogo DESC;

-- ---------------------------------------------------------------- fontes
CREATE OR REPLACE TABLE gold_fontes AS
SELECT * FROM (VALUES
    ('Partidas e odds de fechamento', 'football-data.co.uk (Brazil Serie A)', 'https://www.football-data.co.uk/brazil.php',
        (SELECT COUNT(*) FROM silver_partida)::VARCHAR || ' jogos, 2019-2026'),
    ('Trocas de técnico e nacionalidade', 'Wikipedia (EN), páginas das Séries A e B', 'https://en.wikipedia.org/wiki/2026_Campeonato_Brasileiro_S%C3%A9rie_A',
        (SELECT COUNT(*) FROM silver_troca)::VARCHAR || ' trocas, 2016-2026'),
    ('Técnico da súmula (conferência)', 'Brasileirao_Dataset (GitHub, adaoduque)', 'https://github.com/adaoduque/Brasileirao_Dataset',
        (SELECT COUNT(*) FROM silver_ficha)::VARCHAR || ' registros clube-jogo, 2019-2024'),
    ('Valor de mercado de cada jogador', 'Transfermarkt, elenco de cada clube por temporada', 'https://www.transfermarkt.com.br/campeonato-brasileiro-serie-a/startseite/wettbewerb/BRA1',
        (SELECT COUNT(*) FROM bronze_valor)::VARCHAR || ' jogadores-temporada, ' || (SELECT COUNT(*) FROM silver_valor_elenco)::VARCHAR || ' elencos'),
    ('Títulos de copa', 'Wikipedia (EN), páginas das finais', 'https://en.wikipedia.org/wiki/Copa_Libertadores',
        (SELECT COUNT(*) FROM seed_titulos)::VARCHAR || ' taças conferidas à mão')
) AS t(dado, fonte, url, volume);
