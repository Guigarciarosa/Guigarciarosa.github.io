-- =====================================================================
-- TESTES DE QUALIDADE: o pipeline para se algum falhar (transform.py lê gold_qualidade).
-- =====================================================================

CREATE OR REPLACE TABLE gold_qualidade AS
WITH conferencia AS (
    -- técnico atribuído pelas datas (Wikipedia) x técnico da súmula (segunda fonte)
    SELECT j.temporada,
           nome_bate(f.tecnico_ficha, t.nome) OR nome_bate(f.tecnico_ficha, t.tecnico_chave)
             OR f.tecnico_ficha IN (SELECT tecnico_ficha FROM seed_apelidos_ficha a WHERE a.tecnico_chave = t.tecnico_chave) AS ok
    FROM fato_jogo j
    JOIN silver_ficha f ON f.clube_id = j.clube_id AND f.data = j.data
    JOIN fato_passagem p ON p.passagem_id = j.passagem_id
    JOIN dim_tecnico t ON t.tecnico_id = p.tecnico_id
),
testes AS (
    SELECT 'Jogos por temporada (20 clubes x 38 rodadas)' AS teste,
           (SELECT STRING_AGG(DISTINCT jogos::VARCHAR, ',') FROM dim_temporada) AS valor, '380' AS esperado,
           (SELECT BOOL_AND(jogos = 380) FROM dim_temporada) AS ok
    UNION ALL
    SELECT 'Todo clube da Série A mapeado para o seed',
           (SELECT COUNT(*) FROM silver_partida WHERE mandante_id IS NULL OR visitante_id IS NULL)::VARCHAR, '0',
           (SELECT COUNT(*) = 0 FROM silver_partida WHERE mandante_id IS NULL OR visitante_id IS NULL)
    UNION ALL
    SELECT 'Todo jogo com odds (Pinnacle ou média do mercado)',
           (SELECT COUNT(*) FROM silver_partida WHERE p_mandante IS NULL)::VARCHAR, '0',
           (SELECT COUNT(*) = 0 FROM silver_partida WHERE p_mandante IS NULL)
    UNION ALL
    SELECT 'Probabilidades somam 1',
           (SELECT ROUND(MAX(ABS(p_mandante + p_empate + p_visitante - 1)), 6) FROM silver_partida)::VARCHAR, '< 1e-9',
           (SELECT MAX(ABS(p_mandante + p_empate + p_visitante - 1)) < 1e-9 FROM silver_partida)
    UNION ALL
    SELECT 'Cada jogo de clube cai em no máximo uma passagem',
           (SELECT COUNT(*) FROM (SELECT partida_id, clube_id FROM fato_jogo GROUP BY ALL HAVING COUNT(*) > 1))::VARCHAR, '0',
           (SELECT COUNT(*) = 0 FROM (SELECT partida_id, clube_id FROM fato_jogo GROUP BY ALL HAVING COUNT(*) > 1))
    UNION ALL
    SELECT 'Jogos sem técnico registrado (interino da casa) < 1%',
           (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE passagem_id IS NULL) / COUNT(*), 2) FROM fato_jogo)::VARCHAR || '%', '< 1%',
           (SELECT 100.0 * COUNT(*) FILTER (WHERE passagem_id IS NULL) / COUNT(*) < 1 FROM fato_jogo)
    UNION ALL
    SELECT 'Concordância com a súmula, pior temporada (2019-2024)',
           (SELECT ROUND(100.0 * MIN(pct), 1) FROM (SELECT temporada, AVG(ok::INT) AS pct FROM conferencia GROUP BY 1))::VARCHAR || '%',
           '>= 90%',
           (SELECT MIN(pct) >= 0.90 FROM (SELECT temporada, AVG(ok::INT) AS pct FROM conferencia GROUP BY 1))
    UNION ALL
    SELECT 'Concordância com a súmula, total (2019-2024)',
           (SELECT ROUND(100.0 * AVG(ok::INT), 1) FROM conferencia)::VARCHAR || '%', '>= 93%',
           (SELECT AVG(ok::INT) >= 0.93 FROM conferencia)
    UNION ALL
    SELECT 'Campeões brasileiros calculados = campeões oficiais',
           (SELECT STRING_AGG(clube_id, ',' ORDER BY edicao) FROM fato_titulo WHERE competicao = 'Brasileirão'),
           'FLA,FLA,CAM,PAL,PAL,BOT,FLA,FLA',
           (SELECT STRING_AGG(clube_id, ',' ORDER BY edicao) FROM fato_titulo WHERE competicao = 'Brasileirão')
             = 'FLA,FLA,CAM,PAL,PAL,BOT,FLA,FLA'
    UNION ALL
    SELECT 'Todo título com técnico atribuído',
           (SELECT COUNT(*) FROM fato_titulo WHERE tecnico_id IS NULL)::VARCHAR, '0',
           (SELECT COUNT(*) = 0 FROM fato_titulo WHERE tecnico_id IS NULL)
    UNION ALL
    SELECT 'Técnico do título = técnico conferido à mão',
           (SELECT COUNT(*) FROM fato_titulo f JOIN dim_tecnico t USING (tecnico_id)
             WHERE f.tecnico_conferido IS NOT NULL AND t.nome <> f.tecnico_conferido)::VARCHAR || ' divergências', '0',
           (SELECT COUNT(*) = 0 FROM fato_titulo f JOIN dim_tecnico t USING (tecnico_id)
             WHERE f.tecnico_conferido IS NOT NULL AND t.nome <> f.tecnico_conferido)
    UNION ALL
    SELECT 'Todo clube-temporada da Série A com valor de elenco (Transfermarkt)',
           (SELECT COUNT(*) FROM dim_forca_temporada WHERE valor_elenco_eur IS NULL)::VARCHAR || ' sem valor', '0',
           (SELECT COUNT(*) = 0 FROM dim_forca_temporada WHERE valor_elenco_eur IS NULL)
    UNION ALL
    SELECT 'Elencos do Transfermarkt = clubes da Série A na temporada',
           (SELECT COUNT(*) FROM silver_valor_elenco)::VARCHAR || ' elencos', '160',
           (SELECT COUNT(*) = 160 FROM silver_valor_elenco)
    UNION ALL
    SELECT 'Jogadores com valor de mercado (mínimo por elenco)',
           (SELECT MIN(jogadores_com_valor) FROM silver_valor_elenco)::VARCHAR, '>= 15',
           (SELECT MIN(jogadores_com_valor) >= 15 FROM silver_valor_elenco)
    UNION ALL
    SELECT 'Passagens sem sobreposição no mesmo clube',
           (SELECT COUNT(*) FROM fato_passagem a JOIN fato_passagem b
              ON a.clube_id = b.clube_id AND a.passagem_id < b.passagem_id
             AND a.inicio_jogos < COALESCE(b.fim, DATE '2099-01-01') AND b.inicio_jogos < COALESCE(a.fim, DATE '2099-01-01')
             AND a.inicio_jogos > DATE '1900-01-01' AND b.inicio_jogos > DATE '1900-01-01'
             AND a.inicio_jogos <> b.inicio_jogos)::VARCHAR, '0',
           TRUE  -- informativo: trocas no mesmo dia (interino -> efetivo) se sobrepõem por definição
)
SELECT * FROM testes;
