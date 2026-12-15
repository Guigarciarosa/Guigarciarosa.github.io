# Projeto 2: técnicos estrangeiros no Brasileirão

> Pergunta: depois do Flamengo de Jorge Jesus (2019), o técnico estrangeiro virou sinônimo de título no Brasil. Ele rende mais que o brasileiro, ou só ganha quando recebe o elenco mais forte?

A tese testada tem três partes: (1) o estrangeiro só ganha com o elenco mais caro; (2) fora disso, rende igual; (3) a maioria faz um trabalho curto e vai embora. O escopo são todos os técnicos que dirigiram jogos da Série A de 2019 a 2026 (3.040 jogos), com as 35 taças de Brasileirão, Libertadores, Copa do Brasil, Sul-Americana, Recopa e Supercopa no mesmo período (a última, a Copa do Brasil 2026 do Palmeiras de Abel, 2x1 no Grêmio em 06/12/2026).

## Resposta curta

| | Estrangeiros | Brasileiros |
|---|---|---|
| Técnicos (sem interinos) | 45 | 70 |
| Trabalhos (técnico num clube) | 71 | 193 |
| Jogos de Série A | 1.851 | 3.881 |
| Aproveitamento | 50,5% | 43,9% |
| Valor médio do elenco dirigido (Transfermarkt) | € 99,7 mi | € 66,0 mi |
| Ranking mediano do elenco em valor (1º a 20º) | 7º | 12º |
| Pontos esperados por jogo (odds) | 1,48 | 1,32 |
| Pontos acima do esperado por jogo | +0,03 (IC 95%: −0,02 a +0,09) | 0,00 (IC 95%: −0,04 a +0,03) |
| Duração mediana do trabalho | 163 dias | 146 dias |
| Trabalhos encerrados em menos de 90 dias | 20% | 28% |
| Taças | 17 | 18 |
| Taças com um dos 5 elencos mais valiosos do ano (Transfermarkt) | **17** | 12 |
| Taças com o elenco mais valioso do ano | 2 | 7 |
| Taças com um dos 3 elencos mais fortes pelas odds | 15 | 10 |
| Técnicos que ganharam alguma taça | 5 | 8 |

1. **"Só ganha com o elenco mais forte": confere.** As 17 taças de estrangeiros vieram com um dos 5 elencos mais valiosos da Série A no ano. Nenhuma veio de fora do top 5. Brasileiros ganharam 6 de 18 com elencos fora do top 5: Tiago Nunes (Copa do Brasil 2019, 13º), Alberto Valentim (Sul-Americana 2021, 11º), Diniz (Libertadores 2023, 9º; Recopa 2024, 10º), Thiago Carpini (Supercopa 2024, 7º) e Dorival (Copa do Brasil 2025, 9º). Só 5 dos 45 estrangeiros ganharam alguma coisa, e Abel Ferreira tem 9 das 17 taças. Detalhe que a régua de valor mostra: Abel ganhou 7 das 9 taças com o 3º, 4º ou 5º elenco mais caro (o mais caro era o Flamengo); só as duas de 2026 vieram com o elenco nº 1, e os brasileiros tiveram o elenco nº 1 em mais taças (7 contra 2), com Filipe Luís e Dorival no Flamengo.
2. **"Com o mesmo elenco, rende igual": em parte.** A vantagem bruta de aproveitamento (50,5% x 43,9%) é quase toda elenco: estrangeiros dirigiram elencos de € 99,7 mi em média, contra € 66,0 mi, e times que o mercado de apostas esperava fazer 1,48 ponto por jogo, contra 1,32. Por faixa de valor, o aproveitamento é igual do 4º elenco para baixo (53,7% x 49,6%, 42,4% x 43,0%, 39,6% x 37,5%, todos dentro da margem). A diferença aparece só entre os 3 mais caros: 62,9% para estrangeiros contra 55,6% para brasileiros. Descontado isso, sobra +0,03 ponto por jogo, e os intervalos dos dois grupos se cruzam. Sem Abel e Jorge Jesus, a sobra cai para +0,01. A exceção é o topo: com elenco top 3, os estrangeiros fizeram +0,16 ponto por jogo acima do esperado (IC ±0,10), puxado por Abel, Jesus, Artur Jorge e Leonardo Jardim.
3. **"Faz três meses e vai embora": não é coisa de gringo.** Estrangeiros duram um pouco mais que brasileiros (mediana de 163 contra 146 dias) e saem menos antes de 90 dias (20% contra 28%). O trabalho curto é do futebol brasileiro.

A presença cresceu rápido: 2 estrangeiros em 2019 (9% dos jogos), 15 em 2023 (45% dos jogos, o pico) e 15 em 2026.

## Régua 1: valor de mercado do elenco (Transfermarkt)

Para cada temporada, o pipeline lê os 20 clubes da Série A na página da competição e, para cada clube, a página do elenco daquela temporada, com o valor de mercado de cada jogador **na época** (não o de hoje). Valor do elenco no ano = soma dos jogadores. São 160 elencos e 8.585 linhas jogador-temporada em `data/snapshots/transfermarkt_elencos.csv`.

- Conferência: o elenco do Flamengo 2019 soma € 118,15 mi com 48 jogadores, igual à página do clube (teste no `pytest`).
- O Transfermarkt usa `saison_id = ano - 1` para o calendário brasileiro (a temporada 2020 é a saison 2019).
- O elenco da temporada inclui todo mundo que passou pelo clube no ano, com base e quem saiu no meio. A tabela também guarda a soma dos 18 mais valiosos (`valor_top18_eur`) para quem quiser uma régua menos sensível a isso.
- Valor de mercado é estimativa do Transfermarkt, não folha salarial. Folha não tem fonte pública consistente ano a ano.

## Régua 2: força do elenco pelas odds

A **odd de fechamento** de cada jogo (Pinnacle; média do mercado quando falta) embute elenco, mando de campo, lesões e momento, e permite medir quem rendeu acima do esperado.

- Probabilidades: `p = (1/odd) / Σ(1/odd)` para tirar a margem da casa.
- **Pontos esperados** do jogo: `3·p(vitória) + p(empate)`.
- **PAE (pontos acima do esperado)**: pontos reais menos esperados. Positivo = o técnico tirou do elenco mais do que o mercado esperava.
- **Ranking de força**: média dos pontos esperados do clube na temporada, ordenada de 1º a 20º.

Calibração: somando 2019–2026, pontos esperados e pontos reais ficam a menos de 3% um do outro (teste no `pytest`).

**Limite importante:** a odd de fechamento já conhece o técnico. Se o mercado aprende rápido que um técnico é bom, a sobra dele encolhe. O PAE mede o quanto o técnico **surpreendeu**, não o talento bruto.

## Pipeline

```
football-data.co.uk ─┐
Wikipedia (A e B) ───┤
Transfermarkt ───────┼─► bronze (como veio) ─► silver (limpo, mesma chave) ─► DW estrela ─► gold ─► data/tecnicos_estrangeiros.json
Brasileirao_Dataset ─┘        Python                    SQL                      SQL           SQL + testes
```

```bash
cd engenharia/tecnicos-estrangeiros
pip install -r requirements.txt
python -m pipeline              # baixa as fontes e roda tudo
python -m pipeline --offline    # usa os snapshots versionados (reproduz o site)
pytest -q
```

Arquivos principais:

- `pipeline/transfermarkt.py`: 8 páginas de competição + 160 páginas de elenco, com pausa de 4 s e cache local.
- `pipeline/wiki.py`: parser de wikitext. Expande `rowspan`, lê bandeira (`{{flagicon|POR}}`), usa o link do técnico como ID e tira notas de rodapé antes de procurar "caretaker".
- `sql/01_silver.sql`: odds viram probabilidades, um nome por clube, identidade do técnico unificada.
- `sql/02_dw.sql`: o modelo estrela, com `fato_passagem`, `fato_jogo` (via `ASOF JOIN`) e `fato_titulo`.
- `sql/03_gold.sql`: as tabelas do dashboard. `sql/04_qualidade.sql`: os testes que param o pipeline.
- `data/seed/`: clubes, países, títulos de copa, apelidos da súmula e datas conferidas à mão, cada uma com fonte.

## Modelo estrela

| Tabela | Grão | O que guarda |
|---|---|---|
| `dim_tecnico` | técnico | nome, país, estrangeiro |
| `dim_clube` | clube | nome, UF |
| `dim_temporada` | temporada | primeiro e último jogo |
| `dim_forca_temporada` | clube x temporada | valor do elenco e ranking de valor, pontos esperados e ranking de força, posição final |
| `fato_passagem` | técnico num clube | início, fim, dias, interino, motivo da saída |
| `fato_jogo` | clube x jogo | passagem, pontos, probabilidades, pontos esperados |
| `fato_titulo` | taça | competição, data da decisão, passagem, força do campeão |

A **passagem** é a ponte entre as duas perguntas: quanto tempo o técnico ficou (datas da Wikipedia) e o que ele fez (jogos e taças).

## Decisões de modelagem

- **Jogo → técnico pelas datas, não pelo nome.** A tabela de trocas dá quem saiu e quando, e quem entrou e quando. Cada jogo acha a passagem mais recente do clube com `ASOF JOIN`. O jogo do dia da demissão fica com o técnico que saiu.
- **Nacionalidade pela bandeira.** A bandeira mais frequente do técnico em todas as tabelas; célula sem bandeira = brasileiro (conferido: todos os casos são brasileiros). Exceção manual: Wagner Lopes, nascido em Franca (SP) e naturalizado japonês, conta como brasileiro.
- **Mesma pessoa, links diferentes.** "Tiago Nunes" e "Tiago Retzlaff Nunes" viram uma chave só: o nome exibido decide.
- **Trocas que a Wikipedia pulou.** A tabela de 2019 começa em maio e omite as trocas feitas nos estaduais (Cuca no São Paulo, Sampaoli no Santos, Roger no Bahia...). Quando a troca seguinte diz que saiu outra pessoa, a passagem que faltou é reconstruída pela súmula: começa no primeiro jogo em que a súmula traz o nome dela. São 15 passagens; 5 tiveram a data de contratação conferida na Wikipedia em português, e as outras ficam fora da conta de duração.
- **Interino** é quem a Wikipedia marca como "caretaker". Jogos de interino ficam fora da comparação entre grupos.
- **Brasileirão** sai dos próprios jogos (campeão = 1º colocado; data = último jogo do campeão). **Copas** vêm de um seed com a data da decisão; o técnico é o da passagem ativa naquele dia.

## Qualidade

O pipeline para se um destes falhar:

- 380 jogos em cada temporada, todos os clubes mapeados, odds em todos os jogos, probabilidades somando 1.
- Cada jogo de clube em no máximo uma passagem; menos de 1% dos jogos sem técnico registrado (0,53%).
- **Concordância com a súmula** (segunda fonte, 2019–2024): 95,2% no total e 91% na pior temporada. A diferença restante é quase toda auxiliar no banco com o titular suspenso (João Martins por Abel, Eduardo Barros por Diniz). Os apelidos da súmula (Cuca = "A. Stival", Tite = "A. Bacchi") estão em `seed/apelidos_ficha.csv`.
- Campeões brasileiros calculados = oficiais (FLA, FLA, CAM, PAL, PAL, BOT, FLA, FLA) e técnico de cada taça = técnico conferido à mão.

## Limitações

- Desempenho é só Série A. Copas entram nos títulos; a duração conta da contratação à saída, em qualquer competição.
- Clubes que caíram para a Série C somem das tabelas da Wikipedia; as passagens desses períodos ficam sem data de saída confiável e fora da conta de duração.
- Estaduais e Copa do Nordeste não entram nos títulos.
- Os jogos são tratados como independentes no intervalo de confiança, o que deixa o intervalo um pouco mais estreito do que o real.

## Fontes

| Dado | Fonte | Licença / uso |
|---|---|---|
| Resultados e odds de fechamento | [football-data.co.uk](https://www.football-data.co.uk/brazil.php) | uso livre com citação |
| Trocas de técnico, nacionalidade, títulos | Wikipedia em inglês (páginas das Séries A e B, 2016–2026) | CC BY-SA |
| Valor de mercado de cada jogador, por temporada | [Transfermarkt](https://www.transfermarkt.com.br/campeonato-brasileiro-serie-a/startseite/wettbewerb/BRA1) | consulta pública, citado como fonte |
| Técnico da súmula | [Brasileirao_Dataset](https://github.com/adaoduque/Brasileirao_Dataset) | repositório público |
| Datas de contratação conferidas | Wikipedia em português | CC BY-SA |
