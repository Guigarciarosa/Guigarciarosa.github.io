// Laboratório de tuning SQL: interface. O banco (SQLite em WebAssembly) roda em motor.worker.js.

// ---------- canal com o worker ----------
const motor = new Worker("motor.worker.js");
let seq = 0;
const pendentes = new Map();
motor.onmessage = ({ data }) => {
  const p = pendentes.get(data.id); pendentes.delete(data.id);
  data.ok ? p.ok(data.dados) : p.erro(new Error(data.erro));
};
const pedir = (tipo, args = {}) => new Promise((ok, erro) => {
  const id = ++seq; pendentes.set(id, { ok, erro }); motor.postMessage({ id, tipo, ...args });
});

// ---------- utilidades ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ms = (v) => v == null ? "–" : v < 0.1 ? fmt(v * 1000, 0) + " µs" : v < 10 ? fmt(v, 2) + " ms" : v < 1000 ? fmt(v, 0) + " ms" : fmt(v / 1000, 1) + " s";
const vezes = (a, b) => { const x = a / Math.max(b, 1e-4); return x >= 100 ? fmt(x, 0) : x >= 10 ? fmt(x, 0) : fmt(x, 1); };
const celula = (v) => v === null ? '<td class="muted">NULL</td>'
  : typeof v === "number" ? `<td>${Number.isInteger(v) ? v : fmt(v, 2)}</td>` : `<td class="txt">${esc(v)}</td>`;
const mb = (b) => fmt(b / 1048576, 1) + " MB";

// ---------- cenários ----------
const CENARIOS = [
  {
    id: "fk", titulo: "Índice na chave estrangeira", tag: "Índice simples",
    problema: "A tela \"Meus pedidos\" busca os pedidos de um cliente, do mais novo para o mais antigo. Sem índice em <code>cliente_id</code>, o banco lê os 600 mil pedidos para achar uns poucos e ainda ordena tudo numa área temporária.",
    sql: "SELECT id, data_pedido, status, valor\n  FROM pedidos\n WHERE cliente_id = 4217\n ORDER BY data_pedido DESC",
    correcao: ["CREATE INDEX ix_pedidos_cliente_data ON pedidos (cliente_id, data_pedido)"],
    licao: "Toda chave estrangeira consultada com frequência merece índice. Colocar a coluna do ORDER BY logo depois da coluna filtrada faz o índice já entregar as linhas na ordem, e o <code>USE TEMP B-TREE</code> some do plano.",
  },
  {
    id: "join", titulo: "JOIN com filtro e agregação", tag: "Join",
    problema: "O ranking dos maiores compradores de Cascavel. Sem índices, o banco varre a tabela de pedidos inteira e, para cada pedido, vai buscar o cliente para ver a cidade.",
    sql: "SELECT c.id, c.nome, count(*) AS pedidos, round(sum(p.valor), 2) AS total\n  FROM clientes c\n  JOIN pedidos p ON p.cliente_id = c.id\n WHERE c.cidade = 'Cascavel'\n GROUP BY c.id, c.nome\n ORDER BY total DESC\n LIMIT 10",
    correcao: ["CREATE INDEX ix_clientes_cidade ON clientes (cidade)", "CREATE INDEX ix_pedidos_cliente_valor ON pedidos (cliente_id, valor)"],
    licao: "Com um índice no filtro (<code>cidade</code>) o otimizador inverte a ordem do join: começa pelos ~4 mil clientes de Cascavel e, para cada um, lê só os pedidos dele num índice que já tem o <code>valor</code> (COVERING INDEX). A tabela de pedidos nem é tocada.",
  },
  {
    id: "sarg", titulo: "Função na coluna desliga o índice", tag: "Reescrita",
    problema: "O fechamento de julho/2025 usa <code>strftime('%Y-%m', data_pedido)</code>. Existe índice em <code>data_pedido</code>, mas o banco não pode usá-lo: ele teria que calcular a função em todas as linhas para saber quais são de julho.",
    preparar: ["CREATE INDEX ix_pedidos_data ON pedidos (data_pedido)"],
    sql: "SELECT count(*) AS pedidos, round(sum(valor), 2) AS total\n  FROM pedidos\n WHERE strftime('%Y-%m', data_pedido) = '2025-07'",
    sqlDepois: "SELECT count(*) AS pedidos, round(sum(valor), 2) AS total\n  FROM pedidos\n WHERE data_pedido >= '2025-07-01'\n   AND data_pedido <  '2025-08-01'",
    correcao: [],
    licao: "Escreva o filtro na coluna \"pura\" (consulta <em>SARGable</em>): um intervalo semiaberto (<code>&gt;=</code> início e <code>&lt;</code> início do mês seguinte) usa o índice e não tem problema com o último dia do mês. A correção aqui não é DDL, é reescrever a consulta.",
  },
  {
    id: "ordem", titulo: "Ordem das colunas no índice composto", tag: "Índice composto",
    problema: "Pedidos cancelados no 1º semestre de 2026. Já existe um índice em <code>(data_pedido, status)</code>, mas com o intervalo de datas na frente o banco percorre todos os pedidos do semestre e só depois olha o status.",
    preparar: ["CREATE INDEX ix_pedidos_data_status ON pedidos (data_pedido, status)"],
    sql: "SELECT count(*) AS cancelados, round(sum(valor), 2) AS total\n  FROM pedidos\n WHERE status = 'CANCELADO'\n   AND data_pedido BETWEEN '2026-01-01' AND '2026-06-30'",
    correcao: ["DROP INDEX ix_pedidos_data_status", "CREATE INDEX ix_pedidos_status_data ON pedidos (status, data_pedido)"],
    licao: "Regra de bolso: colunas comparadas por igualdade primeiro, a coluna de intervalo por último. Assim o trecho lido do índice é exatamente o que interessa (<code>status=? AND data_pedido&gt;? AND data_pedido&lt;?</code>).",
  },
  {
    id: "cobertura", titulo: "Índice de cobertura", tag: "Covering index",
    problema: "Faturamento de televendas por estado. O índice em <code>canal</code> acha as linhas certas, mas para cada uma o banco volta à tabela para buscar <code>uf</code> e <code>valor</code>, e ainda monta duas áreas temporárias.",
    preparar: ["CREATE INDEX ix_pedidos_canal ON pedidos (canal)"],
    sql: "SELECT uf, count(*) AS pedidos, round(sum(valor), 2) AS total\n  FROM pedidos\n WHERE canal = 'TELEVENDAS'\n GROUP BY uf\n ORDER BY total DESC",
    correcao: ["DROP INDEX ix_pedidos_canal", "CREATE INDEX ix_pedidos_canal_uf_valor ON pedidos (canal, uf, valor)"],
    licao: "Quando o índice tem todas as colunas que a consulta usa, a tabela nem é lida (<code>COVERING INDEX</code>), e como ele já vem ordenado por <code>uf</code> o GROUP BY sai de graça. O custo: índice maior e escrita um pouco mais lenta.",
  },
  {
    id: "expressao", titulo: "Índice de expressão", tag: "Índice funcional",
    problema: "O login procura o e-mail sem diferenciar maiúsculas: <code>lower(email) = ?</code>. O índice comum em <code>email</code> não serve para <code>lower(email)</code>, e o banco varre todos os clientes.",
    preparar: ["CREATE INDEX ix_clientes_email ON clientes (email)"],
    sql: "SELECT id, nome, cidade\n  FROM clientes\n WHERE lower(email) = 'eduarda.rodrigues24@exemplo.com'",
    correcao: ["CREATE INDEX ix_clientes_email_lower ON clientes (lower(email))"],
    licao: "Se a consulta sempre aplica a mesma função, indexe a expressão (no Oracle, <em>function-based index</em>). A alternativa é normalizar o dado na gravação e guardar o e-mail já em minúsculas.",
  },
  {
    id: "keyset", titulo: "Paginação: OFFSET x keyset", tag: "Reescrita",
    problema: "A página 25.001 de uma listagem com 20 itens por página. Com <code>OFFSET</code> o banco precisa ler e descartar 500 mil linhas antes de devolver as 20 pedidas, e fica mais lento a cada página.",
    sql: "SELECT id, cliente_id, data_pedido, valor\n  FROM pedidos\n ORDER BY id\n LIMIT 20 OFFSET 500000",
    sqlDepois: "SELECT id, cliente_id, data_pedido, valor\n  FROM pedidos\n WHERE id > 500000   -- último id da página anterior\n ORDER BY id\n LIMIT 20",
    correcao: [],
    licao: "Paginação por chave (<em>keyset</em> ou <em>seek</em>): a aplicação guarda o último id exibido e pede os próximos. O custo fica constante, seja na página 1 ou na 25.001.",
  },
];
const resultados = {};

// ---------- plano de execução ----------
function arvorePlano(plano) {
  if (!plano.length) return `<p class="small muted">Sem plano.</p>`;
  const filhos = new Map();
  for (const p of plano) { if (!filhos.has(p.pai)) filhos.set(p.pai, []); filhos.get(p.pai).push(p); }
  const classe = (d) => /^SCAN (?!.*COVERING)/.test(d) && !/CONSTANT/.test(d) ? "ruim"
    : /TEMP B-TREE/.test(d) ? "atencao" : /SEARCH|COVERING|PRIMARY KEY/.test(d) ? "bom" : "";
  const desenhar = (pai, nivel) => (filhos.get(pai) || []).map((p) =>
    `<div class="op ${classe(p.detalhe)}" style="--n:${nivel}">${esc(p.detalhe)}</div>` + desenhar(p.id, nivel + 1)).join("");
  return `<div class="plano">${desenhar(0, 0)}</div>`;
}

// ---------- cenários: interface ----------
function listaCenarios() {
  $("#lista-cenarios").innerHTML = CENARIOS.map((c, i) => {
    const r = resultados[c.id];
    return `<button data-c="${c.id}" aria-pressed="${i === 0}">
      <span class="n">${String(i + 1).padStart(2, "0")}</span>
      <span class="t">${c.titulo}<small>${c.tag}</small></span>
      <span class="x">${r ? vezes(r.antes.ms, r.depois.ms) + "×" : ""}</span></button>`;
  }).join("");
  $("#lista-cenarios").onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    abrirCenario(b.dataset.c);
  };
}

let atual = CENARIOS[0].id;
function abrirCenario(id) {
  atual = id;
  const c = CENARIOS.find((x) => x.id === id);
  document.querySelectorAll("#lista-cenarios button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.c === id));
  const correcao = c.sqlDepois
    ? `<p class="rotulo">Correção: reescrever a consulta</p><pre class="sql">${esc(c.sqlDepois)}</pre>`
    : `<p class="rotulo">Correção</p><pre class="sql">${esc(c.correcao.join(";\n"))};</pre>`;
  $("#cenario").innerHTML = `
    <div class="eyebrow">${c.tag}</div>
    <h3 class="cen-titulo">${c.titulo}</h3>
    <p class="muted">${c.problema}</p>
    ${c.preparar ? `<p class="rotulo">Estado inicial da base</p><pre class="sql">${esc(c.preparar.join(";\n"))};</pre>` : ""}
    <p class="rotulo">Consulta</p><pre class="sql">${esc(c.sql)}</pre>
    ${correcao}
    <button class="btn primary" id="rodar-cenario" ${pronto ? "" : "disabled"}>▶ Rodar antes e depois</button>
    <div id="res-cenario" style="margin-top:18px"></div>`;
  $("#rodar-cenario").onclick = () => rodarCenario(c);
  if (resultados[id]) mostrarResultado(c, resultados[id]);
}

async function rodarCenario(c, silencioso = false) {
  const alvo = $("#res-cenario"), botao = $("#rodar-cenario");
  if (!silencioso && botao) { botao.disabled = true; botao.textContent = "Rodando…"; }
  try {
    await pedir("limpar");
    if (c.preparar) await pedir("ddl", { sqls: c.preparar });
    const antes = await pedir("medir", { sql: c.sql });
    if (c.correcao.length) await pedir("ddl", { sqls: c.correcao });
    const depois = await pedir("medir", { sql: c.sqlDepois || c.sql });
    resultados[c.id] = { antes, depois };
    if (atual === c.id && !silencioso) mostrarResultado(c, resultados[c.id]);
    listaCenarios(); document.querySelectorAll("#lista-cenarios button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.c === atual));
    atualizarPainel();
  } catch (e) {
    if (alvo) alvo.innerHTML = `<p class="erro">${esc(e.message)}</p>`;
  } finally {
    if (!silencioso && $("#rodar-cenario")) { $("#rodar-cenario").disabled = false; $("#rodar-cenario").textContent = "▶ Rodar de novo"; }
  }
}

function mostrarResultado(c, r) {
  const lado = (rot, x, cls) => `
    <div class="card lado ${cls}">
      <div class="small muted">${rot}</div>
      <div class="tempo">${ms(x.ms)}</div>
      <div class="small muted">${fmt(x.linhas)} linha(s) · ${x.execucoes > 1 ? `média de ${fmt(x.execucoes)} execuções` : "1 execução"}</div>
      <p class="rotulo">Plano (EXPLAIN QUERY PLAN)</p>
      ${arvorePlano(x.plano)}
    </div>`;
  const ganho = r.antes.ms / Math.max(r.depois.ms, 1e-4);
  const largura = Math.max(2, Math.min(100, 100 / ganho));
  const tabela = r.depois.colunas.length ? `<div class="table-wrap" style="margin-top:14px;max-height:220px"><table>
      <tr>${r.depois.colunas.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>
      ${r.depois.amostra.slice(0, 10).map((l) => `<tr>${l.map(celula).join("")}</tr>`).join("")}
    </table></div>` : "";
  $("#res-cenario").innerHTML = `
    <div class="ganho"><b>${vezes(r.antes.ms, r.depois.ms)}× mais rápido</b>
      <div class="barras">
        <div><span>antes</span><i style="width:100%;background:var(--series-2)"></i><em>${ms(r.antes.ms)}</em></div>
        <div><span>depois</span><i style="width:${largura}%;background:var(--series-3)"></i><em>${ms(r.depois.ms)}</em></div>
      </div></div>
    <div class="grid grid-2" style="margin-top:14px">${lado("Antes", r.antes, "antes")}${lado("Depois", r.depois, "depois")}</div>
    ${tabela}
    <div class="licao"><b>Lição.</b> ${c.licao}</div>`;
}

// ---------- rodar todos + gráfico ----------
let grafico;
const BASE = 0.01; // 10 µs
const ponto = (v) => ({ value: Math.max(0.05, Math.log10(Math.max(v, BASE) / BASE)), ms: v });
async function rodarTodos() {
  const b = $("#rodar-todos"); b.disabled = true;
  for (const [i, c] of CENARIOS.entries()) {
    b.textContent = `Rodando ${i + 1}/${CENARIOS.length}…`;
    await rodarCenario(c, true);
  }
  b.textContent = "▶ Rodar todos de novo"; b.disabled = false;
  abrirCenario(atual);
  desenharResumo();
}

function desenharResumo() {
  const feitos = CENARIOS.filter((c) => resultados[c.id]);
  if (!feitos.length) return;
  $("#resumo-vazio").hidden = true;
  const no = $("#ch-resumo"); no.hidden = false;
  grafico = grafico || echarts.init(no, null, { renderer: "svg" });
  const cor = (v) => css(v);
  grafico.setOption({
    animationDuration: 500,
    grid: { left: 8, right: 70, top: 30, bottom: 8, containLabel: true },
    legend: { top: 0, left: 0, textStyle: { color: cor("--text-secondary") }, itemWidth: 12, itemHeight: 12 },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" },
      formatter: (ps) => `<b>${ps[0].name}</b><br>` + ps.map((p) => `${p.marker}${p.seriesName}: ${ms(p.data.ms)}`).join("<br>") },
    // escala log manual (barras partem de 10 µs): x = log10(ms / 0,01)
    xAxis: { type: "value", min: 0, max: (e) => Math.ceil(e.max), interval: 1,
      axisLabel: { color: cor("--text-muted"), formatter: (v) => ms(BASE * 10 ** v) },
      splitLine: { lineStyle: { color: cor("--grid") } } },
    yAxis: { type: "category", inverse: true, data: feitos.map((c) => c.titulo),
      axisLabel: { color: cor("--text-secondary"), width: 170, overflow: "truncate" }, axisLine: { lineStyle: { color: cor("--border") } } },
    series: [
      { name: "Antes", type: "bar", data: feitos.map((c) => ponto(resultados[c.id].antes.ms)), itemStyle: { color: cor("--series-2"), borderRadius: 3 }, barGap: "15%" },
      { name: "Depois", type: "bar", data: feitos.map((c) => ponto(resultados[c.id].depois.ms)), itemStyle: { color: cor("--series-3"), borderRadius: 3 },
        label: { show: true, position: "right", color: cor("--text-primary"), fontWeight: 600,
          formatter: (p) => vezes(resultados[feitos[p.dataIndex].id].antes.ms, resultados[feitos[p.dataIndex].id].depois.ms) + "×" } },
    ],
  }, true);
}
window.addEventListener("temamudou", desenharResumo);
window.addEventListener("resize", () => grafico && grafico.resize());

// ---------- console ----------
const EXEMPLOS = {
  "Explorar a base": "SELECT status, canal, count(*) AS pedidos, round(avg(valor), 2) AS ticket_medio\n  FROM pedidos\n GROUP BY status, canal\n ORDER BY pedidos DESC;",
  "Faturamento mensal (janela)": "SELECT substr(data_pedido, 1, 7) AS mes,\n       round(sum(valor), 2) AS faturamento,\n       round(sum(sum(valor)) OVER (ORDER BY substr(data_pedido, 1, 7)), 2) AS acumulado\n  FROM pedidos\n WHERE status = 'ENTREGUE'\n GROUP BY mes\n ORDER BY mes;",
  "Criar índice e comparar": "-- rode uma vez, crie o índice e rode de novo: compare o tempo e o plano\nSELECT count(*) FROM pedidos WHERE uf = 'PR' AND status = 'DEVOLVIDO';\n-- CREATE INDEX ix_pedidos_uf_status ON pedidos (uf, status);",
  "Estatísticas do otimizador": "ANALYZE;\nSELECT * FROM sqlite_stat1;",
  "Clientes sem pedido (anti-join)": "SELECT count(*) AS clientes_sem_pedido\n  FROM clientes c\n WHERE NOT EXISTS (SELECT 1 FROM pedidos p WHERE p.cliente_id = c.id);",
  "Índices e tamanho": "SELECT name, tbl_name, sql FROM sqlite_schema WHERE type = 'index';",
};

async function executarConsole() {
  const sql = $("#editor").value, saida = $("#saida"), b = $("#executar");
  b.disabled = true; b.textContent = "Executando…";
  try {
    const r = await pedir("consulta", { sql });
    const log = r.passos.map((p) => `<div class="passo"><code>${esc(p.sql.split("\n")[0].slice(0, 90))}${p.sql.length > 90 ? "…" : ""}</code><span>${ms(p.ms)} · ${p.alteradas != null ? `${fmt(p.alteradas)} alterada(s)` : `${fmt(p.linhas)} linha(s)`}</span></div>`).join("");
    let html = `<div class="log">${log || '<span class="muted small">Nada para executar.</span>'}</div>`;
    if (r.ultimo) {
      const u = r.ultimo;
      if (u.plano.length) html += `<p class="rotulo">Plano da última consulta</p>${arvorePlano(u.plano)}`;
      html += `<div class="table-wrap" style="margin-top:12px;max-height:360px"><table>
        <tr>${u.colunas.map((k) => `<th>${esc(k)}</th>`).join("")}</tr>
        ${u.linhas.map((l) => `<tr>${l.map(celula).join("")}</tr>`).join("")}
      </table></div>${u.total > u.linhas.length ? `<p class="small muted">Mostrando ${fmt(u.linhas.length)} de ${fmt(u.total)} linhas.</p>` : ""}`;
    }
    saida.innerHTML = html;
  } catch (e) {
    saida.innerHTML = `<p class="erro">${esc(e.message)}</p>`;
  } finally {
    b.disabled = false; b.textContent = "▶ Executar";
    atualizarPainel();
  }
}

// ---------- dicionário e top SQL ----------
async function atualizarPainel() {
  const [dic, top] = await Promise.all([pedir("dicionario"), pedir("topsql")]);
  $("#k-bytes").textContent = mb(dic.bytes);
  const indices = dic.objetos.filter((o) => o.tipo === "index");
  $("#dicionario").innerHTML = `<table>
    <tr><th>Objeto</th><th>Tipo</th><th>Tabela</th><th>Linhas</th><th>Definição</th></tr>
    ${dic.objetos.map((o) => `<tr><td><b>${esc(o.nome)}</b></td><td class="txt">${o.tipo === "table" ? "tabela" : "índice"}</td><td class="txt">${esc(o.tabela)}</td>
      <td>${o.linhas != null ? fmt(o.linhas) : ""}</td><td class="ddl">${esc((o.sql || "(automático)").replace(/\s+/g, " ").slice(0, 110))}</td></tr>`).join("")}
  </table>`;
  $("#n-indices").textContent = indices.length ? `${indices.length} índice(s) criado(s)` : "nenhum índice criado";
  $("#topsql").innerHTML = top.length ? `<table>
    <tr><th>SQL normalizado</th><th>Execuções</th><th>Tempo total</th><th>Por execução</th><th>Linhas</th><th>Leitura</th></tr>
    ${top.map((t) => `<tr><td class="ddl" title="${esc(t.plano)}">${esc(t.sql.slice(0, 120))}</td><td>${fmt(t.exec)}</td><td>${ms(t.total)}</td>
      <td>${ms(t.total / t.exec)}</td><td>${fmt(t.linhas)}</td>
      <td>${t.fullScan ? '<span class="pill ruim">full scan</span>' : '<span class="pill bom">índice</span>'}</td></tr>`).join("")}
  </table>` : `<p class="small muted" style="padding:14px">Rode um cenário ou uma consulta no console.</p>`;
}

// ---------- início ----------
let pronto = false;
async function iniciar() {
  listaCenarios(); abrirCenario(atual);
  const sel = $("#exemplos");
  sel.innerHTML = `<option value="">Exemplos…</option>` + Object.keys(EXEMPLOS).map((k) => `<option>${k}</option>`).join("");
  sel.onchange = () => { if (sel.value) $("#editor").value = EXEMPLOS[sel.value]; sel.value = ""; };
  $("#editor").value = EXEMPLOS["Explorar a base"];
  $("#editor").addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); executarConsole(); } });
  $("#executar").onclick = executarConsole;
  $("#rodar-todos").onclick = rodarTodos;
  $("#recarregar").onclick = carregar;
  await carregar();
}

async function carregar() {
  pronto = false;
  document.querySelectorAll("#executar,#rodar-todos,#rodar-cenario,#recarregar").forEach((b) => b && (b.disabled = true));
  $("#status").textContent = "gerando 600 mil pedidos no seu navegador…";
  try {
    const r = await pedir("carregar", { clientes: 60000, pedidos: 600000 });
    $("#k-pedidos").textContent = fmt(r.pedidos);
    $("#k-clientes").textContent = fmt(r.clientes);
    $("#k-carga").textContent = fmt(r.ms / 1000, 1) + " s";
    $("#status").textContent = `SQLite ${r.versao} em WebAssembly · pronto`;
    pronto = true;
    for (const k in resultados) delete resultados[k];
    listaCenarios(); abrirCenario(atual);
    document.querySelectorAll("#executar,#rodar-todos,#rodar-cenario,#recarregar").forEach((b) => b && (b.disabled = false));
    atualizarPainel();
  } catch (e) {
    $("#status").textContent = "erro ao iniciar o banco: " + e.message;
  }
}

iniciar();
