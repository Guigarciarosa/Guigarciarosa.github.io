"""Bronze -> silver -> DW -> gold no DuckDB, testes de qualidade e o JSON que o site lê.

Uso:
    python -m pipeline.transform
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path

import duckdb
import pandas as pd

from . import wiki

ROOT = Path(__file__).resolve().parents[1]
SNAP = ROOT / "data" / "snapshots"
SEED = ROOT / "data" / "seed"
SQL = ROOT / "sql"
DB = ROOT / "data" / "tecnicos.duckdb"
SITE_JSON = ROOT.parents[1] / "data" / "tecnicos_estrangeiros.json"


def carregar_bronze(con: duckdb.DuckDBPyConnection) -> None:
    trocas, elenco = [], []
    for f in sorted((SNAP / "wikipedia").glob("serie_*.wikitext")):
        _, div, ano = f.stem.split("_")
        texto = f.read_text(encoding="utf-8")
        trocas += wiki.trocas(texto, int(ano), div.upper())
        elenco += wiki.elenco(texto, int(ano), div.upper())
    df_trocas, df_elenco = pd.DataFrame(trocas), pd.DataFrame(elenco)
    con.execute("CREATE OR REPLACE TABLE bronze_troca AS SELECT * FROM df_trocas")
    con.execute("CREATE OR REPLACE TABLE bronze_elenco AS SELECT * FROM df_elenco")
    con.execute(f"""CREATE OR REPLACE TABLE bronze_partida AS
                    SELECT * FROM read_csv('{SNAP / "football_data_bra.csv"}', all_varchar = true, header = true)""")
    con.execute(f"""CREATE OR REPLACE TABLE bronze_ficha AS
                    SELECT * FROM read_csv('{SNAP / "brasileirao_dataset_full.csv"}', all_varchar = true, header = true)""")
    con.execute(f"""CREATE OR REPLACE TABLE bronze_valor AS
                    SELECT * FROM read_csv('{SNAP / "transfermarkt_elencos.csv"}', all_varchar = true, header = true)""")
    for seed in SEED.glob("*.csv"):
        con.execute(f"CREATE OR REPLACE TABLE seed_{seed.stem} AS SELECT * FROM read_csv('{seed}', header = true)")


def rodar_sql(con: duckdb.DuckDBPyConnection, nome: str) -> None:
    con.execute((SQL / nome).read_text(encoding="utf-8"))


def _linhas(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict]:
    df = con.execute(sql).df()
    for c in df.columns:
        if pd.api.types.is_datetime64_any_dtype(df[c]):
            df[c] = df[c].dt.strftime("%Y-%m-%d")
    return json.loads(df.to_json(orient="records", force_ascii=False, double_precision=4))


def exportar(con: duckdb.DuckDBPyConnection) -> dict:
    saida = {
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "data_corte": "2026-12-06",
        "motor": "duckdb",
    }
    for tabela in ["gold_resumo", "gold_temporada", "gold_tecnico", "gold_passagem", "gold_titulo",
                   "gold_clube", "gold_duracao", "gold_forca_vs_resultado", "gold_valor_vs_resultado", "gold_qualidade", "gold_fontes"]:
        saida[tabela.removeprefix("gold_")] = _linhas(con, f"SELECT * FROM {tabela}")
    SITE_JSON.write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return saida


def run() -> dict:
    con = duckdb.connect(str(DB))
    carregar_bronze(con)
    for nome in ["01_silver.sql", "02_dw.sql", "03_gold.sql", "04_qualidade.sql"]:
        rodar_sql(con, nome)
    falhas = con.execute("SELECT teste, valor, esperado FROM gold_qualidade WHERE NOT ok").fetchall()
    if falhas:
        raise SystemExit("Testes de qualidade falharam:\n" + "\n".join(f"  - {t}: {v} (esperado {e})" for t, v, e in falhas))
    saida = exportar(con)
    con.close()
    print(f"ok: {SITE_JSON.relative_to(ROOT.parents[1])} ({SITE_JSON.stat().st_size // 1024} KB)")
    return saida


if __name__ == "__main__":
    run()
