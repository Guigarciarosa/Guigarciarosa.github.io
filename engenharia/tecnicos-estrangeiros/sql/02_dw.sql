-- =====================================================================
-- DATA WAREHOUSE (modelo estrela)
--
--   dim_tecnico ─┐                      ┌─ dim_clube
--                ├── fato_passagem ─────┤
--   dim_temporada┘        │             └─ dim_competicao
--                         ├── fato_jogo     (1 linha por clube por jogo da Série A)
--                         └── fato_titulo   (1 linha por taça)
--
-- "Passagem" = um técnico num clube, da contratação até a saída. É a ponte entre as duas
-- perguntas: quanto tempo o técnico ficou (datas da Wikipedia) e o que ele fez (jogos e taças).
-- =====================================================================

CREATE OR REPLACE TABLE dim_clube AS
SELECT clube_id, nome, uf FROM seed_clubes;

CREATE OR REPLACE TABLE dim_tecnico AS
SELECT ROW_NUMBER() OVER (ORDER BY t.nome)  AS tecnico_id,
       t.tecnico_chave, t.nome, t.pais_codigo, p.pais_nome,
       t.pais_codigo <> 'BRA'                AS estrangeiro,
       t.ajuste_manual
FROM silver_tecnico t
JOIN seed_paises p USING (pais_codigo);

CREATE OR REPLACE TABLE dim_temporada AS
SELECT temporada, MIN(data) AS primeiro_jogo, MAX(data) AS ultimo_jogo, COUNT(*) AS jogos
FROM silver_partida GROUP BY temporada;

CREATE OR REPLACE TABLE dim_competicao AS
SELECT * FROM (VALUES
    ('Brasileirão',          'nacional',     1),
    ('Libertadores',         'continental',  2),
    ('Copa do Brasil',       'nacional',     3),
    ('Sul-Americana',        'continental',  4),
    ('Recopa',               'continental',  5),
    ('Supercopa do Brasil',  'nacional',     6)
) AS t(competicao, abrangencia, peso_ordem);

-- ---------------------------------------------------------------- fato_passagem
-- Cada troca abre a passagem de quem entra; a troca seguinte do mesmo clube fecha. A primeira
-- troca de cada clube também fecha a passagem de quem já estava lá (início desconhecido se for
-- anterior a 2016). Data de corte para passagens em aberto: 06/12/2026.
--
-- Cadeia quebrada: a troca seguinte diz que saiu OUTRA pessoa. Faltou uma troca no meio (a
-- Wikipedia de 2019 começa em maio e pula as trocas feitas durante os estaduais). A troca que
-- faltou é reconstruída com a súmula: o técnico que saiu na troca seguinte assume a partir do
-- primeiro jogo em que a súmula traz o nome dele. Essas datas ficam marcadas como aproximadas.
CREATE OR REPLACE TABLE fato_passagem AS
WITH aberturas AS (
    SELECT clube_id, seq, entra_chave AS tecnico_chave, entra_interino AS interino,
           data_entrada AS inicio,
           -- o jogo do dia da saída ainda é do técnico que saiu
           GREATEST(data_entrada, data_saida + INTERVAL 1 DAY)::DATE AS inicio_jogos
    FROM silver_troca
    UNION ALL
    SELECT clube_id, 0, sai_chave, sai_interino, NULL, DATE '1900-01-01'
    FROM silver_troca WHERE seq = 1
),
com_prox AS (
    SELECT a.*, prox.data_saida AS fim, prox.motivo AS motivo_saida,
           prox.sai_chave AS sai_chave_prox, prox.sai_nome AS sai_nome_prox, prox.sai_interino AS sai_interino_prox
    FROM aberturas a
    LEFT JOIN silver_troca prox ON prox.clube_id = a.clube_id AND prox.seq = a.seq + 1
),
reconstruidas AS (
    -- a passagem que faltou: começa no 1º jogo da súmula com o nome de quem saiu na troca seguinte
    SELECT c.clube_id, c.seq, c.sai_chave_prox AS tecnico_chave, c.sai_interino_prox AS interino,
           MIN(f.data) AS inicio_jogos, c.fim, c.motivo_saida
    FROM com_prox c
    JOIN silver_ficha f
      ON f.clube_id = c.clube_id AND f.data > c.inicio_jogos AND f.data <= c.fim
     AND (nome_bate(f.tecnico_ficha, c.sai_nome_prox)
          OR f.tecnico_ficha IN (SELECT tecnico_ficha FROM seed_apelidos_ficha s WHERE s.tecnico_chave = c.sai_chave_prox))
    WHERE c.sai_chave_prox <> c.tecnico_chave
    GROUP BY ALL
),
todas AS (
    SELECT c.clube_id, c.seq, 0 AS sub, c.tecnico_chave, c.interino, c.inicio, c.inicio_jogos,
           CASE WHEN r.inicio_jogos IS NOT NULL THEN (r.inicio_jogos - INTERVAL 1 DAY)::DATE ELSE c.fim END AS fim,
           CASE WHEN r.inicio_jogos IS NOT NULL THEN 'substituído (troca sem registro)' ELSE c.motivo_saida END AS motivo_saida,
           r.inicio_jogos IS NOT NULL                                              AS fim_aproximado,
           c.sai_chave_prox IS NOT NULL AND c.sai_chave_prox <> c.tecnico_chave
             AND r.inicio_jogos IS NULL                                            AS cadeia_quebrada
    FROM com_prox c
    LEFT JOIN reconstruidas r ON r.clube_id = c.clube_id AND r.seq = c.seq
    UNION ALL
    SELECT clube_id, seq, 1, tecnico_chave, interino, NULL, inicio_jogos, fim, motivo_saida, FALSE, FALSE
    FROM reconstruidas
)
SELECT ROW_NUMBER() OVER (ORDER BY t.clube_id, t.seq, t.sub)                  AS passagem_id,
       t.clube_id, d.tecnico_id, t.seq, t.interino,
       COALESCE(t.inicio, ic.inicio)                                           AS inicio,
       t.fim, t.inicio_jogos, t.motivo_saida,
       t.fim IS NULL                                                           AS em_aberto,
       -- duração só quando as duas pontas são confiáveis (ou a passagem está em aberto)
       CASE WHEN COALESCE(t.inicio, ic.inicio) IS NOT NULL AND NOT t.fim_aproximado AND NOT t.cadeia_quebrada
            THEN DATEDIFF('day', COALESCE(t.inicio, ic.inicio), COALESCE(t.fim, DATE '2026-12-06')) END AS dias,
       COALESCE(t.inicio, ic.inicio) IS NULL AND t.inicio_jogos > DATE '1900-01-01' AS inicio_aproximado,
       t.fim_aproximado, t.cadeia_quebrada,
       ic.fonte                                                                AS fonte_inicio
FROM todas t
JOIN dim_tecnico d ON d.tecnico_chave = t.tecnico_chave
-- datas de contratação conferidas à mão para as passagens que a súmula reconstruiu
LEFT JOIN seed_inicios_conferidos ic ON ic.clube_id = t.clube_id AND ic.tecnico_chave = t.tecnico_chave
                                     AND t.inicio IS NULL AND t.sub = 1;

-- ---------------------------------------------------------------- fato_jogo
-- ASOF JOIN: para cada jogo, a passagem mais recente do clube que começou até a data do jogo.
-- Se essa passagem já tinha terminado (vácuo entre a saída e a chegada), o jogo fica sem técnico
-- registrado, que é o que de fato aconteceu: um interino da casa dirigiu o time.
CREATE OR REPLACE TABLE fato_jogo AS
SELECT j.partida_id, j.temporada, j.data, j.clube_id, j.adversario_id, j.mandante,
       CASE WHEN p.fim IS NULL OR j.data <= p.fim THEN p.passagem_id END AS passagem_id,
       j.gols_pro, j.gols_contra,
       CASE WHEN j.gols_pro > j.gols_contra THEN 3 WHEN j.gols_pro = j.gols_contra THEN 1 ELSE 0 END AS pontos,
       j.p_vitoria, j.p_empate, j.p_derrota,
       3 * j.p_vitoria + j.p_empate                                  AS pontos_esperados,
       j.fonte_odds
FROM silver_jogo_clube j
ASOF LEFT JOIN fato_passagem p
     ON p.clube_id = j.clube_id AND j.data >= p.inicio_jogos;

-- ---------------------------------------------------------------- força do elenco
-- Pontos por jogo que o mercado esperava do clube na temporada (média das odds de fechamento).
-- É a régua de "quem tinha o melhor time": junta elenco, folha, mando e momento num número só.
CREATE OR REPLACE TABLE dim_forca_temporada AS
WITH jogos AS (
    SELECT temporada, clube_id,
           AVG(pontos_esperados)                                    AS xpts_jogo,
           SUM(pontos)                                              AS pontos,
           COUNT(*)                                                 AS jogos,
           SUM(CASE WHEN pontos = 3 THEN 1 ELSE 0 END)              AS vitorias,
           SUM(gols_pro - gols_contra)                              AS saldo
    FROM fato_jogo
    GROUP BY temporada, clube_id
)
SELECT j.temporada, j.clube_id, j.xpts_jogo, j.pontos, j.jogos,
       v.valor_elenco_eur, v.valor_top18_eur, v.jogadores,
       RANK() OVER (PARTITION BY j.temporada ORDER BY j.xpts_jogo DESC)                  AS rank_forca,
       -- régua 2: valor de mercado do elenco (Transfermarkt) no ano
       RANK() OVER (PARTITION BY j.temporada ORDER BY v.valor_elenco_eur DESC NULLS LAST) AS rank_valor,
       RANK() OVER (PARTITION BY j.temporada ORDER BY j.pontos DESC, j.vitorias DESC, j.saldo DESC) AS posicao_final
FROM jogos j
LEFT JOIN silver_valor_elenco v USING (temporada, clube_id);

-- ---------------------------------------------------------------- fato_titulo
-- Brasileirão: campeão = 1º colocado calculado dos próprios jogos; data = último jogo do campeão.
-- Copas: seed com a data da partida decisiva. O técnico vem da passagem ativa naquela data.
CREATE OR REPLACE TABLE fato_titulo AS
WITH taca AS (
    SELECT 'Brasileirão' AS competicao, f.temporada AS edicao,
           (SELECT MAX(data) FROM fato_jogo j WHERE j.temporada = f.temporada AND j.clube_id = f.clube_id) AS data_decisao,
           f.clube_id, f.temporada AS temporada_forca, NULL AS tecnico_conferido,
           'https://en.wikipedia.org/wiki/' || f.temporada || '_Campeonato_Brasileiro_S%C3%A9rie_A' AS fonte
    FROM dim_forca_temporada f WHERE f.posicao_final = 1
    UNION ALL
    SELECT competicao, edicao, data_decisao, clube_id,
           -- copa decidida no começo do ano seguinte (temporada 2020 da pandemia) usa a força da edição
           edicao, tecnico_conferido, fonte
    FROM seed_titulos
)
SELECT ROW_NUMBER() OVER (ORDER BY t.data_decisao) AS titulo_id,
       t.competicao, t.edicao, t.data_decisao, t.clube_id,
       p.passagem_id, p.tecnico_id,
       f.rank_forca, f.xpts_jogo, f.posicao_final,
       f.rank_valor, f.valor_elenco_eur,
       t.tecnico_conferido, t.fonte
FROM taca t
LEFT JOIN fato_passagem p
       ON p.clube_id = t.clube_id
      AND t.data_decisao >= p.inicio_jogos
      AND (p.fim IS NULL OR t.data_decisao <= p.fim)
LEFT JOIN dim_forca_temporada f
       ON f.clube_id = t.clube_id AND f.temporada = t.temporada_forca;
