"""Fotos dos técnicos: imagem principal do artigo da Wikipedia, só com licença livre (Wikimedia Commons).

Para cada técnico com 10+ jogos, pega a foto do artigo (a chave do técnico já é o título do artigo
na Wikipedia em inglês), recorta um quadrado puxado para o rosto, aplica máscara circular e grava
um WebP de 128 px em projetos/tecnicos-estrangeiros/fotos/. Autor e licença de cada foto vão para
data/tecnicos_fotos.json, que o site lê para montar os créditos.

Uso:
    python -m pipeline.fotos
"""
from __future__ import annotations

import io
import json
import re
import time
import unicodedata
from pathlib import Path

import requests
from PIL import Image, ImageDraw

from .extract import UA

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT.parents[1]
PASTA = SITE / "projetos" / "tecnicos-estrangeiros" / "fotos"
MANIFESTO = SITE / "data" / "tecnicos_fotos.json"
DADOS = SITE / "data" / "tecnicos_estrangeiros.json"
API = "https://{wiki}.wikipedia.org/w/api.php"
COMMONS = "https://commons.wikimedia.org/w/api.php"
LADO = 128
# fotos livres que não servem para retrato (conferidas à mão na prancha de contato)
IGNORAR = {"Ramon Menezes": "foto do artigo é de uma festa, com fantasia"}


def slug(nome: str) -> str:
    s = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _get(url: str, params: dict | None = None) -> requests.Response:
    """GET com espera crescente quando a Wikimedia devolve 429 (limite de requisições)."""
    for i in range(5):
        r = requests.get(url, params=params, headers=UA, timeout=60)
        if r.status_code != 429:
            break
        time.sleep(15 * (i + 1))
    r.raise_for_status()
    return r


def _api(url: str, params: dict) -> dict:
    return _get(url, {"format": "json", "formatversion": 2, **params}).json()


def arquivos_livres(titulos: list[str], wiki: str = "en") -> dict[str, str]:
    """título do artigo -> nome do arquivo da imagem principal (pilicense=free descarta fair use)."""
    saida: dict[str, str] = {}
    for i in range(0, len(titulos), 50):
        lote = titulos[i:i + 50]
        q = _api(API.format(wiki=wiki), {"action": "query", "prop": "pageimages", "piprop": "name",
                                          "pilicense": "free", "redirects": 1, "titles": "|".join(lote)})["query"]
        volta = {t: t for t in lote}
        for m in q.get("normalized", []) + q.get("redirects", []):
            for orig, alvo in list(volta.items()):
                if alvo == m["from"]:
                    volta[orig] = m["to"]
        img = {p["title"]: p.get("pageimage") for p in q.get("pages", [])}
        for orig, alvo in volta.items():
            if img.get(alvo):
                saida[orig] = img[alvo]
        time.sleep(1)
    return saida


def credito(arquivo: str) -> dict | None:
    """URL da miniatura + autor e licença, lidos do Commons (só aceita arquivo hospedado lá)."""
    q = _api(COMMONS, {"action": "query", "prop": "imageinfo", "iiprop": "url|extmetadata",
                       "iiurlwidth": 330, "titles": "File:" + arquivo})["query"]["pages"][0]
    if q.get("missing") or "imageinfo" not in q:
        return None
    ii = q["imageinfo"][0]
    meta = {k: v.get("value", "") for k, v in ii.get("extmetadata", {}).items()}
    texto = lambda h: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", h or "")).strip()   # noqa: E731
    return {"thumb": ii["thumburl"], "pagina": ii["descriptionurl"], "autor": texto(meta.get("Artist")) or "desconhecido",
            "licenca": texto(meta.get("LicenseShortName")), "licenca_url": meta.get("LicenseUrl", "")}


def recortar(dado: bytes) -> Image.Image:
    """Quadrado centrado na horizontal e puxado para o topo (rosto), com máscara circular."""
    im = Image.open(io.BytesIO(dado)).convert("RGB")
    w, h = im.size
    lado = min(w, h)
    x = (w - lado) // 2
    y = 0 if h > w * 1.15 else (h - lado) // 2      # retrato alto: o rosto fica no terço de cima
    if h > w * 1.15:
        y = int(min(h - lado, h * 0.04))
    im = im.crop((x, y, x + lado, y + lado)).resize((LADO, LADO), Image.LANCZOS)
    mask = Image.new("L", (LADO * 4, LADO * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, LADO * 4 - 1, LADO * 4 - 1), fill=255)
    out = Image.new("RGBA", (LADO, LADO))
    out.paste(im, (0, 0), mask.resize((LADO, LADO), Image.LANCZOS))
    return out


def run() -> dict:
    d = json.loads(DADOS.read_text(encoding="utf-8"))
    tecnicos = {t["tecnico"]: t["tecnico_chave"] for t in d["tecnico"] if t["jogos"] >= 10}
    antigo = json.loads(MANIFESTO.read_text(encoding="utf-8")) if MANIFESTO.exists() else {}
    PASTA.mkdir(parents=True, exist_ok=True)

    arq = arquivos_livres(sorted(set(tecnicos.values())))
    faltam = sorted({c for c in tecnicos.values() if c not in arq})
    if faltam:                                    # sem foto no artigo em inglês: tenta a Wikipedia em português
        arq.update(arquivos_livres(faltam, wiki="pt"))

    manifesto = {}
    for nome, chave in sorted(tecnicos.items()):
        if chave not in arq or nome in IGNORAR:
            continue
        destino = PASTA / f"{slug(nome)}.webp"
        anterior = antigo.get(nome)
        if anterior and anterior.get("arquivo_commons") == arq[chave] and destino.exists():
            manifesto[nome] = anterior            # mesma foto de antes: não baixa de novo
            continue
        c = credito(arq[chave])
        if not c:
            continue
        recortar(_get(c.pop("thumb")).content).save(destino, "WEBP", quality=82)
        manifesto[nome] = {"foto": f"fotos/{destino.name}", "arquivo_commons": arq[chave], **c}
        MANIFESTO.write_text(json.dumps({**antigo, **manifesto}, ensure_ascii=False, indent=1), encoding="utf-8")
        time.sleep(3)

    MANIFESTO.write_text(json.dumps(manifesto, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"ok: {len(manifesto)} de {len(tecnicos)} técnicos com foto livre -> {MANIFESTO.relative_to(SITE)}")
    return manifesto


if __name__ == "__main__":
    run()
