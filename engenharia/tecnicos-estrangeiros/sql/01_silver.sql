-- =====================================================================
-- CAMADA SILVER: limpa, tipa e põe tudo na mesma chave de clube.
-- Entradas (bronze, gravadas pelo Python):
--   bronze_partida      football-data.co.uk, Série A 2012-2026, placar + odds de fechamento
--   bronze_ficha        Brasileirao_Dataset (GitHub), Série A 2019-2024, com o técnico da súmula
--   bronze_troca        Wikipedia, tabelas "Managerial changes" das Séries A e B, 2016-2026
--   bronze_elenco       Wikipedia, tabela "Personnel and kits" (técnico no fim da temporada)
--   bronze_valor        Transfermarkt, valor de mercado de cada jogador de cada elenco, 2019-2026
--   seed_*              clubes, países, títulos e ajustes conferidos à mão
-- =====================================================================

-- Clube: um nome da Wikipedia -> clube_id (a Wikipedia escreve "Vasco" e "Vasco da Gama")
CREATE OR REPLACE TABLE silver_clube_alias AS
SELECT clube_id, TRIM(UNNEST(STRING_SPLIT(nomes_wikipedia, '|'))) AS nome_wiki
FROM seed_clubes;

CREATE OR REPLACE TABLE silver_pais_alias AS
SELECT pais_codigo, pais_nome, TRIM(UNNEST(STRING_SPLIT(codigos_wikipedia, '|'))) AS codigo_wiki
FROM seed_paises;

-- ---------------------------------------------------------------- partidas
-- Um jogo por linha. Odds: Pinnacle no fechamento (o mercado mais eficiente); se faltar, a média
-- do mercado; se faltar também, Bet365. A margem da casa sai normalizando as três probabilidades.
CREATE OR REPLACE TABLE silver_partida AS
WITH base AS (
    SELECT CAST(Season AS INTEGER)                                 AS temporada,
           STRPTIME(Date, '%d/%m/%Y')::DATE                        AS data,
           mh.clube_id                                             AS mandante_id,
           mv.clube_id                                             AS visitante_id,
           CAST(HG AS INTEGER)                                     AS gols_mandante,
           CAST(AG AS INTEGER)                                     AS gols_visitante,
           COALESCE(TRY_CAST(PSCH AS DOUBLE), TRY_CAST(AvgCH AS DOUBLE), TRY_CAST(B365CH AS DOUBLE)) AS odd_m,
           COALESCE(TRY_CAST(PSCD AS DOUBLE), TRY_CAST(AvgCD AS DOUBLE), TRY_CAST(B365CD AS DOUBLE)) AS odd_e,
           COALESCE(TRY_CAST(PSCA AS DOUBLE), TRY_CAST(AvgCA AS DOUBLE), TRY_CAST(B365CA AS DOUBLE)) AS odd_v,
           CASE WHEN TRY_CAST(PSCH AS DOUBLE) IS NOT NULL THEN 'pinnacle'
                WHEN TRY_CAST(AvgCH AS DOUBLE) IS NOT NULL THEN 'media_mercado'
                WHEN TRY_CAST(B365CH AS DOUBLE) IS NOT NULL THEN 'bet365' END AS fonte_odds
    FROM bronze_partida b
    LEFT JOIN seed_clubes mh ON mh.nome_football_data = b.Home
    LEFT JOIN seed_clubes mv ON mv.nome_football_data = b.Away
    WHERE CAST(Season AS INTEGER) >= 2019
)
SELECT ROW_NUMBER() OVER (ORDER BY data, mandante_id)               AS partida_id,
       *,
       (1 / odd_m) / (1 / odd_m + 1 / odd_e + 1 / odd_v)            AS p_mandante,
       (1 / odd_e) / (1 / odd_m + 1 / odd_e + 1 / odd_v)            AS p_empate,
       (1 / odd_v) / (1 / odd_m + 1 / odd_e + 1 / odd_v)            AS p_visitante
FROM base;

-- Uma linha por clube por jogo: é o grão que liga partida, técnico e força do elenco.
CREATE OR REPLACE TABLE silver_jogo_clube AS
SELECT partida_id, temporada, data, mandante_id AS clube_id, visitante_id AS adversario_id, TRUE AS mandante,
       gols_mandante AS gols_pro, gols_visitante AS gols_contra,
       p_mandante AS p_vitoria, p_empate, p_visitante AS p_derrota, fonte_odds
FROM silver_partida
UNION ALL
SELECT partida_id, temporada, data, visitante_id, mandante_id, FALSE,
       gols_visitante, gols_mandante, p_visitante, p_empate, p_mandante, fonte_odds
FROM silver_partida;

-- ---------------------------------------------------------------- identidade do técnico
-- A mesma pessoa aparece com links diferentes ("Tiago Nunes" e "Tiago Retzlaff Nunes", ou o link
-- para o jogador homônimo). O nome exibido decide: cada (link, nome) vai para o link mais usado
-- com aquele nome.
CREATE OR REPLACE TABLE silver_chave_canonica AS
WITH ap AS (
    SELECT sai_chave AS chave, sai_nome AS nome FROM bronze_troca
    UNION ALL SELECT entra_chave, entra_nome FROM bronze_troca
    UNION ALL SELECT tecnico_chave, tecnico_nome FROM bronze_elenco
),
-- o nome é comparado sem acento nem caixa: "Vagner Mancini" e "Vágner Mancini" são a mesma pessoa
freq AS (SELECT lower(strip_accents(nome)) AS nome_norm, chave, COUNT(*) AS n FROM ap GROUP BY ALL),
top AS (
    SELECT nome_norm, chave AS chave_canonica FROM freq
    QUALIFY ROW_NUMBER() OVER (PARTITION BY nome_norm ORDER BY n DESC, LENGTH(chave)) = 1
)
SELECT DISTINCT a.chave, a.nome, t.chave_canonica
FROM ap a JOIN top t ON t.nome_norm = lower(strip_accents(a.nome));

-- Comparação de nomes entre fontes: tokens com 3+ letras, sem acento, sem "de/da/júnior/filho".
-- "J. Pinheiro de Jesus" (súmula) e "Jorge Jesus" (Wikipedia) dividem o token "jesus".
CREATE OR REPLACE MACRO tokens_nome(s) AS
    list_filter(string_split(regexp_replace(lower(strip_accents(COALESCE(s, ''))), '[^a-z ]', ' ', 'g'), ' '),
                t -> length(t) > 2 AND t NOT IN ('des', 'das', 'dos', 'junior', 'filho', 'neto', 'jr'));
CREATE OR REPLACE MACRO nome_bate(a, b) AS len(list_intersect(tokens_nome(a), tokens_nome(b))) > 0;

-- ---------------------------------------------------------------- trocas de técnico
-- A mesma troca aparece em duas páginas quando acontece entre temporadas (fim da B de um ano e
-- pré-temporada da A do outro). Fica a primeira; repetição = mesmo clube e técnico em até 20 dias.
CREATE OR REPLACE TABLE silver_troca AS
WITH mapeado AS (
    SELECT a.clube_id, t.* REPLACE (cs.chave_canonica AS sai_chave, ce.chave_canonica AS entra_chave)
    FROM bronze_troca t
    JOIN silver_clube_alias a ON a.nome_wiki = t.clube_wiki
    JOIN silver_chave_canonica cs ON cs.chave = t.sai_chave AND cs.nome = t.sai_nome
    JOIN silver_chave_canonica ce ON ce.chave = t.entra_chave AND ce.nome = t.entra_nome
    WHERE t.data_saida IS NOT NULL
),
marcado AS (
    SELECT *,
           LAG(data_entrada) OVER (PARTITION BY clube_id, entra_chave ORDER BY data_entrada, data_saida) AS entrada_anterior
    FROM mapeado
)
SELECT ROW_NUMBER() OVER (PARTITION BY clube_id ORDER BY data_saida, COALESCE(data_entrada, data_saida)) AS seq,
       clube_id, temporada, divisao, sai_nome, sai_chave, sai_interino, motivo, data_saida, posicao,
       entra_nome, entra_chave, entra_interino, COALESCE(data_entrada, data_saida) AS data_entrada
FROM marcado
WHERE entrada_anterior IS NULL OR DATEDIFF('day', entrada_anterior, data_entrada) > 20;

-- Nacionalidade: a bandeira mais frequente do técnico em todas as tabelas; sem bandeira = brasileiro
-- (conferido: os 18 casos sem bandeira são técnicos brasileiros); seed_ajustes tem a palavra final.
CREATE OR REPLACE TABLE silver_tecnico AS
WITH brutas AS (
    SELECT sai_chave AS chave, sai_nome AS nome, sai_pais AS pais FROM bronze_troca
    UNION ALL SELECT entra_chave, entra_nome, entra_pais FROM bronze_troca
    UNION ALL SELECT tecnico_chave, tecnico_nome, tecnico_pais FROM bronze_elenco
),
aparicoes AS (
    SELECT c.chave_canonica AS chave, b.nome, b.pais
    FROM brutas b JOIN silver_chave_canonica c ON c.chave = b.chave AND c.nome = b.nome
),
pais_freq AS (
    SELECT chave, pa.pais_codigo, COUNT(*) AS n
    FROM aparicoes a JOIN silver_pais_alias pa ON pa.codigo_wiki = a.pais
    GROUP BY ALL
),
nome_freq AS (
    SELECT chave, nome, COUNT(*) AS n FROM aparicoes GROUP BY ALL
)
SELECT c.chave                                                                 AS tecnico_chave,
       (SELECT nome FROM nome_freq n WHERE n.chave = c.chave ORDER BY n DESC, LENGTH(nome) LIMIT 1) AS nome,
       COALESCE(aj.pais_codigo,
                (SELECT pais_codigo FROM pais_freq p WHERE p.chave = c.chave ORDER BY n DESC LIMIT 1),
                'BRA')                                                         AS pais_codigo,
       aj.motivo                                                               AS ajuste_manual
FROM (SELECT DISTINCT chave FROM aparicoes WHERE chave IS NOT NULL AND chave <> '') c
LEFT JOIN seed_ajustes_tecnicos aj ON aj.tecnico_chave = c.chave;

-- ---------------------------------------------------------------- ficha (segunda fonte)
-- Técnico anotado na súmula, para conferir a atribuição jogo -> técnico feita pelas datas.
CREATE OR REPLACE TABLE silver_ficha AS
SELECT STRPTIME(f.data, '%d/%m/%Y')::DATE AS data, c.clube_id, f.tecnico_mandante AS tecnico_ficha
FROM bronze_ficha f JOIN seed_clubes c ON c.nome_ficha = f.mandante
WHERE CAST(RIGHT(f.data, 4) AS INTEGER) >= 2019
UNION ALL
SELECT STRPTIME(f.data, '%d/%m/%Y')::DATE, c.clube_id, f.tecnico_visitante
FROM bronze_ficha f JOIN seed_clubes c ON c.nome_ficha = f.visitante
WHERE CAST(RIGHT(f.data, 4) AS INTEGER) >= 2019;

-- ---------------------------------------------------------------- valor do elenco (Transfermarkt)
-- Valor do elenco no ano = soma do valor de mercado de cada jogador do elenco daquela temporada,
-- com o valor da época. "top 18" = os 18 mais valiosos (time titular + banco), menos sensível a
-- base e a quem saiu no meio do ano.
CREATE OR REPLACE TABLE silver_valor_elenco AS
WITH j AS (
    SELECT CAST(b.temporada AS INTEGER) AS temporada, c.clube_id, b.jogador_id,
           TRY_CAST(b.valor_eur AS DOUBLE) AS valor_eur,
           ROW_NUMBER() OVER (PARTITION BY b.temporada, c.clube_id ORDER BY TRY_CAST(b.valor_eur AS DOUBLE) DESC NULLS LAST) AS ordem
    FROM bronze_valor b
    JOIN seed_clubes c ON c.transfermarkt_id = CAST(b.clube_tm_id AS INTEGER)
)
SELECT temporada, clube_id,
       COUNT(*)                                          AS jogadores,
       COUNT(valor_eur)                                  AS jogadores_com_valor,
       SUM(valor_eur)                                    AS valor_elenco_eur,
       SUM(valor_eur) FILTER (WHERE ordem <= 18)         AS valor_top18_eur,
       MAX(valor_eur)                                    AS jogador_mais_caro_eur
FROM j
GROUP BY temporada, clube_id;
