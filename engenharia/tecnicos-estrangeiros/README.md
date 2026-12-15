# Técnicos estrangeiros na Série A (2019–2026)

Pipeline do Projeto 2 do portfólio: gera `data/tecnicos_estrangeiros.json`, lido por `projetos/tecnicos-estrangeiros/`.
Metodologia e resultados: `docs/projeto-2.md`.

```bash
pip install -r requirements.txt
python -m pipeline              # baixa as fontes (bronze) e roda silver -> DW -> gold no DuckDB
python -m pipeline --offline    # só os snapshots versionados em data/snapshots/
pytest -q
```

| Pasta | O que tem |
|---|---|
| `pipeline/extract.py` | download das fontes com retentativa e manifesto; a Wikipedia vai a uma página a cada 3 s |
| `pipeline/wiki.py` | parser de wikitext (rowspan, bandeiras, links, notas de rodapé) |
| `pipeline/transfermarkt.py` | elencos de cada clube por temporada, com o valor de mercado de cada jogador |
| `pipeline/fotos.py` | fotos dos técnicos (só licença livre, Wikimedia Commons), recorte circular e créditos em `data/tecnicos_fotos.json` |
| `pipeline/transform.py` | carga da bronze no DuckDB, roda `sql/`, para se um teste falhar, exporta o JSON |
| `sql/01_silver.sql` … `04_qualidade.sql` | silver, modelo estrela, gold e testes |
| `data/seed/` | dados conferidos à mão, cada linha com fonte |
| `data/snapshots/` | as fontes como vieram (reprodutibilidade) |

O banco `data/tecnicos.duckdb` é gerado a cada execução e fica fora do git.

Os textos da página (títulos, explicações dos gráficos, vereditos) ficam em
`projetos/tecnicos-estrangeiros/textos.md` e podem ser editados sem mexer no código; as instruções estão no topo do arquivo.
