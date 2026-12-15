"""python -m pipeline [--offline]

Atualiza os snapshots (bronze, incluindo os elencos do Transfermarkt), roda silver -> DW -> gold no DuckDB
com os testes de qualidade e atualiza as fotos dos técnicos.
--offline pula o download e usa os snapshots versionados (é o que reproduz o site exatamente).
"""
import argparse

from . import extract, fotos, transfermarkt, transform

ap = argparse.ArgumentParser()
ap.add_argument("--offline", action="store_true", help="não baixa nada; usa data/snapshots/")
a = ap.parse_args()

if not a.offline:
    extract.run()
    try:
        transfermarkt.run()      # ~160 páginas com pausa de 4 s; o HTML fica em data/cache/
    except RuntimeError as e:
        print(f"! Transfermarkt indisponível ({e}); mantido o snapshot data/snapshots/transfermarkt_elencos.csv")
transform.run()
if not a.offline:
    try:
        fotos.run()              # fotos livres da Wikimedia; só baixa as que mudaram
    except Exception as e:       # noqa: BLE001  foto é enfeite: falha aqui não derruba o pipeline
        print(f"! fotos não atualizadas ({e}); mantido data/tecnicos_fotos.json")
