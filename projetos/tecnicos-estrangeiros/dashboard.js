// Dashboard do Projeto 2: lê data/tecnicos_estrangeiros.json (tabelas gold do DuckDB),
// data/tecnicos_fotos.json (fotos livres da Wikimedia) e textos.md (todos os textos da página).
const G = {
  est: { nome: "Estrangeiros", css: "--series-2" },
  br:  { nome: "Brasileiros",  css: "--series-1" },
};
const TOP = ["Abel Ferreira", "Jorge Jesus"];
let D, FOTOS = {}, TX = {}, filtro = "todos", regua = "valor", charts = {}, ordem = { col: "jogos", dir: -1 };
const $ = (id) => document.getElementById(id);
const grupo = (r) => r.estrangeiro ? "est" : "br";
const dataBR = (s) => s ? new Date(s + "T12:00").toLocaleDateString("pt-BR") : "–";
const sinal = (v, d = 2) => {   // "+0,03", "−0,10"; o que arredonda para zero sai sem sinal
  if (v == null) return "–";
  const r = Number(v.toFixed(d));
  return r === 0 ? fmt(0, d) : (r > 0 ? "+" : "") + fmt(r, d);
};
const mi = (v) => v == null ? "–" : "€ " + fmt(v, v >= 100 ? 0 : 1) + " mi";
const passa = (r) => (filtro === "todos" || grupo(r) === filtro) && !($("semTop").checked && TOP.includes(r.tecnico));

Promise.all([
  fetch("../../data/tecnicos_estrangeiros.json").then(r => r.json()),
  fetch("../../data/tecnicos_fotos.json").then(r => r.ok ? r.json() : {}).catch(() => ({})),
  fetch("textos.md").then(r => r.text()),
  fetch("../../data/perfil.json").then(r => r.json()).catch(() => ({ links: {} })),
]).then(([d, f, md, p]) => { D = d; FOTOS = f; TX = lerTextos(md); montar(); contato(p.links); });

// ---------------------------------------------------------------- textos (textos.md)
// Cada bloco "## chave" vira TX[chave]. Comentários <!-- --> são ignorados; {nome} recebe um valor calculado.
function lerTextos(md) {
  const T = {};
  for (const bloco of md.replace(/<!--[\s\S]*?-->/g, "").split(/^## /m).slice(1)) {
    const i = bloco.indexOf("\n");
    T[bloco.slice(0, i).trim()] = bloco.slice(i + 1).trim();
  }
  return T;
}
const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
function t(chave, v = {}) {
  const s = TX[chave];
  if (s == null) { console.warn("textos.md sem a chave", chave); return `[${chave}]`; }
  const html = inline(s.replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m));
  return /^- /.test(s) ? html.split(/\n(?=- )/).map(l => `<li>${l.replace(/^- /, "")}</li>`).join("") : html.replace(/\s*\n\s*/g, " ");
}
function aplicarTextos() { document.querySelectorAll("[data-t]").forEach(el => el.innerHTML = t(el.dataset.t)); }

// ---------------------------------------------------------------- contato (data/perfil.json)
// Cada botão só aparece se o campo estiver preenchido; sem nenhum, a seção some.
function contato(l) {
  const msg = encodeURIComponent(t("contato.mensagem"));
  const zap = (l.whatsapp || "").replace(/\D/g, "");
  const b = [];
  if (zap) b.push(`<a class="btn primary" href="https://wa.me/${zap}?text=${msg}" target="_blank" rel="noopener">${t("contato.whatsapp")}</a>`);
  if (l.email) b.push(`<a class="btn" href="mailto:${l.email}?subject=${encodeURIComponent(document.title)}&body=${msg}">${t("contato.email")}</a>`);
  if (l.linkedin) b.push(`<a class="btn" href="${l.linkedin}" target="_blank" rel="noopener">LinkedIn</a>`);
  if (!b.length) return;
  $("contato-botoes").innerHTML = b.join("");
  $("contato").hidden = false;
}

// ---------------------------------------------------------------- fotos
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const iniciais = (n) => n.split(" ").filter(w => w.length > 2).slice(0, 2).map(w => w[0]).join("") || n[0];
function av(nome, g, grande = false) {   // foto redonda com anel na cor do grupo; sem foto livre, as iniciais
  const f = FOTOS[nome]?.foto;
  return `<span class="av${grande ? " g" : ""}" style="--av-cor:var(${G[g].css});${f ? `background-image:url(${f})` : ""}" aria-hidden="true">${f ? "" : iniciais(nome)}</span>`;
}

function montar() {
  aplicarTextos();
  $("rodape").innerHTML = t("rodape", { ano: new Date().getFullYear() });
  $("motor").innerHTML = t("hero.selo", { data: dataBR(D.data_corte) });
  document.querySelectorAll("#filtro button").forEach(b => b.onclick = () => {
    filtro = b.dataset.f;
    document.querySelectorAll("#filtro button").forEach(x => x.setAttribute("aria-pressed", x === b));
    atualizar();
  });
  $("semTop").onchange = atualizar;
  document.querySelectorAll("#regua button").forEach(b => b.onclick = () => {
    regua = b.dataset.r;
    document.querySelectorAll("#regua button").forEach(x => x.setAttribute("aria-pressed", x === b));
    desenhar();
  });

  const tecs = D.tecnico.filter(t => t.jogos >= 10).sort((a, b) => a.tecnico.localeCompare(b.tecnico));
  for (const id of ["tecA", "tecB"]) $(id).innerHTML = tecs.map(t => `<option>${t.tecnico}</option>`).join("");
  $("tecA").value = "Abel Ferreira"; $("tecB").value = "Dorival Júnior";
  $("tecA").onchange = $("tecB").onchange = comparador;

  const clubes = [...D.clube].sort((a, b) => a.clube.localeCompare(b.clube));
  $("clube").innerHTML = clubes.map(c => `<option value="${c.clube_id}">${c.clube}</option>`).join("");
  $("clube").value = "FLA";
  $("clube").onchange = gantt;

  numeros(); evolucao(); vereditos(); tabelaTitulos(); duracaoTexto(); tabelaClubes(); bastidores(); creditosFotos(); comparador();
  atualizar();
  window.addEventListener("temamudou", desenhar);
  window.addEventListener("resize", () => Object.values(charts).forEach(c => c.resize()));
}

function atualizar() { kpis(); tabelaTecnicos(); desenhar(); }

// ---------------------------------------------------------------- textos e cartões
function resumo(g) { return D.resumo.find(r => r.grupo === G[g].nome); }

function numeros() {
  const e = resumo("est"), b = resumo("br");
  const jogos = D.temporada.length * 380;
  const stat = (v, t) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`;
  $("numeros").innerHTML = stat(fmt(e.tecnicos), t("numeros.est")) + stat(fmt(b.tecnicos), t("numeros.br")) +
    stat(fmt(jogos), t("numeros.jogos")) + stat(fmt(D.titulo.length), t("numeros.tacas"));
}

function evolucao() {
  const T = D.temporada, a = T[0], z = T.at(-1);
  const pico = T.reduce((m, r) => r.pct_jogos_estrangeiros > m.pct_jogos_estrangeiros ? r : m);
  $("evo-num").textContent = `${a.tecnicos_estrangeiros} → ${z.tecnicos_estrangeiros}`;
  $("evo-txt").innerHTML = t("evolucao.texto", { ano_ini: a.temporada, n_ini: a.tecnicos_estrangeiros, pct_ini: fmt(a.pct_jogos_estrangeiros, 0),
    ano_fim: z.temporada, n_fim: z.tecnicos_estrangeiros, ano_pico: pico.temporada, pct_pico: fmt(pico.pct_jogos_estrangeiros, 0) });
}

function vereditos() {
  const e = resumo("est"), b = resumo("br");
  const T = D.tecnico.filter(t => t.estrangeiro && !TOP.includes(t.tecnico));
  const jSem = T.reduce((s, t) => s + t.jogos, 0), paeSem = T.reduce((s, t) => s + t.pae_total, 0) / jSem;
  const card = (q, tag, valor, texto) => `
    <div class="card verdict">
      <div class="q">${q}</div>
      <span class="tag-v">${tag}</span>
      <div class="kpi"><div class="value">${valor}</div></div>
      <div class="small muted">${texto}</div>
    </div>`;
  const v = { top5_est: e.titulos_valor_top5, titulos_est: e.titulos, titulos_br: b.titulos, fora_top5_br: b.titulos - b.titulos_valor_top5,
    lista_fora_top5_br: b.titulos_fora_top5, campeoes_est: e.tecnicos_campeoes, tecnicos_est: e.tecnicos, tacas_abel: abel(),
    pae_est: sinal(e.pae_jogo), pae_br: sinal(b.pae_jogo), pae_est_sem_top: sinal(paeSem),
    aprov_est: fmt(e.aproveitamento, 1), aprov_br: fmt(b.aproveitamento, 1), valor_est: mi(e.valor_elenco_mi), valor_br: mi(b.valor_elenco_mi),
    dias_est: fmt(e.dias_mediana), dias_br: fmt(b.dias_mediana), curtos_est: fmt(e.pct_menos_90_dias, 0), curtos_br: fmt(b.pct_menos_90_dias, 0) };
  $("vereditos").innerHTML = [1, 2, 3].map(n =>
    card(t(`veredito${n}.pergunta`), t(`veredito${n}.selo`), t(`veredito${n}.valor`, v), t(`veredito${n}.texto`, v))).join("");
}

function abel() { return D.titulo.filter(t => t.tecnico === "Abel Ferreira").length; }

function kpis() {
  // agregado do filtro atual, a partir das linhas por técnico (respeita "sem Abel e Jorge Jesus")
  const L = D.tecnico.filter(passa);
  const j = L.reduce((s, t) => s + t.jogos, 0);
  const pts = L.reduce((s, t) => s + t.pontos, 0);
  const xp = L.reduce((s, t) => s + t.xpts_jogo * t.jogos, 0);
  const pae = L.reduce((s, t) => s + t.pae_total, 0);
  const tit = L.reduce((s, t) => s + t.titulos, 0);
  const val = L.reduce((s, t) => s + (t.valor_elenco_mi ?? 0) * t.jogos, 0);
  const cor = filtro === "todos" ? "--text-muted" : G[filtro].css;
  const item = (nome, valor, texto) => `<div class="card kpi">
    <div class="label"><span class="dot" style="background:var(${cor})"></span>${nome}</div>
    <div class="value">${valor}</div><div class="delta">${texto}</div></div>`;
  $("kpis").innerHTML =
    item(t("kpi.aproveitamento"), j ? fmt(100 * pts / (3 * j), 1) + "%" : "–", t("kpi.aproveitamento.nota", { jogos: fmt(j), tecnicos: fmt(L.length) })) +
    item(t("kpi.valor"), j ? mi(val / j) : "–", t("kpi.valor.nota")) +
    item(t("kpi.esperado"), j ? fmt(xp / j, 2) : "–", t("kpi.esperado.nota")) +
    item(t("kpi.pae"), j ? sinal(pae / j) : "–", t("kpi.pae.nota", { total: sinal(pae, 0) })) +
    item(t("kpi.tacas"), fmt(tit), t("kpi.tacas.nota"));
}

function duracaoTexto() {
  const e = resumo("est"), b = resumo("br");
  $("dur-txt").innerHTML = t("duracao.texto", { dias_est: fmt(e.dias_mediana), dias_br: fmt(b.dias_mediana),
    n_est: e.passagens_com_duracao, n_br: b.passagens_com_duracao });
}

// ---------------------------------------------------------------- tabelas
function tabelaTitulos() {
  const rk = (r) => r == null ? "–" : `<span class="rank ${r <= 3 ? "top" : ""}">${r}º</span>`;
  $("tit-tacas").innerHTML = t("tacas.titulo", { n: D.titulo.length });
  $("tab-titulos").innerHTML = "<thead><tr><th>Taça</th><th>Clube</th><th>Técnico</th><th>Valor do elenco</th><th>Posição no ranking de valor</th><th>Posição nas apostas</th><th>Decisão</th></tr></thead><tbody>" +
    [...D.titulo].reverse().map(t => `<tr>
      <td><a href="${t.fonte}" target="_blank" rel="noopener">${t.competicao} ${t.edicao}</a></td><td>${t.clube}</td>
      <td>${av(t.tecnico, grupo(t))}${t.tecnico} <span class="muted small">${t.pais_nome}</span></td>
      <td>${mi(t.valor_elenco_mi)}</td><td>${rk(t.rank_valor)}</td><td>${rk(t.rank_forca)}</td><td>${dataBR(t.data_decisao)}</td></tr>`).join("") + "</tbody>";
}

function tabelaTecnicos() {
  const cols = [["tecnico", "Técnico", (v, r) => `<span style="white-space:nowrap">${av(v, grupo(r))}${v}</span>`],
    ["pais_nome", "País", v => v], ["clubes_lista", "Clubes", v => `<span class="small">${v}</span>`],
    ["jogos", "Jogos", v => fmt(v)], ["aproveitamento", "Aprov. %", v => fmt(v, 1)],
    ["valor_elenco_mi", "Elenco (€ mi)", v => fmt(v, 0)], ["xpts_jogo", "Pontos esperados/jogo", v => fmt(v, 2)], ["pae_jogo", "Além do esperado/jogo", v => sinal(v)],
    ["dias_mediana", "Dias (mediana)", v => v == null ? '<span class="muted" title="só trabalho em aberto ou sem data confiável">–</span>' : fmt(v)],
    ["titulos", "Taças", v => fmt(v)]];
  const L = D.tecnico.filter(passa).sort((a, b) => {
    const x = a[ordem.col], y = b[ordem.col];
    if (x == null) return 1; if (y == null) return -1;
    return (typeof x === "string" ? x.localeCompare(y) : x - y) * ordem.dir;
  });
  $("tab-tecnicos").innerHTML = `<thead><tr>${cols.map(c => `<th class="sort ${ordem.col === c[0] ? (ordem.dir > 0 ? "asc" : "desc") : ""}" data-c="${c[0]}">${c[1]}</th>`).join("")}</tr></thead><tbody>` +
    L.map(r => `<tr>${cols.map(c => `<td>${c[2](r[c[0]], r)}</td>`).join("")}</tr>`).join("") + "</tbody>";
  document.querySelectorAll("#tab-tecnicos th.sort").forEach(th => th.onclick = () => {
    ordem = { col: th.dataset.c, dir: ordem.col === th.dataset.c ? -ordem.dir : (th.dataset.c === "tecnico" || th.dataset.c === "pais_nome" ? 1 : -1) };
    tabelaTecnicos();
  });
}

function tabelaClubes() {
  $("tab-clubes").innerHTML = "<thead><tr><th>Clube</th><th>Temporadas</th><th>Técnicos</th><th>Estrangeiros</th><th>Jogos c/ estrangeiro</th><th>Aprov. estrangeiros</th><th>Aprov. brasileiros</th><th>Elenco médio</th><th>Pontos esperados/jogo</th><th>Taças</th></tr></thead><tbody>" +
    D.clube.map(c => `<tr><td>${c.clube}</td><td>${c.temporadas_serie_a}</td><td>${c.tecnicos}</td><td>${c.tecnicos_estrangeiros}</td>
      <td>${fmt(c.pct_jogos_estrangeiros, 0)}%</td><td>${c.aprov_estrangeiros == null ? "–" : fmt(c.aprov_estrangeiros, 1) + "%"}</td>
      <td>${c.aprov_brasileiros == null ? "–" : fmt(c.aprov_brasileiros, 1) + "%"}</td><td>${mi(c.valor_elenco_mi)}</td><td>${fmt(c.xpts_jogo, 2)}</td>
      <td>${c.titulos}${c.titulos_estrangeiros ? ` <span class="muted small">(${c.titulos_estrangeiros} c/ estrangeiro)</span>` : ""}</td></tr>`).join("") + "</tbody>";
}

function comparador() {
  const A = D.tecnico.find(t => t.tecnico === $("tecA").value), B = D.tecnico.find(t => t.tecnico === $("tecB").value);
  const pass = (t) => D.passagem.filter(p => p.tecnico === t.tecnico && !p.interino);
  const maisLonga = (t) => Math.max(...pass(t).map(p => p.em_aberto
    ? Math.round((new Date(D.data_corte) - new Date(p.inicio || p.primeiro_jogo)) / 864e5) : (p.dias ?? 0)));
  const linhas = [
    ["Nacionalidade", t => t.pais_nome], ["Clubes na Série A", t => t.clubes_lista],
    ["Jogos", t => fmt(t.jogos)], ["Aproveitamento", t => fmt(t.aproveitamento, 1) + "%"],
    ["Valor médio do elenco (Transfermarkt)", t => mi(t.valor_elenco_mi)],
    ["Pontos esperados por jogo (odds)", t => fmt(t.xpts_jogo, 2)], ["Pontos por jogo (real)", t => fmt(t.pontos / t.jogos, 2)],
    ["Pontos além do esperado, por jogo", t => sinal(t.pae_jogo)], ["Pontos além do esperado, total", t => sinal(t.pae_total, 1)],
    ["Trabalho mais longo (dias)", t => fmt(maisLonga(t))], ["Taças", t => fmt(t.titulos)]];
  const cab = (t) => `${av(t.tecnico, grupo(t), true)}<span>${t.tecnico}</span>`;
  $("cmp").innerHTML = `<div class="cmp-head"><span></span><span>${cab(A)}</span><span>${cab(B)}</span></div>` +
    linhas.map(([n, f]) => `<div class="cmp-row"><span>${n}</span><b>${f(A)}</b><b>${f(B)}</b></div>`).join("") +
    `<p class="note">${A.titulos_lista ? `<b>${A.tecnico}:</b> ${A.titulos_lista}. ` : ""}${B.titulos_lista ? `<b>${B.tecnico}:</b> ${B.titulos_lista}.` : ""}</p>`;
  for (const [t, id] of [[A, "cmpA"], [B, "cmpB"]]) {
    $(id + "-t").textContent = `Trabalhos de ${t.tecnico}`;
    $(id).innerHTML = "<thead><tr><th>Clube</th><th>Período</th><th>Jogos</th><th>Elenco</th><th>Aprov.</th><th>Além do esperado/jogo</th></tr></thead><tbody>" +
      pass(t).map(p => `<tr><td>${p.clube}</td><td class="small">${dataBR(p.inicio || p.primeiro_jogo)} – ${p.em_aberto ? "hoje" : dataBR(p.fim)}</td>
        <td>${p.jogos}</td><td>${mi(p.valor_elenco_mi)}</td><td>${fmt(p.aproveitamento, 1)}%</td><td>${sinal(p.pae_jogo)}</td></tr>`).join("") + "</tbody>";
  }
}

function bastidores() {
  $("testes").innerHTML = "<thead><tr><th>Teste</th><th>Resultado</th><th></th></tr></thead><tbody>" +
    D.qualidade.map(q => `<tr><td style="white-space:normal">${q.teste}</td><td>${q.valor}</td><td class="${q.ok ? "test-ok" : "test-no"}">${q.ok ? "✓" : "✗"}</td></tr>`).join("") + "</tbody>";
  $("fontes").innerHTML = "<thead><tr><th>Dado</th><th>Fonte</th><th>Volume</th></tr></thead><tbody>" +
    D.fontes.map(f => `<tr><td>${f.dado}</td><td><a href="${f.url}" target="_blank" rel="noopener">${f.fonte}</a></td><td>${f.volume}</td></tr>`).join("") + "</tbody>";
}

function creditosFotos() {
  const nomes = Object.keys(FOTOS).sort((a, b) => a.localeCompare(b));
  $("fotos-txt").innerHTML = t("fotos.texto", { n: nomes.length });
  $("fotos-lista").innerHTML = nomes.map(n => { const f = FOTOS[n];
    const lic = f.licenca_url ? `<a href="${esc(f.licenca_url)}" target="_blank" rel="noopener">${esc(f.licenca)}</a>` : esc(f.licenca);
    return `<li><b>${esc(n)}</b>: <a href="${esc(f.pagina)}" target="_blank" rel="noopener">foto</a> de ${esc(f.autor.slice(0, 80))}, ${lic}</li>`; }).join("");
}

// ---------------------------------------------------------------- gráficos
function grafico(el, opt) {
  charts[el]?.dispose();
  const node = $(el);
  if (!node) return;
  const c = echarts.init(node, null, { renderer: "svg" });
  charts[el] = c;
  c.setOption(Object.assign({
    animationDuration: 500,
    textStyle: { fontFamily: "Inter, system-ui", color: css("--text-secondary") },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
  }, opt));
}
const eixo = (extra = {}) => Object.assign({ splitLine: { lineStyle: { color: css("--grid") } }, axisLine: { lineStyle: { color: css("--grid") } },
  axisTick: { show: false }, axisLabel: { color: css("--text-secondary") }, nameTextStyle: { color: css("--text-muted") } }, extra);
const leg = () => ({ top: 0, left: 0, icon: "circle", itemWidth: 9, itemHeight: 9, textStyle: { color: css("--text-secondary") } });
const tipBase = (extra) => Object.assign({ backgroundColor: css("--surface-1"), borderColor: css("--border"),
  textStyle: { color: css("--text-primary"), fontSize: 13 }, extraCssText: "box-shadow: var(--shadow);" }, extra);
const grupos = () => filtro === "todos" ? ["est", "br"] : [filtro];
const barra = (g, dados, extra = {}) => Object.assign({ name: G[g].nome, type: "bar", data: dados, barMaxWidth: 26, barGap: "12%",
  itemStyle: { color: css(G[g].css), borderRadius: [4, 4, 0, 0] }, emphasis: { focus: "series" } }, extra);

function desenhar() {
  if (!D) return;
  const T = D.temporada, anos = T.map(r => String(r.temporada));

  grafico("ch-evolucao", { grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
    xAxis: eixo({ type: "category", data: anos, splitLine: { show: false } }), yAxis: eixo({ type: "value", minInterval: 1 }),
    series: [barra("est", T.map(r => r.tecnicos_estrangeiros), { label: { show: true, position: "top", color: css("--text-primary"), fontWeight: 600 } })],
    tooltip: tipBase({ trigger: "item", formatter: p => { const r = T[p.dataIndex];
      return `<b>${r.temporada}</b> · ${r.tecnicos_estrangeiros} estrangeiros, ${fmt(r.pct_jogos_estrangeiros, 0)}% dos jogos<br><span style="font-size:12px;white-space:normal;display:inline-block;max-width:320px">${(r.estrangeiros_lista || "").split(", ").sort().join(", ")}</span>`; } }) });

  // dispersão: força do elenco x pontos por jogo
  const P = D.passagem.filter(p => !p.interino && p.jogos >= 10 && passa(p));
  // rótulo direto só nos trabalhos mais citados (o mais longo de cada técnico/clube)
  const curto = { "Abel Ferreira": "Abel", "Jorge Jesus": "Jorge Jesus", "Artur Jorge": "Artur Jorge", "Leonardo Jardim": "Jardim",
    "Filipe Luís": "Filipe Luís", "Fernando Diniz": "Diniz", "Juan Pablo Vojvoda": "Vojvoda", "Rogério Ceni": "Ceni" };
  const rotulo = new Set(Object.keys(curto).map(t => {
    const ps = P.filter(p => p.tecnico === t);
    return ps.length ? ps.reduce((a, b) => b.jogos > a.jogos ? b : a).passagem_id : null;
  }));
  const porValor = regua === "valor";
  const xv = p => porValor ? p.valor_elenco_mi : p.xpts_jogo;
  const xs = D.passagem.filter(p => !p.interino && p.jogos >= 10).map(xv);
  const lo = Math.floor((Math.min(...xs) - 0.05) * 5) / 5, hi = Math.ceil((Math.max(...xs) + 0.05) * 5) / 5;   // múltiplos de 0,2
  $("sub-scatter").innerHTML = t(porValor ? "grafico.dispersao.sub.valor" : "grafico.dispersao.sub.odds");
  const largo = innerWidth > 600;
  const tam = (p) => (largo ? 12 : 7) + Math.sqrt(p.jogos) * (largo ? 1.3 : 0.6);   // área cresce com o número de jogos
  grafico("ch-scatter", { legend: leg(), labelLayout: { hideOverlap: true },
    grid: { left: 8, right: 24, top: 36, bottom: 30, containLabel: true },
    xAxis: porValor
      ? eixo({ type: "log", logBase: 2, name: t("grafico.dispersao.eixo_x.valor"), nameLocation: "middle", nameGap: 28,
          min: 2 ** Math.floor(Math.log2(Math.min(...xs))), max: 2 ** Math.ceil(Math.log2(Math.max(...xs))),
          axisLabel: { color: css("--text-secondary"), formatter: v => "€ " + fmt(v) } })
      : eixo({ type: "value", name: t("grafico.dispersao.eixo_x.odds"), nameLocation: "middle", nameGap: 28, min: lo, max: hi, interval: 0.2,
          axisLabel: { color: css("--text-secondary"), formatter: v => fmt(v, 1) } }),
    yAxis: eixo({ type: "value", scale: true, name: t("grafico.dispersao.eixo_y"), nameLocation: "middle", nameGap: 34,
      axisLabel: { color: css("--text-secondary"), formatter: v => fmt(v, 1) } }),
    // duas camadas por grupo com o mesmo nome (a legenda trata como uma): o anel colorido embaixo e a foto em cima
    series: grupos().flatMap(g => {
      const pg = P.filter(p => grupo(p) === g && xv(p) != null);
      return [{ name: G[g].nome, type: "scatter", silent: true, z: 1,
          data: pg.map(p => ({ value: [xv(p), p.pts_jogo], symbolSize: tam(p) + 4 })),
          itemStyle: { color: css(G[g].css), opacity: 1 } },
        { name: G[g].nome, type: "scatter", z: 2,
          data: pg.map(p => { const f = FOTOS[p.tecnico]?.foto;
            return { value: [xv(p), p.pts_jogo], p, symbolSize: tam(p), symbol: f ? "image://" + f : "circle",
              itemStyle: f ? {} : { color: css("--surface-2") },
              label: rotulo.has(p.passagem_id) && largo ? { show: true, formatter: `${curto[p.tecnico]} · ${p.clube}`, position: "right",
                color: css("--text-primary"), fontSize: 11, fontWeight: 600, distance: 8,
                textBorderColor: css("--surface-1"), textBorderWidth: 3 } : undefined }; }),
          itemStyle: { color: css(G[g].css) } }];
    })
      .concat(porValor ? [] : [{ type: "line", silent: true, data: [], markLine: { silent: true, symbol: "none", label: { show: true, formatter: "esperado = real", color: css("--text-muted"), fontSize: 11, position: "insideEndTop" },
        lineStyle: { color: css("--text-muted"), type: "dashed" }, data: [[{ coord: [lo, lo] }, { coord: [hi, hi] }]] } }]),
    tooltip: tipBase({ trigger: "item", formatter: q => { const p = q.data.p; if (!p) return "";
      const f = FOTOS[p.tecnico]?.foto;
      return `${f ? `<img src="${f}" alt="" width="44" height="44" style="float:left;margin:2px 10px 4px 0;border-radius:50%">` : ""}` +
        `<b>${p.tecnico}</b> <span style="opacity:.7">${p.pais_nome}</span><br>${p.clube} · ${p.temporadas}<br>` +
        `Elenco de ${mi(p.valor_elenco_mi)} (melhor ranking no ano: ${p.melhor_rank_valor}º)<br>` +
        `${p.jogos} jogos · ${fmt(p.aproveitamento, 1)}% de aproveitamento<br>Esperado ${fmt(p.xpts_jogo, 2)} · real ${fmt(p.pts_jogo, 2)} pts/jogo<br>` +
        `<b>${sinal(p.pae_jogo)}</b> além do esperado por jogo${p.titulos ? `<br>🏆 ${p.titulos_lista}` : ""}`; } }) });

  // por nível de elenco: com valor de mercado, aproveitamento; com odds, pontos acima do esperado (ponto + IC 95%)
  const F = porValor ? D.valor_vs_resultado : D.forca_vs_resultado;
  const kF = porValor ? "faixa_valor" : "faixa_forca", kM = porValor ? "aproveitamento" : "pae_jogo", kE = porValor ? "aproveitamento_ic95" : "pae_ic95";
  const faixas = [...new Set(F.map(r => r[kF]))];
  const nomeFaixa = f => f.slice(3);
  const fmtY = v => porValor ? fmt(v, 0) + "%" : sinal(v, 2);
  $("tit-faixa").innerHTML = t("grafico.faixa.titulo." + regua);
  $("sub-faixa").innerHTML = t("grafico.faixa.sub." + regua);
  const off = { est: -0.15, br: 0.15 };
  const ext = F.flatMap(r => [r[kM] - r[kE], r[kM] + r[kE]]);   // o eixo precisa caber o intervalo inteiro
  const passo = porValor ? 5 : 0.05;
  grafico("ch-faixa", { legend: leg(),
    xAxis: eixo({ type: "category", data: faixas.map(nomeFaixa), splitLine: { show: false } }),
    yAxis: eixo({ type: "value", min: Math.floor(Math.min(...ext) / passo) * passo, max: Math.ceil(Math.max(...ext) / passo) * passo,
      axisLabel: { color: css("--text-secondary"), formatter: fmtY } }),
    series: grupos().flatMap(g => {
      const linhas = faixas.map(f => F.find(r => r[kF] === f && grupo(r) === g));
      return [{ name: G[g].nome, type: "custom", renderItem: (params, api) => {
          const i = api.value(0), m = api.value(1), e = api.value(2);
          const a = api.coord([i, m - e]), b = api.coord([i, m + e]), c = api.coord([i, m]);
          const dx = api.size([1, 0])[0] * off[g];
          return { type: "group", children: [
            { type: "line", shape: { x1: c[0] + dx, y1: a[1], x2: c[0] + dx, y2: b[1] }, style: { stroke: css(G[g].css), lineWidth: 2 } },
            { type: "circle", shape: { cx: c[0] + dx, cy: c[1], r: 6 }, style: { fill: css(G[g].css), stroke: css("--surface-1"), lineWidth: 2 } }] };
        },
        itemStyle: { color: css(G[g].css) },
        data: linhas.map((r, i) => r ? { value: [i, r[kM], r[kE]], r } : null).filter(Boolean),
        encode: { x: 0, y: 1 } }];
    }).concat(porValor ? [] : [{ type: "line", data: [], silent: true, markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: css("--text-muted") }, data: [{ yAxis: 0 }] } }]),
    tooltip: tipBase({ trigger: "item", formatter: q => { const r = q.data?.r; if (!r) return "";
      return `<b>${G[grupo(r)].nome}</b> · elenco ${nomeFaixa(r[kF])}${r.valor_elenco_mi ? ` (média ${mi(r.valor_elenco_mi)})` : ""}<br>${fmt(r.jogos)} jogos, ${r.passagens} trabalhos<br>` +
        `<b>${fmt(r.aproveitamento, 1)}%</b> de aproveitamento${porValor ? ` (margem de erro: ${fmt(r.aproveitamento - r.aproveitamento_ic95, 1)} a ${fmt(r.aproveitamento + r.aproveitamento_ic95, 1)}%)` : ""}<br>` +
        `<b>${sinal(r.pae_jogo)}</b> além do esperado por jogo (margem de erro: ${sinal(r.pae_jogo - r.pae_ic95)} a ${sinal(r.pae_jogo + r.pae_ic95)})`; } }) });

  // títulos por força do elenco campeão
  const cats = ["1º", "2º", "3º", "4º a 6º", "7º ou pior"];
  const kR = porValor ? "rank_valor" : "rank_forca";
  const cat = r => r <= 3 ? r - 1 : r <= 6 ? 3 : 4;
  $("sub-titulos").innerHTML = t("grafico.titulos.sub." + regua);
  grafico("ch-titulos", { legend: leg(),
    xAxis: eixo({ type: "category", data: cats, splitLine: { show: false }, name: t("grafico.titulos.eixo." + regua), nameLocation: "middle", nameGap: 28 }),
    yAxis: eixo({ type: "value", minInterval: 1 }),
    series: grupos().map(g => barra(g, cats.map((_, i) => D.titulo.filter(t => grupo(t) === g && cat(t[kR]) === i).length))),
    tooltip: tipBase({ trigger: "axis", axisPointer: { type: "shadow" }, formatter: ps => `<b>Elenco ${ps[0].axisValue}</b><br>` +
      ps.map(p => `${p.marker} ${p.seriesName}: ${p.value} taça${p.value === 1 ? "" : "s"}`).join("<br>") +
      `<br><span style="font-size:12px;opacity:.75">${D.titulo.filter(t => cat(t[kR]) === ps[0].dataIndex && grupos().includes(grupo(t))).map(t => `${t.competicao} ${t.edicao} (${t.tecnico}, ${mi(t.valor_elenco_mi)})`).join("<br>")}</span>` }) });

  // valor médio do elenco recebido, por grupo e temporada (uma métrica, um eixo)
  grafico("ch-valor-temp", { legend: leg(),
    xAxis: eixo({ type: "category", data: anos, boundaryGap: false, splitLine: { show: false } }),
    yAxis: eixo({ type: "value", axisLabel: { color: css("--text-secondary"), formatter: v => "€ " + fmt(v) } }),
    series: grupos().map(g => ({ name: G[g].nome, type: "line", data: T.map(r => r[g === "est" ? "valor_estrangeiros_mi" : "valor_brasileiros_mi"]),
      symbol: "circle", symbolSize: 8, lineStyle: { width: 2, color: css(G[g].css) }, itemStyle: { color: css(G[g].css), borderColor: css("--surface-1"), borderWidth: 2 } })),
    tooltip: tipBase({ trigger: "axis", axisPointer: { type: "line", lineStyle: { color: css("--text-muted") } }, formatter: ps => `<b>${ps[0].axisValue}</b><br>` +
      ps.map(p => `${p.marker} ${p.seriesName}: elenco médio de ${mi(p.value)}`).join("<br>") }) });

  // duração
  const Du = D.duracao, fx = [...new Set(Du.map(r => r.faixa))];
  grafico("ch-duracao", { legend: leg(),
    xAxis: eixo({ type: "category", data: ["até 3 meses", "3–6 meses", "6–12 meses", "1–2 anos", "2+ anos"].slice(0, fx.length),
      splitLine: { show: false }, axisLabel: { color: css("--text-secondary"), interval: 0, fontSize: 11 } }),
    yAxis: eixo({ type: "value", axisLabel: { color: css("--text-secondary"), formatter: v => v + "%" } }),
    series: grupos().map(g => barra(g, fx.map(f => Du.find(r => r.faixa === f && grupo(r) === g)?.pct ?? 0))),
    tooltip: tipBase({ trigger: "axis", axisPointer: { type: "shadow" }, formatter: ps => `<b>${ps[0].axisValue}</b><br>` +
      ps.map(p => { const r = Du.find(x => x.faixa === fx[p.dataIndex] && G[grupo(x)].nome === p.seriesName);
        return `${p.marker} ${p.seriesName}: ${fmt(p.value, 1)}% (${r?.passagens ?? 0} trabalhos)`; }).join("<br>") }) });

  // PAE por temporada (uma métrica, dois grupos, um eixo)
  grafico("ch-temporada", { legend: leg(),
    xAxis: eixo({ type: "category", data: anos, boundaryGap: false, splitLine: { show: false } }),
    yAxis: eixo({ type: "value", axisLabel: { color: css("--text-secondary"), formatter: v => sinal(v, 2) } }),
    series: grupos().map(g => ({ name: G[g].nome, type: "line", data: T.map(r => r[g === "est" ? "pae_estrangeiros" : "pae_brasileiros"]),
      symbol: "circle", symbolSize: 8, lineStyle: { width: 2, color: css(G[g].css) }, itemStyle: { color: css(G[g].css), borderColor: css("--surface-1"), borderWidth: 2 } }))
      .concat([{ type: "line", data: [], silent: true, markLine: { silent: true, symbol: "none", label: { show: false }, lineStyle: { color: css("--text-muted") }, data: [{ yAxis: 0 }] } }]),
    tooltip: tipBase({ trigger: "axis", axisPointer: { type: "line", lineStyle: { color: css("--text-muted") } }, formatter: ps => { const r = T[ps[0].dataIndex];
      return `<b>${r.temporada}</b><br>` + ps.filter(p => p.seriesName).map(p => { const est = p.seriesName === G.est.nome;
        return `${p.marker} ${p.seriesName}: ${sinal(p.value)} além do esperado por jogo · ${fmt(est ? r.aprov_estrangeiros : r.aprov_brasileiros, 1)}% aprov.`; }).join("<br>"); } }) });

  gantt();
}

function gantt() {
  const id = $("clube").value;
  const P = D.passagem.filter(p => p.clube_id === id).sort((a, b) => (a.primeiro_jogo < b.primeiro_jogo ? -1 : 1));
  const ini = (p) => new Date(Math.max(new Date((p.inicio || p.primeiro_jogo) + "T12:00"), new Date("2019-01-01T12:00"))).getTime();
  const fim = (p) => new Date((p.em_aberto ? D.data_corte : (p.fim || p.ultimo_jogo)) + "T12:00").getTime();
  const nomes = P.map((p, i) => `${p.tecnico}${P.filter(q => q.tecnico === p.tecnico).length > 1 ? " (" + (P.filter((q, j) => q.tecnico === p.tecnico && j <= i).length) + ")" : ""}`);
  $("ch-gantt").style.height = Math.max(220, 34 * P.length + 60) + "px";
  charts["ch-gantt"]?.dispose(); delete charts["ch-gantt"];
  grafico("ch-gantt", { grid: { left: 8, right: 24, top: 16, bottom: 8, containLabel: true },
    xAxis: eixo({ type: "time", min: new Date("2019-01-01").getTime(), max: new Date(D.data_corte).getTime(),
      axisLabel: { color: css("--text-secondary"), formatter: v => String(new Date(v).getFullYear()) } }),
    yAxis: eixo({ type: "category", data: nomes, inverse: true, splitLine: { show: false }, axisLabel: { color: css("--text-primary"), fontSize: 12 } }),
    series: [{ type: "custom", renderItem: (params, api) => {
        const a = api.coord([api.value(1), api.value(0)]), b = api.coord([api.value(2), api.value(0)]);
        const h = api.size([0, 1])[1] * 0.6;
        return { type: "rect", shape: { x: a[0], y: a[1] - h / 2, width: Math.max(3, b[0] - a[0]), height: h, r: 4 }, style: api.style() };
      },
      encode: { x: [1, 2], y: 0 },
      data: P.map((p, i) => ({ value: [i, ini(p), fim(p)], p,
        itemStyle: { color: p.interino ? css("--text-muted") : css(G[grupo(p)].css) } })) }],
    tooltip: tipBase({ trigger: "item", formatter: q => { const p = q.data.p;
      return `<b>${p.tecnico}</b> <span style="opacity:.7">${p.pais_nome}${p.interino ? " · interino" : ""}</span><br>` +
        `${dataBR(p.inicio || p.primeiro_jogo)}${p.inicio_aproximado ? " (aprox.)" : ""} – ${p.em_aberto ? "em andamento" : dataBR(p.fim)}` +
        `${p.dias != null ? ` · ${fmt(p.dias)} dias` : ""}<br>${p.jogos} jogos de Série A · elenco de ${mi(p.valor_elenco_mi)}<br>${fmt(p.aproveitamento, 1)}% · ${sinal(p.pae_jogo)} além do esperado` +
        `${p.motivo_saida ? `<br><span style="opacity:.7">Saída: ${p.motivo_saida}</span>` : ""}${p.titulos ? `<br>🏆 ${p.titulos_lista}` : ""}`; } }) });
}
