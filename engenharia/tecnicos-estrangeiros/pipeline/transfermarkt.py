"""Valor de mercado de cada jogador de cada elenco da Série A, temporada a temporada (Transfermarkt).

Para cada temporada, a página da competição lista os 20 clubes; para cada clube, a página do
elenco daquela temporada traz o valor de mercado de cada jogador NA ÉPOCA (não o de hoje).
A soma dos jogadores é o valor do elenco no ano.

No Transfermarkt, o calendário brasileiro usa saison_id = ano - 1 (a temporada 2020 é saison 2019).

Saída: data/snapshots/transfermarkt_elencos.csv (uma linha por jogador por clube por temporada).
O HTML baixado fica em data/cache/ (fora do git) para não repetir requisições.

Uso:
    python -m pipeline.transfermarkt
"""
from __future__ import annotations

import csv
import re
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "data" / "cache" / "transfermarkt"
SAIDA = ROOT / "data" / "snapshots" / "transfermarkt_elencos.csv"
BASE = "https://www.transfermarkt.com.br"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}
TEMPORADAS = range(2019, 2027)
PAUSA = 4  # segundos entre requisições


def _pagina(url: str, arquivo: Path) -> str:
    if arquivo.exists() and arquivo.stat().st_size > 50_000:
        return arquivo.read_text(encoding="utf-8")
    for tentativa in range(3):
        try:
            r = requests.get(url, headers=UA, timeout=60)
            r.raise_for_status()
            arquivo.parent.mkdir(parents=True, exist_ok=True)
            arquivo.write_text(r.text, encoding="utf-8")
            time.sleep(PAUSA)
            return r.text
        except requests.RequestException:
            time.sleep(PAUSA * 2 ** (tentativa + 1))
    raise RuntimeError(f"falhou: {url}")


def _tabela(html: str) -> str:
    i = html.find('class="items"')
    return html[i:html.find("</table>", html.find("</tbody>", i))]


def valor_euros(celula: str) -> float | None:
    """'€4,50mi' -> 4500000; '€750mil' -> 750000; '-' -> None."""
    t = re.sub(r"<[^>]+>", "", celula).strip()
    m = re.match(r"€\s*([\d.,]+)\s*(mil|mi|bi)", t)
    if not m:
        return None
    return float(m.group(1).replace(",", ".")) * {"mil": 1e3, "mi": 1e6, "bi": 1e9}[m.group(2)]


def clubes_da_temporada(temporada: int) -> list[tuple[str, str]]:
    """[(id_transfermarkt, nome)] dos 20 clubes da Série A naquela temporada."""
    s = temporada - 1
    html = _pagina(f"{BASE}/campeonato-brasileiro-serie-a/startseite/wettbewerb/BRA1/plus/?saison_id={s}",
                   CACHE / f"liga_{temporada}.html")
    linhas = re.findall(r'<tr class="(?:odd|even)"[^>]*>(.*?)</tr>', _tabela(html), re.S)
    clubes = []
    for ln in linhas:
        m = re.search(rf'href="/[^"]+/startseite/verein/(\d+)/saison_id/{s}"[^>]*>([^<]+)</a>', ln)
        if m and m.group(1) not in [c[0] for c in clubes]:
            clubes.append((m.group(1), m.group(2).replace("&nbsp;", "").strip()))
    return clubes


def jogadores(temporada: int, clube_tm: str) -> list[dict]:
    s = temporada - 1
    html = _pagina(f"{BASE}/x/kader/verein/{clube_tm}/saison_id/{s}/plus/1",
                   CACHE / f"elenco_{temporada}_{clube_tm}.html")
    tab = _tabela(html)
    # cada jogador abre uma linha odd/even; dentro dela, nome (hauptlink) e valor (rechts hauptlink)
    blocos = re.split(r'<tr class="(?:odd|even)"[^>]*>', tab)[1:]
    saida = []
    for b in blocos:
        # o nome termina no primeiro "<": jogador lesionado tem um ícone <span> dentro do link
        nome = re.search(r'<td class="hauptlink">\s*<a[^>]*href="/[^"]*/profil/spieler/(\d+)"[^>]*>\s*([^<]+?)\s*<', b)
        valor = re.findall(r'<td class="rechts hauptlink">(.*?)</td>', b, re.S)
        if nome:
            saida.append({"jogador_id": nome.group(1), "jogador": nome.group(2),
                          "valor_eur": valor_euros(valor[-1]) if valor else None})
    return saida


def run() -> None:
    linhas = []
    for temporada in TEMPORADAS:
        for clube_tm, nome in clubes_da_temporada(temporada):
            js = jogadores(temporada, clube_tm)
            total = sum(j["valor_eur"] or 0 for j in js)
            print(f"{temporada} {nome:28s} {len(js):3d} jogadores  €{total / 1e6:7.2f} mi", flush=True)
            linhas += [{"temporada": temporada, "clube_tm_id": clube_tm, "clube_tm": nome, **j} for j in js]
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    with SAIDA.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(linhas[0]))
        w.writeheader()
        w.writerows(linhas)
    print(f"ok: {len(linhas)} linhas em {SAIDA.relative_to(ROOT)}")


if __name__ == "__main__":
    run()
