// Projeto Oracle: lê data/oracle_dba.json (gerado por engenharia/oracle-dba/executar.py) e monta a página.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ms = (v) => v < 1 ? fmt(v, 2) + " ms" : v < 1000 ? fmt(v, v < 10 ? 1 : 0) + " ms" : fmt(v / 1000, 1) + " s";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

$("#logo-oracle").innerHTML = `<path fill="#C74634" d="${LOGOS.oracle.d}"/>`;

const ARQUIVOS = [
  ["01_schema.sql", "sql/01_schema.sql"],
  ["02_pkg_auditoria.sql", "sql/02_pkg_auditoria.sql"],
  ["03_pkg_conta.sql", "sql/03_pkg_conta.sql"],
  ["04_carga.sql", "sql/04_carga.sql"],
  ["test_pkg_conta.sql", "testes/test_pkg_conta.sql"],
  ["checkup.sql", "dba/checkup.sql"],
  ["00_usuario.sql", "sql/00_usuario.sql"],
  ["executar.py", "executar.py"],
  ["docker-compose.yml", "docker-compose.yml"],
];

let R; // relatório
const graficos = [];
const grafico = (id) => { const g = echarts.init(document.getElementById(id), null, { renderer: "svg" }); graficos.push(g); return g; };
const eixo = () => ({ axisLabel: { color: css("--text-muted") }, axisLine: { lineStyle: { color: css("--border") } }, splitLine: { lineStyle: { color: css("--grid") } } });

fetch("../../data/oracle_dba.json").then((r) => r.json()).then((d) => { R = d; montar(); });

function montar() {
  const d = R, quando = new Date(d.gerado_em);
  $("#gerado").textContent = `relatório gerado em ${quando.toLocaleDateString("pt-BR")} às ${quando.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}, em ${fmt(d.duracao_s, 0)} s`;
  $("#versao").innerHTML = esc(d.versao.split("\n")[0]).replace(" - ", "<br>");

  const ok = d.testes.filter((t) => t.ok).length, pc = d.concorrencia.pacote;
  const kpi = (v, rot, sub) => `<div class="card kpi"><div class="label">${rot}</div><div class="value">${v}</div><div class="delta">${sub}</div></div>`;
  $("#kpis").innerHTML =
    kpi(fmt(d.carga.lancamentos), "Lançamentos", `em ${fmt(d.carga.contas)} contas de ${fmt(d.carga.clientes)} clientes`) +
    kpi(fmt(d.carga.particoes), "Partições", "criadas sozinhas pelo INTERVAL mensal") +
    kpi(`${ok}/${d.testes.length}`, "Testes PL/SQL", ok === d.testes.length ? "todos passando" : `<b style="color:var(--series-2)">${d.testes.length - ok} falhando</b>`) +
    kpi(fmt(pc.tps, 0), "Transferências/s", `${pc.sessoes} sessões em paralelo, ${pc.divergencias} divergência(s) na conciliação`);

  $("#lista-testes").innerHTML = d.testes.map((t) => `<div class="teste"><span class="st ${t.ok ? "ok" : "falha"}">${t.ok ? "OK" : "FALHA"}</span>
    <span>${esc(t.nome.charAt(0).toUpperCase() + t.nome.slice(1))}${t.msg ? ` <span class="small muted">(${esc(t.msg)})</span>` : ""}</span></div>`).join("");

  montarPlanos();
  montarConcorrencia();
  montarCheckup();
  montarCodigo();
  desenhar();
}

function montarPlanos() {
  $("#lista-planos").innerHTML = R.planos.map((p, i) => {
    const lado = (rot, x, cor) => `
      <div class="card lado">
        <div class="small muted">${rot}</div>
        <div style="display:flex;gap:26px;flex-wrap:wrap;margin:4px 0 8px">
          <div><div class="tempo" style="color:var(${cor})">${fmt(x.buffer_gets)}</div><div class="small muted">buffers lidos</div></div>
          <div><div class="tempo">${ms(x.ms)}</div><div class="small muted">mediana de 5 execuções</div></div>
        </div>
        <div class="plano">${x.operacoes.map((o) => {
          const n = (o.match(/^\s*/)[0].length - 1);
          const cls = /FULL|RANGE ALL/.test(o) ? "ruim" : /INDEX|SINGLE/.test(o) ? "bom" : "";
          return `<div class="op ${cls}" style="--n:${Math.max(0, n)}">${esc(o.trim())}</div>`;
        }).join("")}</div>
        <details style="margin-top:10px"><summary class="small muted" style="cursor:pointer">Saída completa do DBMS_XPLAN</summary>
          <pre class="plano-txt">${esc(x.plano.join("\n"))}</pre></details>
      </div>`;
    const g = p.antes.buffer_gets / Math.max(1, p.depois.buffer_gets);
    return `<div style="margin-top:30px">
      <div class="eyebrow">Caso ${i + 1}</div>
      <h3 class="cen-titulo">${esc(p.titulo)}</h3>
      <p class="muted">${esc(p.descricao)}</p>
      <div class="grid grid-2">
        <div><p class="rotulo">Consulta</p><pre class="sql">${esc(p.sql.replace("/*+ GATHER_PLAN_STATISTICS */ ", ""))}</pre></div>
        <div><p class="rotulo">${p.sql_depois ? "Correção: reescrita" : "Correção"}</p><pre class="sql">${esc(p.sql_depois ? p.sql_depois.replace("/*+ GATHER_PLAN_STATISTICS */ ", "") : p.ddl_depois.join(";\n") + ";")}</pre></div>
      </div>
      <div class="ganho"><b>${fmt(g, g < 10 ? 1 : 0)}× menos blocos</b>
        <div class="barras">
          <div><span>antes</span><i style="width:100%;background:var(--series-2)"></i><em>${fmt(p.antes.buffer_gets)}</em></div>
          <div><span>depois</span><i style="width:${Math.max(1, 100 / g)}%;background:var(--series-3)"></i><em>${fmt(p.depois.buffer_gets)}</em></div>
        </div></div>
      <div class="grid grid-2" style="margin-top:14px">${lado("Antes", p.antes, "--series-2")}${lado("Depois", p.depois, "--series-3")}</div>
    </div>`;
  }).join("");
}

function montarConcorrencia() {
  const c = R.concorrencia;
  const card = (tit, x, destaque) => `<div class="card">
    <div class="eyebrow" style="color:var(${destaque})">${tit}</div>
    <div class="big-number" style="font-size:3.4rem;color:var(${destaque})">${fmt(x.deadlocks)}</div>
    <div class="small muted">deadlocks (ORA-00060) em ${fmt(x.tentativas)} tentativas</div>
    <div class="stat-row" style="margin-top:14px">
      <div class="stat"><b>${fmt(x.ok)}</b><span>concluídas</span></div>
      <div class="stat"><b>${fmt(x.segundos, 1)} s</b><span>duração</span></div>
    </div>
    <p class="small muted" style="margin:10px 0 0">${x.soma_preservada ? "✔ soma dos saldos preservada" : "✖ soma dos saldos mudou"}</p></div>`;
  const p = c.pacote;
  $("#conc").innerHTML = card("Trava a origem primeiro", c.sem_ordem, "--series-2") + card("Trava o menor id primeiro", c.com_ordem, "--series-3") +
    `<div class="card"><div class="eyebrow">pkg_conta.transferir sob carga</div>
      <div class="big-number" style="font-size:3.4rem">${fmt(p.tps, 0)}</div>
      <div class="small muted">transferências por segundo, ${p.sessoes} sessões sorteando entre 50 contas</div>
      <div class="stat-row" style="margin-top:14px">
        <div class="stat"><b>${fmt(p.ok)}</b><span>concluídas</span></div>
        <div class="stat"><b>${fmt(p.saldo_insuficiente)}</b><span>recusadas por saldo</span></div>
      </div>
      <p class="small muted" style="margin:10px 0 0">${p.erros} erro(s) inesperado(s) · ${p.divergencias} divergência(s) na conciliação</p></div>`;
}

const DESCRICOES = {
  tablespaces: "Ocupação de cada tablespace em relação ao máximo que ele pode crescer (autoextend).",
  segmentos: "Onde o espaço está: tabela de lançamentos e seus índices, somando as partições.",
  top_sql: "As instruções do schema que mais consumiram tempo. O bloco do teste de deadlock lidera: tempo esperando lock, não CPU.",
  esperas: "Eventos de espera do banco desde que subiu. 'enq: TX - row lock contention' é a fila de lock do teste de concorrência.",
  indices: "Altura (BLEVEL), folhas e clustering factor. Clustering factor perto do número de blocos da tabela = índice bem ordenado em relação aos dados.",
  fk_sem_indice: "Chaves estrangeiras sem índice causam lock da tabela filha inteira ao alterar o pai. Vazio é o resultado esperado.",
  estatisticas: "Estatísticas do otimizador por tabela. 'YES' em desatualizada indica que a tabela mudou mais de 10% desde a última coleta.",
  invalidos: "Objetos que não compilam. Vazio é o resultado esperado.",
  objetos: "Inventário do schema por tipo de objeto.",
  auditoria: "Eventos gravados pela auditoria (trigger e transação autônoma).",
  parametros: "Parâmetros de memória e limites da instância.",
};

function montarCheckup() {
  const chaves = Object.keys(R.checkup).filter((k) => !["versao", "particoes"].includes(k));
  const abrir = (k) => {
    const b = R.checkup[k];
    document.querySelectorAll("#abas-checkup button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.k === k));
    $("#desc-checkup").textContent = DESCRICOES[k] || "";
    const num = (v) => typeof v === "number";
    $("#tabela-checkup").innerHTML = b.linhas.length ? `<table>
      <tr>${b.colunas.map((c) => `<th>${esc(c.replace(/_/g, " "))}</th>`).join("")}</tr>
      ${b.linhas.map((l) => `<tr>${l.map((v, i) => num(v) ? `<td>${fmt(v, Number.isInteger(v) ? 0 : 2)}</td>`
        : `<td class="${b.colunas[i] === "sql_texto" ? "ddl" : "txt"}">${esc(v ?? "–")}</td>`).join("")}</tr>`).join("")}
    </table>` : `<p style="padding:14px;margin:0" class="small"><b style="color:var(--series-3)">✔ Nenhuma linha.</b> <span class="muted">Nada a corrigir aqui.</span></p>`;
  };
  $("#abas-checkup").innerHTML = chaves.map((k) => `<button data-k="${k}">${esc(R.checkup[k].titulo)}</button>`).join("");
  $("#abas-checkup").onclick = (e) => { const b = e.target.closest("button"); if (b) abrir(b.dataset.k); };
  abrir("top_sql");
}

function montarCodigo() {
  const abrir = (i) => {
    document.querySelectorAll("#abas-codigo button").forEach((x, j) => x.setAttribute("aria-pressed", i === j));
    fetch("../../engenharia/oracle-dba/" + ARQUIVOS[i][1]).then((r) => r.ok ? r.text() : "Arquivo não encontrado.")
      .then((t) => { $("#codigo-fonte").textContent = t; });
  };
  $("#abas-codigo").innerHTML = ARQUIVOS.map(([n]) => `<button class="mono-tag">${n}</button>`).join("");
  $("#abas-codigo").onclick = (e) => { const b = e.target.closest("button"); if (b) abrir([...b.parentNode.children].indexOf(b)); };
  abrir(2);
}

function desenhar() {
  graficos.splice(0).forEach((g) => g.dispose());
  const et = R.etapas;
  grafico("ch-etapas").setOption({
    grid: { left: 8, right: 60, top: 8, bottom: 8, containLabel: true },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v) => ms(v) },
    xAxis: { type: "value", ...eixo(), axisLabel: { color: css("--text-muted"), formatter: (v) => fmt(v / 1000, 0) + " s" } },
    yAxis: { type: "category", inverse: true, data: et.map((e) => e.nome.replace(/ \(.*\)/, "")), ...eixo(), axisLabel: { color: css("--text-secondary"), width: 190, overflow: "truncate" } },
    series: [{ type: "bar", data: et.map((e) => e.ms), itemStyle: { color: "#C74634", borderRadius: 3 }, barWidth: "55%",
      label: { show: true, position: "right", color: css("--text-primary"), formatter: (p) => ms(p.value) } }],
  });
  const part = R.checkup.particoes.linhas.filter((l) => l[1] > 1); // posição 1 = partição inicial (antes de 2025)
  const mes = (pos) => { const m = pos - 2; return MESES[m % 12] + "/" + String(25 + Math.floor(m / 12)); };
  grafico("ch-particoes").setOption({
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" },
      formatter: (ps) => { const l = part[ps[0].dataIndex]; return `<b>${mes(l[1])}</b> · ${esc(l[0])}<br>${fmt(l[2])} linhas · ${fmt(l[3])} blocos`; } },
    xAxis: { type: "category", data: part.map((l) => mes(l[1])), ...eixo(), axisLabel: { color: css("--text-muted"), interval: 1 } },
    yAxis: { type: "value", ...eixo(), axisLabel: { color: css("--text-muted"), formatter: (v) => fmt(v / 1000, 0) + " mil" } },
    series: [{ type: "bar", data: part.map((l) => l[2]), itemStyle: { color: "#C74634", borderRadius: [3, 3, 0, 0] } }],
  });
}
window.addEventListener("temamudou", () => R && desenhar());
window.addEventListener("resize", () => graficos.forEach((g) => g.resize()));
