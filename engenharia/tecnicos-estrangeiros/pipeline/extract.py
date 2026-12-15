"""Camada BRONZE: baixa as fontes e grava como vieram em data/snapshots/, mais um manifesto.

Se a rede falhar, o snapshot já versionado continua valendo (e o manifesto registra isso).
A Wikipedia limita requisições: uma página a cada 3 segundos.

Uso:
    python -m pipeline.extract
"""
from __future__ import annotations

import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
SNAP = ROOT / "data" / "snapshots"
UA = {"User-Agent": "portfolio-dados/1.0 (projeto de portfolio; github.com/guigarciarosa)"}

FOOTBALL_DATA = "https://football-data.co.uk/new/BRA.csv"
FICHA = "https://raw.githubusercontent.com/adaoduque/Brasileirao_Dataset/master/campeonato-brasileiro-full.csv"
WIKI = ("https://en.wikipedia.org/w/api.php?action=parse&page={ano}_Campeonato_Brasileiro_S%C3%A9rie_{div}"
        "&prop=wikitext&format=json&formatversion=2&redirects=1")
ANOS = range(2016, 2027)


def _get(url: str, tentativas: int = 3) -> bytes:
    erro: Exception | None = None
    for i in range(tentativas):
        try:
            r = requests.get(url, headers=UA, timeout=60)
            r.raise_for_status()
            return r.content
        except requests.RequestException as e:  # noqa: PERF203
            erro = e
            time.sleep(2 ** (i + 2))
    raise erro  # type: ignore[misc]


def _salvar(destino: Path, conteudo: bytes, origem: str, manifesto: list) -> None:
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(conteudo)
    manifesto.append({"arquivo": str(destino.relative_to(ROOT)), "origem": origem, "bytes": len(conteudo),
                      "sha256": hashlib.sha256(conteudo).hexdigest()[:16], "status": "baixado"})


def run() -> list[dict]:
    manifesto: list[dict] = []
    for url, nome in [(FOOTBALL_DATA, "football_data_bra.csv"), (FICHA, "brasileirao_dataset_full.csv")]:
        try:
            _salvar(SNAP / nome, _get(url), url, manifesto)
        except requests.RequestException as e:
            manifesto.append({"arquivo": nome, "origem": url, "status": f"snapshot mantido ({e.__class__.__name__})"})

    for div in ("A", "B"):
        for ano in ANOS:
            url = WIKI.format(ano=ano, div=div)
            destino = SNAP / "wikipedia" / f"serie_{div.lower()}_{ano}.wikitext"
            try:
                texto = json.loads(_get(url))["parse"]["wikitext"]
                _salvar(destino, texto.encode("utf-8"), url, manifesto)
            except (requests.RequestException, KeyError, ValueError) as e:
                manifesto.append({"arquivo": str(destino.relative_to(ROOT)), "origem": url,
                                  "status": f"snapshot mantido ({e.__class__.__name__})"})
            time.sleep(3)

    (SNAP / "manifesto.json").write_text(json.dumps(
        {"gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"), "arquivos": manifesto},
        ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{sum(m['status'] == 'baixado' for m in manifesto)} baixados, "
          f"{sum(m['status'] != 'baixado' for m in manifesto)} mantidos do snapshot")
    return manifesto


if __name__ == "__main__":
    run()
