"""pytest -q  (roda o pipeline offline num banco temporário e confere parser, DW e gold)"""
import json
import re
from pathlib import Path

import duckdb
import pytest

from pipeline import transfermarkt, transform, wiki

TABELA = """
=== Managerial changes ===
{| class="wikitable sortable"
|-
!Team
!Outgoing manager
!Manner of departure
!Date of vacancy
!Position in table
!Incoming manager
!Date of appointment
|-
|rowspan=2|Flamengo
|{{flagicon|BRA}} [[Abel Braga]]
|Resigned
|29 May
|6th
|{{flagicon|BRA}} [[Marcelo Salles]] (caretaker)
|29 May
|-
|{{flagicon|BRA}} [[Marcelo Salles]]
|End of caretaker tenure
|1 June
|4th
|{{flagicon|POR}} [[Jorge Jesus]]{{efn|[[Marcão]] was the caretaker in round 4.}}
|1 June
|}
"""


def test_parser_rowspan_bandeira_e_nota():
    regs = wiki.trocas(TABELA, 2019, "A")
    assert [r["clube_wiki"] for r in regs] == ["Flamengo", "Flamengo"]      # rowspan expandido
    assert regs[0]["entra_interino"] is True
    assert regs[1]["entra_chave"] == "Jorge Jesus" and regs[1]["entra_pais"] == "POR"
    assert regs[1]["entra_interino"] is False                               # a nota não vira interino
    assert str(regs[1]["data_entrada"]) == "2019-06-01"                     # data sem ano = temporada


def test_valor_de_mercado_do_transfermarkt():
    assert transfermarkt.valor_euros("€4,50mi") == 4_500_000
    assert transfermarkt.valor_euros("€750mil") == 750_000          # "mil" antes de "mi"
    assert transfermarkt.valor_euros("<a>€18.00mi</a>") == 18_000_000
    assert transfermarkt.valor_euros("-") is None


def test_data_de_pre_temporada_e_do_ano_anterior():
    assert str(wiki.data_br("3 December", 2022, pre_temporada=True)) == "2021-12-03"
    assert str(wiki.data_br("3 January", 2022, pre_temporada=True)) == "2022-01-03"


@pytest.fixture(scope="module")
def con(tmp_path_factory):
    c = duckdb.connect(str(tmp_path_factory.mktemp("db") / "t.duckdb"))
    transform.carregar_bronze(c)
    for nome in ["01_silver.sql", "02_dw.sql", "03_gold.sql", "04_qualidade.sql"]:
        transform.rodar_sql(c, nome)
    return c


def test_todos_os_testes_de_qualidade_passam(con):
    falhas = con.execute("SELECT teste, valor FROM gold_qualidade WHERE NOT ok").fetchall()
    assert falhas == []


def test_campeoes_conferidos(con):
    tecnico = dict(con.execute(
        "SELECT competicao || ' ' || edicao, tecnico FROM gold_titulo").fetchall())
    assert tecnico["Libertadores 2019"] == "Jorge Jesus"
    assert tecnico["Brasileirão 2020"] == "Rogério Ceni"
    assert tecnico["Brasileirão 2024"] == "Artur Jorge"
    assert tecnico["Sul-Americana 2021"] == "Alberto Valentim"
    assert tecnico["Copa do Brasil 2026"] == "Abel Ferreira"       # 2x1 no Grêmio, 06/12/2026


def test_valor_do_elenco(con):
    # elenco do Flamengo 2019 conferido na página do Transfermarkt: 48 jogadores, € 118,15 mi
    jog, valor = con.execute(
        "SELECT jogadores, valor_elenco_eur FROM silver_valor_elenco WHERE temporada = 2019 AND clube_id = 'FLA'").fetchone()
    assert jog == 48 and round(valor / 1e6, 2) == 118.15


def test_mesmo_tecnico_com_e_sem_acento(con):
    # a Wikipedia escreve "Vagner" e "Vágner" Mancini; tem de ser um técnico só
    nomes = [n for (n,) in con.execute("SELECT nome FROM dim_tecnico WHERE nome ILIKE '%mancini%'").fetchall()]
    assert len(nomes) == 1


def test_textos_da_pagina_tem_todas_as_chaves():
    pagina = Path(__file__).resolve().parents[3] / "projetos" / "tecnicos-estrangeiros"
    md = re.sub(r"<!--.*?-->", "", (pagina / "textos.md").read_text(encoding="utf-8"), flags=re.S)
    chaves = set(re.findall(r"^## (\S+)", md, flags=re.M))
    html = re.sub(r"<!--.*?-->", "", (pagina / "index.html").read_text(encoding="utf-8"), flags=re.S)
    usadas = set(re.findall(r'data-t="([^"]+)"', html))
    usadas |= set(re.findall(r'\bt\("([^"]+)"\s*[,)]', (pagina / "dashboard.js").read_text(encoding="utf-8")))   # chaves literais
    usadas |= {f"veredito{n}.{c}" for n in (1, 2, 3) for c in ("pergunta", "selo", "valor", "texto")}
    usadas |= {f"grafico.{g}.{r}" for g in ("faixa.titulo", "faixa.sub", "titulos.sub", "titulos.eixo") for r in ("valor", "odds")}
    assert usadas - chaves == set()


def test_nacionalidade(con):
    pais = dict(con.execute("SELECT nome, pais_codigo FROM dim_tecnico").fetchall())
    assert pais["Abel Ferreira"] == "POR"
    assert pais["Juan Pablo Vojvoda"] == "ARG"
    assert pais["Wagner Lopes"] == "BRA"          # ajuste manual: nascido em Franca (SP)
    assert pais["Dorival Júnior"] == "BRA"


def test_pontos_esperados_batem_com_pontos_no_agregado(con):
    # num campeonato inteiro, os pontos das odds e os pontos reais têm de ficar próximos (mercado calibrado)
    reais, esperados = con.execute("SELECT SUM(pontos), SUM(pontos_esperados) FROM fato_jogo").fetchone()
    assert abs(reais - esperados) / reais < 0.03


def test_json_do_site(con, tmp_path, monkeypatch):
    monkeypatch.setattr(transform, "SITE_JSON", tmp_path / "x.json")
    saida = transform.exportar(con)
    assert {r["grupo"] for r in saida["resumo"]} == {"Estrangeiros", "Brasileiros"}
    assert len(saida["temporada"]) == 8
    json.loads((tmp_path / "x.json").read_text())
