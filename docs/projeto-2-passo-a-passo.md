# Projeto 2, passo a passo

Roteiro para explicar o projeto dos técnicos estrangeiros do começo ao fim: o que foi feito, por que foi feito assim e o que responder quando alguém perguntar. A metodologia completa e os números estão em [Projeto 2: técnicos estrangeiros](docs.html?doc=projeto-2).

---

## 1. A pergunta

Depois do Flamengo de Jorge Jesus em 2019, virou senso comum que técnico estrangeiro é melhor que o brasileiro. A tese testada aqui tem três partes:

1. O estrangeiro só ganha quando recebe um dos elencos mais caros.
2. Com um elenco do mesmo nível, ele não rende mais que um brasileiro.
3. Fora os poucos que dão certo, a maioria faz um trabalho curto e vai embora.

**Escopo:** todos os técnicos que dirigiram jogos da Série A de 2019 a 2026 (3.040 jogos, 115 técnicos) e as 35 taças do período (Brasileirão, Libertadores, Copa do Brasil, Sul-Americana, Recopa e Supercopa), incluindo a Copa do Brasil 2026 do Palmeiras de Abel Ferreira.

**Como explicar em uma frase:** "Juntei quatro fontes públicas num data warehouse que sabe, para cada jogo, quem era o técnico, de que país ele é e quanto valia o elenco que ele tinha na mão. Aí comparei estrangeiros e brasileiros com a mesma régua."

---

## 2. As fontes, e por que cada uma

Nenhuma fonte sozinha responde à pergunta. Cada uma cobre um pedaço:

| Fonte | O que ela dá | Por que precisa dela |
|---|---|---|
| football-data.co.uk | placar e odds de fechamento de cada jogo da Série A | resultado e "quanto o time deveria fazer" em cada jogo |
| Wikipedia (páginas das temporadas da Série A e B, 2016–2026) | tabela de trocas de técnico: quem saiu, quem entrou, datas e bandeira do país | quem era o técnico em cada data e a nacionalidade dele |
| Brasileirao_Dataset (GitHub) | técnico anotado na súmula de cada jogo, de 2019 a 2024 | segunda fonte para conferir a primeira, e reconstruir trocas que a Wikipedia não registrou |
| Transfermarkt | elenco de cada clube em cada temporada, com o valor de mercado de cada jogador naquele ano | a régua de "quão caro era o time" |
| Wikimedia Commons | foto de cada técnico, só com licença livre | identificação visual no site (com crédito do autor) |

Ponto que vale destacar: **as odds são de fechamento**, isto é, a última cotação antes do jogo. É o momento em que o mercado tem mais informação (escalação, lesões, fase do time). Preferência pela Pinnacle, casa conhecida pela margem baixa; quando falta, entra a média do mercado.

---

## 3. A arquitetura: camadas bronze, silver e gold

O pipeline segue o padrão "medallion", comum em engenharia de dados:

- **Bronze:** os dados exatamente como vieram da fonte, gravados em `data/snapshots/`. Se a fonte mudar ou sair do ar, o projeto continua reproduzível.
- **Silver:** os dados limpos e padronizados. Nomes de clube unificados, um técnico com uma chave só, trocas duplicadas removidas, odds convertidas em probabilidade.
- **DW (modelo estrela):** tabelas de fatos e dimensões, prontas para análise.
- **Gold:** as tabelas que respondem às perguntas, exportadas em JSON para o site.

**Ferramentas:** Python para baixar e ler as fontes, DuckDB para o SQL de todas as camadas, pytest para os testes, ECharts para os gráficos. O site é estático (GitHub Pages): o navegador só lê um JSON de 290 KB, sem servidor nem banco no ar.

**Por que DuckDB:** é um banco analítico que roda dentro do processo do Python, num arquivo só, sem instalar servidor. Para alguns milhares de jogos é mais que suficiente e tem recursos que facilitaram muito o trabalho, como o `ASOF JOIN` (item 7). Num ambiente de empresa, o mesmo SQL migraria para Snowflake, BigQuery ou Databricks com pouca mudança.

---

## 4. Bronze: baixar as fontes com educação

- A Wikipedia limita requisições: o pipeline pede uma página a cada 3 segundos e tenta de novo, com espera crescente, quando recebe "muitas requisições".
- O Transfermarkt tem uma pegadinha de calendário: a temporada brasileira de 2020 aparece lá como "2019" (`saison_id = ano − 1`), porque o site usa o calendário europeu.
- As páginas baixadas ficam num cache fora do git. O que vai para o repositório é o CSV final (8.585 linhas jogador-temporada).
- `python -m pipeline --offline` roda tudo só com os snapshots, sem internet, e reproduz o site exatamente.

---

## 5. Ler as tabelas da Wikipedia (a parte mais trabalhosa)

As trocas de técnico estão em tabelas escritas em "wikitext", a linguagem de marcação da Wikipedia, que não foi feita para ser lida por máquina. O parser (`pipeline/wiki.py`) teve que resolver:

- **Células mescladas (`rowspan`):** quando um clube troca de técnico duas vezes, o nome do clube aparece numa célula só, que ocupa duas linhas. O parser repete o valor nas linhas de baixo.
- **Bandeiras:** a nacionalidade vem de `{{flagicon|POR}}`. É daí que sai o código do país.
- **Link do técnico como identificador:** `[[Abel Ferreira]]` aponta para o artigo dele. O título do artigo vira a chave do técnico, o que evita confundir dois técnicos de nome parecido.
- **Notas de rodapé:** uma nota como "fulano foi interino na rodada 4" estava fazendo técnicos efetivos (Fernando Diniz, por exemplo) parecerem interinos. As notas são removidas antes da leitura.
- **Colunas diferentes:** tabelas antigas da Série B têm outra ordem de colunas. O parser mapeia pelo nome do cabeçalho, não pela posição.
- **Datas sem ano:** "3 December" na página de 2022 é dezembro de 2021 (pré-temporada). O parser deduz o ano pelo contexto.

---

## 6. Silver: limpar e padronizar

- **Clubes:** cada fonte escreve o nome de um jeito ("Athletico Paranaense", "Athletico-PR", "CA Paranaense"). Um arquivo de referência (`data/seed/clubes.csv`) liga todos os nomes a uma sigla única.
- **Técnicos:** o mesmo técnico às vezes aparece com grafias diferentes. A chave é unificada comparando o nome **sem acento e sem maiúsculas**. Foi assim que "Vagner Mancini" e "Vágner Mancini" viraram uma pessoa só (antes eram contados como dois técnicos).
- **Trocas duplicadas:** uma troca feita entre temporadas aparece em duas páginas (fim de um ano e começo do outro). Fica só a primeira quando é o mesmo clube e o mesmo técnico em até 20 dias.
- **Odds em probabilidade:** a odd de cada resultado vira probabilidade (1 ÷ odd). Como a casa embute uma margem de lucro, as três probabilidades somam um pouco mais de 100%. O pipeline divide cada uma pela soma, e o total volta a 100%.
- **Ajuste manual documentado:** Wagner Lopes tem bandeira do Japão na Wikipedia (naturalizou-se e jogou pela seleção japonesa), mas nasceu em Franca (SP) e é contado como brasileiro. Todo ajuste manual fica num CSV com a fonte.

---

## 7. O data warehouse em modelo estrela

**Fatos** (o que aconteceu):
- `fato_jogo`: uma linha por clube em cada jogo, com pontos feitos, probabilidades e pontos esperados.
- `fato_passagem`: um "trabalho", isto é, um técnico num clube do início ao fim.
- `fato_titulo`: cada taça, com o técnico campeão.

**Dimensões** (o contexto): `dim_tecnico` (nome, país, estrangeiro ou não), `dim_clube`, `dim_temporada`, `dim_competicao` e `dim_forca_temporada` (valor do elenco e força pelas odds de cada clube em cada ano, com o ranking entre os 20).

**A peça-chave é o `ASOF JOIN`.** Cada jogo tem uma data; cada passagem tem uma data de início. Para saber quem dirigiu o jogo, é preciso achar "a passagem mais recente daquele clube que começou até a data do jogo". Um JOIN comum exige igualdade; o ASOF JOIN junta pelo valor mais próximo para trás. Exemplo: o Flamengo fez 6 a 1 no Goiás em 14/07/2019; a passagem mais recente do clube antes dessa data começou em 01/06/2019 (Jorge Jesus), então o jogo é dele.

Se essa passagem já tinha terminado na data do jogo, o jogo fica sem técnico, porque foi dirigido por um interino da casa que a Wikipedia não registra. Isso acontece em menos de 1% dos jogos, e há um teste que garante isso.

---

## 8. Conferência com a súmula e trocas reconstruídas

A Wikipedia não é perfeita: às vezes falta uma troca. Para medir isso, o pipeline compara o técnico atribuído pelas datas com o técnico anotado na súmula de cada jogo (Brasileirao_Dataset, 2019–2024).

- Os nomes na súmula são diferentes ("J. Pinheiro de Jesus" contra "Jorge Jesus"). A comparação usa as palavras do nome sem acento, e uma lista de 16 apelidos conferidos à mão.
- Quando a sequência de trocas tem um buraco (o técnico que sai não é o mesmo que tinha entrado antes), a troca que faltou é reconstruída a partir da súmula.
- Resultado: a concordância é de 93% ou mais no total e de pelo menos 90% em cada temporada. Os dois limites são testes que param o pipeline.

---

## 9. Como medir "o elenco mais forte": duas réguas

**Régua 1, valor de mercado (Transfermarkt).** Para cada clube em cada temporada, soma o valor de mercado de todos os jogadores do elenco, **com o valor daquela época**, não o de hoje. Conferência: o Flamengo de 2019 soma € 118,15 milhões com 48 jogadores, igual ao site (é um teste automático). Com isso, cada clube ganha um ranking de 1º a 20º em cada ano.

**Régua 2, odds de apostas.** Antes de cada jogo, as odds dizem a probabilidade de vitória, empate e derrota. Daí sai quantos pontos o time "deveria" fazer:

> pontos esperados = 3 × chance de vitória + 1 × chance de empate

Exemplo: 60% de chance de vitória e 25% de empate dão 3 × 0,60 + 0,25 = 2,05 pontos esperados. Se o time ganhou (3 pontos), fez **0,95 ponto além do esperado**. Somando jogo a jogo, dá para ver se um técnico entrega mais do que o elenco dele prometia.

**Por que duas réguas:** o valor de mercado mede o elenco "no papel". As odds juntam elenco, mando de campo e momento, mas também embutem a fama do técnico, porque o mercado aprende que o Palmeiras do Abel é forte. Por isso o Palmeiras de Abel aparece como "time nº 1" pelas odds, mas como 3º a 5º elenco pelo valor. O site tem um seletor para trocar de régua.

**Margem de erro:** cada média vem com um intervalo de confiança de 95% (média ± 1,96 × erro-padrão). Quando os intervalos de estrangeiros e brasileiros se cruzam, a diferença não é confiável: pode ser acaso.

---

## 10. Taças: quem era o técnico campeão

- **Brasileirão:** o campeão é calculado a partir dos próprios jogos (pontos, depois vitórias, depois saldo de gols) e conferido contra a lista oficial por um teste.
- **Copas:** vêm de um arquivo conferido à mão (`data/seed/titulos.csv`), com a data da decisão e o link da fonte.
- O técnico campeão é o da passagem ativa no dia da decisão, e um teste confere esse técnico contra o nome anotado à mão.
- Cada taça carrega o valor do elenco e o ranking do clube naquele ano. É daí que sai o "17 de 17".

---

## 11. Testes de qualidade

O pipeline **para** se qualquer um destes falhar (15 testes em SQL):

- 380 jogos em cada temporada (20 clubes × 38 rodadas);
- todo clube mapeado, odds em todo jogo, probabilidades somando 1;
- cada jogo em no máximo um trabalho, e menos de 1% dos jogos sem técnico;
- concordância com a súmula de pelo menos 90% por temporada e 93% no total;
- campeões brasileiros calculados iguais aos oficiais, e técnicos campeões iguais aos conferidos;
- valor de elenco para todo clube-temporada, 160 elencos, pelo menos 15 jogadores com valor em cada.

E mais 11 testes em Python (pytest): o parser da Wikipedia, os valores do Transfermarkt ("€750mil" não pode virar 750 milhões), os campeões conferidos, a soma do Flamengo 2019, a nacionalidade, a calibração das odds (no total, os pontos esperados ficam a menos de 3% dos reais), a unificação "Vagner/Vágner" e se todo texto que a página usa existe no arquivo de textos.

---

## 12. O site

- **Um JSON e uma página estática.** O pipeline gera `data/tecnicos_estrangeiros.json`; a página lê e desenha tudo no navegador com ECharts.
- **Filtros:** Todos, Estrangeiros ou Brasileiros; régua por valor de mercado ou por odds; e "sem Abel e Jorge Jesus", para ver se a conclusão depende só dos dois.
- **Cores:** laranja para estrangeiros e azul para brasileiros, em todos os gráficos. O par foi validado para daltonismo, no tema claro e no escuro.
- **Fotos:** no gráfico de bolinhas, cada bolinha é a foto do técnico com um anel da cor do grupo. Só entram fotos com licença livre da Wikimedia Commons, e os créditos ficam no fim da página. Quem não tem foto livre aparece com as iniciais.
- **Textos editáveis:** todos os textos da página (títulos, explicações dos gráficos, vereditos) ficam em `projetos/tecnicos-estrangeiros/textos.md`. Os números entram pelas chaves entre `{}`, então dá para reescrever uma frase sem mexer no código.

---

## 13. O que os dados responderam

| | Estrangeiros | Brasileiros |
|---|---|---|
| Técnicos | 45 | 70 |
| Aproveitamento | 50,5% | 43,9% |
| Valor médio do elenco dirigido | € 99,7 mi | € 66,0 mi |
| Pontos além do esperado, por jogo | +0,03 | 0,00 |
| Taças | 17 | 18 |
| Taças com um dos 5 elencos mais caros | **17 de 17** | 12 de 18 |
| Duração mediana do trabalho | 163 dias | 146 dias |
| Trabalhos encerrados antes de 90 dias | 20% | 28% |

1. **"Só ganha com o elenco mais forte": confere.** Todas as 17 taças de estrangeiros vieram com um dos 5 elencos mais valiosos do ano. Brasileiros ganharam 6 taças com elencos fora do top 5 (Tiago Nunes, Alberto Valentim, Fernando Diniz duas vezes, Thiago Carpini e Dorival). Ressalva: Abel Ferreira tem 9 das 17, e 7 delas vieram com o 3º a 5º elenco, não com o mais caro.
2. **"Com o mesmo elenco, rende igual": em parte.** A vantagem de aproveitamento vem quase toda do elenco. Do 4º elenco mais caro para baixo, os dois grupos rendem igual, dentro da margem de erro. A diferença aparece entre os 3 mais caros (62,9% contra 55,6%, com intervalos que quase não se tocam), puxada por Abel, Jorge Jesus, Artur Jorge e Leonardo Jardim.
3. **"Faz três meses e vai embora": não é coisa de gringo.** O estrangeiro dura um pouco mais e sai menos cedo. O trabalho curto é do futebol brasileiro, de qualquer nacionalidade.

---

## 14. Limitações (diga antes que perguntem)

- Desempenho medido só na Série A; copas entram apenas nos títulos.
- Valor de mercado é estimativa do Transfermarkt, não salário. Não existe fonte pública consistente de folha salarial ano a ano.
- O elenco da temporada inclui base e quem saiu no meio do ano. Por isso o DW também guarda a soma dos 18 mais valiosos, como régua alternativa.
- As odds já embutem a fama do técnico, então "além do esperado" mede surpresa, não talento puro.
- 15 trabalhos de 2019 começaram antes da primeira tabela da Wikipedia e ficam fora da conta de duração.
- Amostra pequena de taças (35): uma conclusão como "17 de 17" é forte, mas o número absoluto é pequeno.

---

## 15. Perguntas prováveis e respostas curtas

**Por que não usar só o aproveitamento?** Porque ele mistura técnico e elenco. Quem pega o Flamengo faz mais pontos que quem pega o lanterna, seja de onde for. As duas réguas separam uma coisa da outra.

**Por que odds de apostas?** São a previsão mais bem calibrada que existe para um jogo, porque tem dinheiro em jogo. O projeto confere isso: no total, os pontos esperados ficam a menos de 3% dos pontos reais.

**Como você sabe que o técnico de cada jogo está certo?** Pela conferência com a súmula (93% ou mais de concordância), por testes que param o pipeline e pelas trocas reconstruídas quando a Wikipedia tem buraco.

**O que é o ASOF JOIN?** Um JOIN por "valor mais próximo para trás": para cada jogo, pega a passagem mais recente que começou até aquela data.

**Por que DuckDB e não Postgres ou Spark?** O volume é pequeno, e o DuckDB roda sem servidor, dentro do Python. O SQL é padrão e migraria para um warehouse na nuvem sem reescrever a lógica.

**E se tirar Abel e Jorge Jesus?** A vantagem dos estrangeiros acima do esperado cai de +0,03 para +0,01 ponto por jogo, praticamente zero. O site tem esse filtro.

**Como atualizar?** `python -m pipeline` baixa tudo de novo, roda as camadas e os testes, e regrava o JSON. Uma taça nova entra numa linha de `data/seed/titulos.csv`.
