"""Lê o wikitext das páginas de temporada (Série A e B, Wikipedia em inglês) e devolve duas tabelas brutas:

- trocas:  cada linha da tabela "Managerial/Coaching changes" (quem saiu, quando, quem entrou, quando)
- elenco:  a tabela "Personnel and kits" (o técnico no fim da temporada, ou no momento da edição)

O wikitext tem rowspan (uma célula vale para várias linhas), links com texto alternativo
([[Cuca (footballer, born 1963)|Cuca]]) e bandeiras ({{flagicon|POR}}). O link do técnico vira o
ID estável: "Cuca" e "Alexi Stival" são a mesma pessoa, e o link é o mesmo nas 11 temporadas.
"""
from __future__ import annotations

import re
from datetime import date

MESES = {m: i for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july",
     "august", "september", "october", "november", "december"], start=1)}


# ---------------------------------------------------------------- tabela wikitext -> linhas
def _split_top(texto: str, sep: str) -> list[str]:
    """Divide por `sep` só fora de [[...]] e {{...}}."""
    partes, nivel, atual, i = [], 0, "", 0
    while i < len(texto):
        dois = texto[i:i + 2]
        if dois in ("[[", "{{"):
            nivel += 1; atual += dois; i += 2; continue
        if dois in ("]]", "}}"):
            nivel = max(0, nivel - 1); atual += dois; i += 2; continue
        if nivel == 0 and texto.startswith(sep, i):
            partes.append(atual); atual = ""; i += len(sep); continue
        atual += texto[i]; i += 1
    partes.append(atual)
    return partes


def _celula(bruta: str) -> tuple[int, str]:
    """'rowspan=2|Flamengo' -> (2, 'Flamengo'). Sem atributo -> (1, texto)."""
    partes = _split_top(bruta, "|")
    if len(partes) > 1 and (partes[0].strip() == "" or "=" in partes[0]) and "[[" not in partes[0]:
        attrs, conteudo = partes[0], "|".join(partes[1:])
    else:
        attrs, conteudo = "", bruta
    m = re.search(r'rowspan\s*=\s*"?(\d+)', attrs)
    return (int(m.group(1)) if m else 1), conteudo.strip()


def tabela(wikitext: str, titulo_regex: str) -> tuple[list[str], list[list[str]]]:
    """Primeira tabela depois do título de seção que casa com `titulo_regex`: (cabeçalho, linhas com rowspan expandido)."""
    m = re.search(r"==+\s*(" + titulo_regex + r")[^=\n]*==+", wikitext, re.I)
    if not m:
        return [], []
    ini = wikitext.find("{|", m.end())
    fim = wikitext.find("\n|}", ini)
    corpo = wikitext[ini:fim]
    corpo = re.sub(r"<ref[^>/]*/>|<ref[^>]*>.*?</ref>", "", corpo, flags=re.S)   # referências fora
    corpo = re.sub(r"<!--.*?-->", "", corpo, flags=re.S)

    cabecalho: list[str] = []
    linhas_brutas: list[list[tuple[int, str]]] = []
    atual: list[tuple[int, str]] | None = None
    for ln in corpo.split("\n")[1:]:
        if ln.startswith("|-"):
            if atual:
                linhas_brutas.append(atual)
            atual = []
            continue
        if ln.startswith("!"):
            if not linhas_brutas and not atual:
                cabecalho += [texto(_celula(c)[1]).lower() for c in _split_top(ln[1:], "!!")]
            continue
        if atual is None:
            continue
        if ln.startswith("|"):
            for c in _split_top(ln[1:], "||"):
                atual.append(_celula(c))
        elif atual:                       # continuação de célula em várias linhas
            n, txt = atual[-1]
            atual[-1] = (n, txt + " " + ln.strip())
    if atual:
        linhas_brutas.append(atual)

    # expande rowspan: célula pendente ocupa a mesma coluna nas linhas seguintes
    n_col = max((sum(1 for _ in r) for r in linhas_brutas), default=0)
    pend: dict[int, list] = {}
    saida = []
    for r in linhas_brutas:
        linha, fila, col = [], list(r), 0
        while fila or any(c >= col for c in pend):
            if col in pend:
                restam, txt = pend[col]
                linha.append(txt)
                if restam - 1 > 0:
                    pend[col] = [restam - 1, txt]
                else:
                    del pend[col]
            elif fila:
                n, txt = fila.pop(0)
                linha.append(txt)
                if n > 1:
                    pend[col] = [n - 1, txt]
            else:
                break
            col += 1
            if col > n_col + 4:
                break
        saida.append(linha)
    return cabecalho, saida


# ---------------------------------------------------------------- célula -> campos
def sem_notas(celula: str) -> str:
    """Tira {{efn|...}}, {{refn|...}} e afins, que podem ter chaves aninhadas. A nota
    "Marcão foi interino na 4ª rodada" não pode transformar o Diniz em interino."""
    saida, i = "", 0
    while i < len(celula):
        m = re.match(r"\{\{\s*(efn|efn-[a-z]+|refn|notetag|sfn|#tag:ref)\b", celula[i:], re.I)
        if not m:
            saida += celula[i]; i += 1; continue
        nivel = 0
        while i < len(celula):
            if celula.startswith("{{", i):
                nivel += 1; i += 2
            elif celula.startswith("}}", i):
                nivel -= 1; i += 2
                if nivel == 0:
                    break
            else:
                i += 1
    return saida


def pessoa(celula: str) -> dict:
    """'{{flagicon|POR}} [[Jorge Jesus]] (caretaker)' -> nome, link, país, interino."""
    celula = sem_notas(celula)
    pais = re.search(r"\{\{\s*(?:flagicon|flag|fb)\s*\|\s*([A-Za-z]{3})", celula)
    links = re.findall(r"\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]", celula)
    # o primeiro link que não é arquivo/bandeira
    link = next(((alvo, txt) for alvo, txt in links if not alvo.lower().startswith(("file:", "image:"))), None)
    if link:
        alvo, txt = link
        nome = (txt or alvo).strip()
        chave = alvo.strip()
    else:
        nome = re.sub(r"\{\{[^}]*\}\}|\(.*?\)|''", "", celula)
        nome = re.sub(r"\{\{nowrap\|", "", nome).replace("}}", "").strip()
        chave = nome
    nome = re.sub(r"\s*\(.*?\)\s*", " ", nome).strip()
    interino = bool(re.search(r"caretaker|interim", texto(celula), re.I))
    return {"nome": nome, "chave": chave, "pais": pais.group(1).upper() if pais else None, "interino": interino}


def texto(celula: str) -> str:
    c = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", celula)
    c = re.sub(r"\{\{(?:nowrap|small)\|(.*?)\}\}", r"\1", c)
    c = re.sub(r"\{\{[^}]*\}\}|''+|<br\s*/?>", " ", c)
    return re.sub(r"\s+", " ", c).strip()


def data_br(celula: str, temporada: int, pre_temporada: bool) -> date | None:
    """'12 May' (sem ano) vale para a temporada; em pré-temporada, nov/dez sem ano são do ano anterior."""
    t = texto(celula)
    m = re.search(r"(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?", t) or None
    if m:
        dia, mes, ano = int(m.group(1)), MESES.get(m.group(2).lower()), m.group(3)
    else:
        m = re.search(r"([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})?", t)   # formato americano
        if not m:
            return None
        mes, dia, ano = MESES.get(m.group(1).lower()), int(m.group(2)), m.group(3)
    if not mes:
        return None
    if ano:
        a = int(ano)
    else:
        a = temporada - 1 if (pre_temporada and mes >= 10) else temporada
    try:
        return date(a, mes, dia)
    except ValueError:
        return None


def clube(celula: str) -> str:
    return texto(celula)


# ---------------------------------------------------------------- páginas -> registros
def trocas(wikitext: str, temporada: int, divisao: str) -> list[dict]:
    cab, linhas = tabela(wikitext, r"Managerial changes|Coaching changes|Head coach changes|Managerial change")
    # as tabelas antigas da Série B têm uma coluna "Date" só; as novas separam saída e chegada
    def col(*chaves):
        return next((i for i, h in enumerate(cab) if any(k in h for k in chaves)), None)
    c = {"time": col("team", "club"), "sai": col("outgoing"), "motivo": col("manner"),
         "saida": col("vacancy", "date"), "pos": col("position"), "entra": col("incoming"),
         "entrada": col("appointment")}
    if c["saida"] is None:          # Série B 2016 não tem data: sem data, a linha não serve
        return []
    if c["entrada"] is None:
        c["entrada"] = c["saida"]
    regs = []
    for ln in linhas:
        if len(ln) <= max(v for v in c.values() if v is not None):
            continue
        posicao = texto(ln[c["pos"]]) if c["pos"] is not None else ""
        pre = "pre" in posicao.lower() and "season" in posicao.lower()
        sai, entra = pessoa(ln[c["sai"]]), pessoa(ln[c["entra"]])
        regs.append({
            "temporada": temporada, "divisao": divisao, "clube_wiki": clube(ln[c["time"]]),
            "sai_nome": sai["nome"], "sai_chave": sai["chave"], "sai_pais": sai["pais"], "sai_interino": sai["interino"],
            "motivo": texto(ln[c["motivo"]]) if c["motivo"] is not None else "",
            "data_saida": data_br(ln[c["saida"]], temporada, pre),
            "posicao": posicao,
            "entra_nome": entra["nome"], "entra_chave": entra["chave"], "entra_pais": entra["pais"],
            "entra_interino": entra["interino"],
            "data_entrada": data_br(ln[c["entrada"]], temporada, pre),
        })
    return regs


def elenco(wikitext: str, temporada: int, divisao: str) -> list[dict]:
    _, linhas = tabela(wikitext, r"Personnel and kits|Personnel and sponsoring|Personnel")
    regs = []
    for ln in linhas:
        if len(ln) < 2:
            continue
        p = pessoa(ln[1])
        regs.append({"temporada": temporada, "divisao": divisao, "clube_wiki": clube(ln[0]),
                     "tecnico_nome": p["nome"], "tecnico_chave": p["chave"], "tecnico_pais": p["pais"],
                     "interino": p["interino"]})
    return regs
