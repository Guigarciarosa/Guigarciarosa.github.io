# Guilherme Dias · Portfólio de dados

Site estático publicado em https://guigarciarosa.github.io.

- `index.html`, `assets/`, `projetos/`, `docs/`, `data/`: o site (HTML, CSS, JS e JSON, sem build).
- `engenharia/<projeto>/`: o pipeline de cada projeto (Python + SQL), que gera os JSON em `data/`.

Projetos:

1. `projetos/poder-de-compra` + `engenharia/poder-de-compra`: poder de compra do salário mínimo (Databricks / DuckDB).
2. `projetos/laboratorio-sql`: laboratório de tuning SQL que roda no navegador (SQLite em WebAssembly).
3. `projetos/oracle-dba` + `engenharia/oracle-dba`: conta corrente no Oracle Database (PL/SQL, particionamento, check-up de DBA). CI em `.github/workflows/oracle-dba.yml`.
