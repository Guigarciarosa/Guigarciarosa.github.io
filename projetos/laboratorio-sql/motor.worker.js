// Motor do laboratório: SQLite (sql.js / WebAssembly) rodando num Web Worker, fora da thread da página.
// Recebe mensagens { id, tipo, ...args } e responde { id, ok, dados | erro }.
importScripts("../../assets/vendor/sqljs/sql-wasm.js");

let db = null;
const LOG = new Map(); // "top SQL" da sessão, agrupado pelo SQL normalizado (literais viram "?")

const iniciar = initSqlJs({ locateFile: (f) => "../../assets/vendor/sqljs/" + f });

const agora = () => performance.now();
const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function plano(sql) {
  try {
    const r = db.exec("EXPLAIN QUERY PLAN " + sql);
    return r.length ? r[0].values.map(([id, pai, , detalhe]) => ({ id, pai, detalhe })) : [];
  } catch (e) { return []; }
}

function registrar(stmt, sql, ms, linhas, pl) {
  let chave = sql.trim();
  try { chave = stmt.getNormalizedSQL() || chave; } catch (e) {}
  const r = LOG.get(chave) || { sql: chave, exec: 0, total: 0, max: 0, linhas: 0, fullScan: false };
  r.exec++; r.total += ms; r.max = Math.max(r.max, ms); r.linhas += linhas;
  r.fullScan = pl.some((p) => /^SCAN (?!.*USING)/.test(p.detalhe) && !/CONSTANT ROW/.test(p.detalhe));
  r.plano = pl.map((p) => p.detalhe).join(" · ");
  LOG.set(chave, r);
}

// Executa um SELECT várias vezes e devolve o tempo por execução, o plano e uma amostra das linhas.
// Consultas rápidas (< 5 ms) rodam em lote até somar ~40 ms, porque o relógio do navegador
// tem resolução de ~0,1 ms: o tempo informado é a média do lote.
function medir(sql, rep = 5, limiteAmostra = 50) {
  const stmt = db.prepare(sql);
  const pl = plano(sql);
  let colunas = [], amostra = [], linhas = 0;
  const rodar = (guardar) => {
    let n = 0;
    while (stmt.step()) { if (guardar && n < limiteAmostra) amostra.push(stmt.get()); n++; }
    stmt.reset();
    return n;
  };
  try {
    let t0 = agora();
    linhas = rodar(true);
    const primeira = agora() - t0;
    colunas = stmt.getColumnNames();
    let ms, execucoes;
    if (primeira > 1200) { ms = primeira; execucoes = 1; }
    else if (primeira >= 5) {
      const tempos = [];
      for (let i = 0; i < rep; i++) { t0 = agora(); rodar(false); tempos.push(agora() - t0); }
      ms = mediana(tempos); execucoes = rep;
    } else {
      let k = 0; t0 = agora();
      while (k < 3000 && (k < 5 || agora() - t0 < 40)) { rodar(false); k++; }
      ms = (agora() - t0) / k; execucoes = k;
    }
    registrar(stmt, sql, ms, linhas, pl);
    return { ms, execucoes, linhas, colunas, amostra, plano: pl };
  } finally { stmt.free(); }
}

function executarDDL(lista) { for (const s of lista) db.run(s); }

// Gera a base de exemplo inteira em SQL (CTE recursiva), sem laço em JavaScript.
function carregar({ clientes = 60000, pedidos = 600000 }) {
  const t0 = agora();
  if (db) db.close();
  db = new SQL.Database();
  LOG.clear();
  db.run(`
    PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -65536;
    CREATE TABLE nomes(i INTEGER PRIMARY KEY, v TEXT);
    CREATE TABLE sobrenomes(i INTEGER PRIMARY KEY, v TEXT);
    CREATE TABLE cidades(i INTEGER PRIMARY KEY, cidade TEXT, uf TEXT, peso INTEGER);
    INSERT INTO nomes(i, v) VALUES ${["Ana","Bruno","Carla","Diego","Eduarda","Felipe","Gabriela","Heitor","Isabela","João","Larissa","Marcos","Natália","Otávio","Paula","Rafael","Sofia","Thiago","Vitória","William"].map((n, i) => `(${i},'${n}')`).join(",")};
    INSERT INTO sobrenomes(i, v) VALUES ${["Silva","Souza","Oliveira","Santos","Pereira","Lima","Carvalho","Ferreira","Rodrigues","Almeida","Costa","Gomes","Martins","Rocha","Ribeiro","Dias"].map((n, i) => `(${i},'${n}')`).join(",")};
    INSERT INTO cidades(i, cidade, uf) VALUES ${[["São Paulo","SP"],["Campinas","SP"],["Rio de Janeiro","RJ"],["Belo Horizonte","MG"],["Curitiba","PR"],["Cascavel","PR"],["Londrina","PR"],["Porto Alegre","RS"],["Florianópolis","SC"],["Salvador","BA"],["Recife","PE"],["Fortaleza","CE"],["Goiânia","GO"],["Brasília","DF"],["Manaus","AM"],["Belém","PA"]].map(([c, u], i) => `(${i},'${c}','${u}')`).join(",")};

    CREATE TABLE clientes (
      id         INTEGER PRIMARY KEY,
      nome       TEXT NOT NULL,
      email      TEXT NOT NULL,
      cidade     TEXT NOT NULL,
      uf         TEXT NOT NULL,
      criado_em  TEXT NOT NULL
    );
    CREATE TABLE pedidos (
      id           INTEGER PRIMARY KEY,
      cliente_id   INTEGER NOT NULL REFERENCES clientes(id),
      data_pedido  TEXT NOT NULL,          -- AAAA-MM-DD
      status       TEXT NOT NULL,
      canal        TEXT NOT NULL,
      uf           TEXT NOT NULL,
      valor        REAL NOT NULL
    );`);
  db.run(`
    INSERT INTO clientes
    WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${clientes}),
    sorteio AS MATERIALIZED (SELECT i, i % 20 AS rn, (i * 7) % 16 AS rs,
                                    abs(random()) % 16 AS rc, abs(random()) % 2800 AS dia FROM s)
    SELECT t.i,
           n.v || ' ' || sb.v,
           -- e-mails com caixa misturada, para o cenário de índice por expressão
           CASE WHEN t.i % 3 = 0 THEN n.v ELSE lower(n.v) END || '.' || lower(sb.v) || t.i || '@exemplo.com',
           c.cidade, c.uf,
           date('2019-01-01', '+' || t.dia || ' days')
    FROM sorteio t
    JOIN nomes n       ON n.i  = t.rn
    JOIN sobrenomes sb ON sb.i = t.rs
    JOIN cidades c     ON c.i  = t.rc
    ORDER BY t.i;`);
  db.run(`
    INSERT INTO pedidos
    WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < ${pedidos}),
    base AS MATERIALIZED (SELECT i, 1 + abs(random()) % ${clientes} AS cli, abs(random()) % 100 AS r1, abs(random()) % 100 AS r2,
                    abs(random()) % 1096 AS dia, abs(random()) % 100000 AS r3 FROM s)
    SELECT b.i, b.cli,
           date('2024-01-01', '+' || b.dia || ' days'),
           CASE WHEN b.r1 < 84 THEN 'ENTREGUE' WHEN b.r1 < 90 THEN 'PENDENTE' WHEN b.r1 < 96 THEN 'DEVOLVIDO' ELSE 'CANCELADO' END,
           CASE WHEN b.r2 < 55 THEN 'SITE' WHEN b.r2 < 85 THEN 'APP' WHEN b.r2 < 95 THEN 'MARKETPLACE' ELSE 'TELEVENDAS' END,
           c.uf,
           round(19.9 + (b.r3 * b.r3) / 20000000.0, 2)
    FROM base b JOIN clientes c ON c.id = b.cli
    ORDER BY b.i;
    DROP TABLE nomes; DROP TABLE sobrenomes; DROP TABLE cidades;`);
  const bytes = db.exec("SELECT page_count * page_size FROM pragma_page_count, pragma_page_size")[0].values[0][0];
  const versao = db.exec("SELECT sqlite_version()")[0].values[0][0];
  return { clientes, pedidos, ms: agora() - t0, bytes, versao };
}

// Console livre: roda cada instrução, mede e devolve o último resultado com colunas.
function consulta({ sql }) {
  const passos = []; let ultimo = null;
  for (const stmt of db.iterateStatements(sql)) {
    const texto = stmt.getSQL();
    const ehLeitura = /^\s*(SELECT|WITH|VALUES|PRAGMA|EXPLAIN)/i.test(texto);
    const pl = ehLeitura && !/^\s*(EXPLAIN|PRAGMA)/i.test(texto) ? plano(texto) : [];
    const t0 = agora(); let n = 0; const linhas = [];
    try {
      while (stmt.step()) { if (n < 500) linhas.push(stmt.get()); n++; }
    } catch (e) { stmt.free(); throw new Error(e.message + "\n→ " + texto.trim().slice(0, 140)); }
    const ms = agora() - t0;
    registrar(stmt, texto, ms, n, pl);
    const cols = stmt.getColumnNames();
    passos.push({ sql: texto.trim(), ms, linhas: n, alteradas: ehLeitura ? null : db.getRowsModified() });
    if (cols.length) ultimo = { colunas: cols, linhas, total: n, plano: pl, ms };
    stmt.free();
  }
  return { passos, ultimo };
}

function dicionario() {
  const objs = db.exec(`SELECT type, name, tbl_name, sql FROM sqlite_schema
                        WHERE name NOT LIKE 'sqlite_%' ORDER BY tbl_name, type DESC, name`);
  const lista = objs.length ? objs[0].values.map(([tipo, nome, tabela, sql]) => ({ tipo, nome, tabela, sql })) : [];
  for (const o of lista) if (o.tipo === "table") o.linhas = db.exec(`SELECT count(*) FROM "${o.nome}"`)[0].values[0][0];
  const bytes = db.exec("SELECT page_count * page_size FROM pragma_page_count, pragma_page_size")[0].values[0][0];
  return { objetos: lista, bytes };
}

const ACOES = {
  carregar,
  ddl: ({ sqls }) => { executarDDL(sqls); return true; },
  // remove todos os índices criados (volta a base ao estado "sem tuning")
  limpar: () => {
    const r = db.exec("SELECT name FROM sqlite_schema WHERE type = 'index' AND sql IS NOT NULL");
    for (const [n] of r.length ? r[0].values : []) db.run(`DROP INDEX "${n}"`);
    try { db.run("DROP TABLE IF EXISTS sqlite_stat1"); } catch (e) {}
    return true;
  },
  medir: ({ sql, rep }) => medir(sql, rep),
  consulta,
  dicionario,
  topsql: () => [...LOG.values()].sort((a, b) => b.total - a.total).slice(0, 25),
};

onmessage = async ({ data }) => {
  const { id, tipo } = data;
  try {
    if (!self.SQL) self.SQL = await iniciar;
    const dados = ACOES[tipo](data);
    postMessage({ id, ok: true, dados });
  } catch (e) {
    postMessage({ id, ok: false, erro: String(e.message || e) });
  }
};
