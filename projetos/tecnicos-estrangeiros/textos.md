<!--
TEXTOS DA PÁGINA "Técnicos estrangeiros no Brasileirão"

Como editar:
- Cada bloco começa com uma linha "## chave". Não mude a chave; mude só o texto abaixo dela.
- **negrito**, [texto do link](https://endereco) e <br> (quebra de linha) funcionam.
- Linhas começando com "- " viram itens de lista (só nos blocos que já são lista).
- Palavras entre chaves, como {titulos_est}, são números calculados a partir dos dados.
  Pode mudar a frase em volta, mover ou apagar a chave; só não invente nomes novos
  (os disponíveis estão listados no comentário acima de cada bloco).
- Depois de salvar, basta recarregar a página. Uma chave apagada aparece como [chave] na tela.
-->

## hero.eyebrow
Projeto 02 · Futebol brasileiro

## hero.titulo
Técnico gringo ganha mais<br>ou só pega o melhor time?

## hero.texto
Depois do Flamengo de Jorge Jesus em 2019, ficou a impressão de que técnico brasileiro é atrasado. A tese aqui é outra: o estrangeiro ganha quando recebe o elenco mais caro, e o resto faz um trabalho curto e vai embora. Todos os técnicos da Série A de 2019 a 2026, jogo a jogo, para testar isso com dados.

## hero.selo
<!-- {data} = data de corte dos dados -->
Dados até {data} · processados no DuckDB

## numeros.est
técnicos estrangeiros

## numeros.br
técnicos brasileiros

## numeros.jogos
jogos de Série A, 2019–2026

## numeros.tacas
taças analisadas

## evolucao.eyebrow
Técnicos estrangeiros por temporada

## evolucao.texto
<!-- {ano_ini} {n_ini} {pct_ini} {ano_fim} {n_fim} {ano_pico} {pct_pico} -->
Em {ano_ini}, só **{n_ini}** estrangeiros dirigiram jogos da Série A ({pct_ini}% dos jogos). Em {ano_fim} foram **{n_fim}**. O pico de presença foi {ano_pico}: estrangeiros no banco em **{pct_pico}%** dos jogos.

## grafico.evolucao.titulo
Quantos técnicos estrangeiros trabalharam na Série A, ano a ano

## grafico.evolucao.sub
Conta quem dirigiu pelo menos um jogo, sem contar interinos. Passe o mouse em cada barra para ver os nomes.

## veredito.titulo
A tese, em três perguntas

## veredito.intro
Cada resposta compara estrangeiros e brasileiros com a mesma régua. A força do elenco é medida pelo valor de mercado dos jogadores (Transfermarkt) e pelas odds das casas de apostas, explicadas mais abaixo.

## veredito1.pergunta
1. Estrangeiro só ganha com o elenco mais forte?

## veredito1.selo
Confere

## veredito1.valor
<!-- {top5_est} {titulos_est} -->
{top5_est} de {titulos_est}

## veredito1.texto
<!-- {top5_est} {titulos_est} {fora_top5_br} {titulos_br} {lista_fora_top5_br} {campeoes_est} {tecnicos_est} {tacas_abel} -->
taças de estrangeiros vieram com um dos **5 elencos mais valiosos** da Série A no ano. Nenhuma veio de fora do top 5. Brasileiros ganharam {fora_top5_br} das {titulos_br} com elencos fora do top 5: {lista_fora_top5_br}. Só {campeoes_est} dos {tecnicos_est} estrangeiros ganharam alguma coisa, e Abel Ferreira tem {tacas_abel} dessas taças.

## veredito2.pergunta
2. Com o mesmo elenco, estrangeiro rende mais?

## veredito2.selo
Em parte

## veredito2.valor
<!-- {pae_est} {pae_br} -->
{pae_est} x {pae_br}

## veredito2.texto
<!-- {pae_est} {pae_br} {pae_est_sem_top} {aprov_est} {aprov_br} {valor_est} {valor_br} -->
pontos além do esperado por jogo (estrangeiros x brasileiros). A diferença é pequena e cabe na margem de erro dos dois grupos. Tirando Abel e Jorge Jesus, os estrangeiros ficam em **{pae_est_sem_top}**. A vantagem bruta ({aprov_est}% x {aprov_br}% de aproveitamento) vem quase toda do elenco: estrangeiros dirigiram elencos de **{valor_est}** em média, brasileiros de **{valor_br}**.

## veredito3.pergunta
3. Os outros fazem três meses e vão embora?

## veredito3.selo
Não é coisa de gringo

## veredito3.valor
<!-- {dias_est} {dias_br} -->
{dias_est} x {dias_br} dias

## veredito3.texto
<!-- {dias_est} {dias_br} {curtos_est} {curtos_br} -->
de duração mediana (estrangeiros x brasileiros). Saíram em menos de 90 dias {curtos_est}% dos trabalhos de estrangeiros e {curtos_br}% dos de brasileiros. O trabalho curto é do futebol brasileiro, não da nacionalidade.

## filtro.ver
Ver

## filtro.todos
Todos

## filtro.est
Estrangeiros

## filtro.br
Brasileiros

## filtro.regua
Medir o elenco por

## filtro.valor
Valor de mercado

## filtro.odds
Odds

## filtro.semtop
Sem Abel e Jorge Jesus

## elenco.titulo
O elenco explica o resultado?

## elenco.intro
Há duas formas de medir a força de um elenco, escolhidas na barra acima. **Valor de mercado**: a soma do valor de cada jogador do elenco naquele ano, segundo o Transfermarkt. **Odds**: antes de cada jogo, as casas de apostas estimam quantos pontos cada time deve fazer. Isso junta elenco, mando de campo e momento num número só, e permite medir quem fez **mais pontos do que se esperava**.

## kpi.aproveitamento
Aproveitamento

## kpi.aproveitamento.nota
<!-- {jogos} {tecnicos} -->
{jogos} jogos, {tecnicos} técnicos

## kpi.valor
Valor médio do elenco

## kpi.valor.nota
por jogo dirigido · Transfermarkt

## kpi.esperado
Pontos esperados por jogo

## kpi.esperado.nota
o que as casas de apostas previam

## kpi.pae
Pontos além do esperado

## kpi.pae.nota
<!-- {total} -->
por jogo · {total} no total

## kpi.tacas
Taças

## kpi.tacas.nota
Brasileirão, copas nacionais e continentais

## grafico.dispersao.titulo
Time mais caro faz mais pontos? Cada bolinha é um técnico num clube

## grafico.dispersao.sub.valor
Quanto mais à direita, mais caro o elenco; quanto mais alto, mais pontos por jogo. O tamanho da bolinha mostra quantos jogos o técnico dirigiu (mínimo de 10). Passe o mouse para ver os detalhes.

## grafico.dispersao.sub.odds
Quanto mais à direita, mais pontos as casas de apostas esperavam; quanto mais alto, mais pontos o time fez de verdade. Quem fica acima da linha tracejada rendeu mais do que o previsto.

## grafico.dispersao.eixo_x.valor
valor do elenco (€ milhões) →

## grafico.dispersao.eixo_x.odds
pontos que as apostas esperavam, por jogo →

## grafico.dispersao.eixo_y
pontos feitos por jogo →

## grafico.faixa.titulo.valor
Com elencos de valor parecido, quem faz mais pontos?

## grafico.faixa.sub.valor
Os clubes foram separados pela posição no ranking de valor do elenco da temporada. O ponto é o aproveitamento; a barra vertical é a margem de erro. Barras que se cruzam = empate técnico.

## grafico.faixa.titulo.odds
Com elencos de força parecida, quem rende acima do previsto?

## grafico.faixa.sub.odds
Pontos além do esperado por jogo, com a margem de erro. Acima da linha do zero, o grupo fez mais pontos do que as casas de apostas previam.

## grafico.titulos.titulo
Quão caro era o time campeão?

## grafico.titulos.sub.valor
Cada taça na posição do campeão no ranking de valor do elenco daquele ano. 1º = o elenco mais caro da Série A.

## grafico.titulos.sub.odds
Cada taça na posição do campeão no ranking de força pelas casas de apostas daquele ano. 1º = o time mais forte segundo as apostas.

## grafico.titulos.eixo.valor
posição do campeão no ranking de valor do elenco

## grafico.titulos.eixo.odds
posição do campeão no ranking das apostas

## grafico.valor_temp.titulo
Quem recebe o time mais caro: estrangeiro ou brasileiro?

## grafico.valor_temp.sub
Valor médio do elenco (€ milhões, Transfermarkt) nos jogos dirigidos por cada grupo, ano a ano.

## elenco.nota
As médias por nível de elenco e as taças valem para todos os técnicos de cada grupo. A opção "Sem Abel e Jorge Jesus" muda os cartões, o gráfico de bolinhas e a tabela de técnicos.

## tacas.titulo
<!-- {n} = número de taças -->
As {n} taças

## tacas.intro
Brasileirão, Libertadores, Copa do Brasil, Sul-Americana, Recopa e Supercopa, de 2019 a 2026. O técnico campeão é o que estava no cargo no dia da decisão. O valor do elenco e a força pelas apostas são do clube naquela temporada, com a posição entre os 20 da Série A.

## duracao.titulo
"Fazem três meses e vão embora"?

## duracao.texto
<!-- {dias_est} {dias_br} {n_est} {n_br} -->
Metade dos trabalhos de estrangeiros durou até **{dias_est} dias**; dos brasileiros, até **{dias_br} dias**. A conta usa só trabalhos já encerrados e com as duas datas conhecidas ({n_est} e {n_br}). Mais da metade dos trabalhos dos dois grupos acaba antes de seis meses.

## grafico.duracao.titulo
Quanto tempo o técnico fica no cargo

## grafico.duracao.sub
Percentual dos trabalhos encerrados de cada grupo, da contratação à saída (todas as competições).

## grafico.temporada.titulo
Quem fez mais pontos do que se esperava, ano a ano

## grafico.temporada.sub
Pontos além do esperado por jogo, média de cada grupo na temporada. Acima da linha do zero, o grupo superou a previsão das casas de apostas.

## comparador.titulo
Técnico contra técnico

## comparador.intro
Série A de 2019 a 2026, sem jogos como interino. Escolha dois nomes.

## comparador.tecA
Técnico A

## comparador.tecB
Técnico B

## clubes.titulo
Clube a clube

## clubes.intro
A dança das cadeiras de cada clube na Série A. Laranja = estrangeiro, azul = brasileiro, cinza = interino.

## grafico.gantt.titulo
Quem comandou o clube, e por quanto tempo

## clubes.clube
Clube

## tecnicos.titulo
Todos os técnicos

## tecnicos.intro
Clique no cabeçalho para ordenar. "Além do esperado" = pontos acima do que as casas de apostas previam, por jogo.

## bastidores.eyebrow
Como este projeto foi feito

## bastidores.titulo
De quatro fontes soltas a um data warehouse

## bastidores.texto
Nenhuma fonte pública diz "este jogo foi dirigido por este técnico, que é argentino, com um elenco de € 200 milhões". O pipeline cruza quatro: o placar e as odds de cada jogo, as trocas de técnico da Wikipedia, o técnico anotado na súmula (para conferência) e o valor de mercado de cada jogador de cada elenco.

## passo1.n
01 · extração

## passo1.titulo
Quatro fontes

## passo1.texto
football-data.co.uk (3.040 jogos com odds), 22 páginas de temporada da Wikipedia, o Brasileirao_Dataset e os 160 elencos do Transfermarkt, jogador a jogador. Uma cópia de tudo fica guardada no repositório.

## passo2.n
02 · bronze

## passo2.titulo
Leitor das tabelas da Wikipedia

## passo2.texto
Tabelas com células mescladas, bandeira do país, link do técnico usado como identificador e notas de rodapé que não podem virar "interino".

## passo3.n
03 · silver + DW

## passo3.titulo
Modelo estrela

## passo3.texto
As trocas viram passagens (técnico num clube, com início e fim); cada jogo encontra a passagem ativa na data com `ASOF JOIN`. Trocas que a Wikipedia pulou são reconstruídas pela súmula.

## passo4.n
04 · gold + testes

## passo4.titulo
Pronto para o site

## passo4.texto
As tabelas finais viram JSON. O pipeline para se um teste falhar: 380 jogos por temporada, odds em todo jogo, campeões e técnicos campeões conferidos.

## estrela.titulo
O modelo estrela

## estrela.legenda
A passagem é a ponte: liga quanto tempo o técnico ficou (datas da Wikipedia) ao que ele fez (jogos e taças).

## testes.titulo
Testes de qualidade

## fontes.titulo
Fontes desta versão

## limites.titulo
O que estes números não dizem

## limites.lista
- As odds já embutem a fama do técnico. Se o mercado aprende rápido que um técnico é bom, a "sobra" dele encolhe. Os pontos além do esperado medem surpresa, não talento puro.
- O desempenho é só da Série A. As copas entram nos títulos, e a duração conta da contratação à saída, em qualquer competição.
- O valor do elenco soma todos os jogadores que o Transfermarkt lista no elenco da temporada, incluindo a base e quem saiu no meio do ano. A soma dos 18 mais valiosos dá o mesmo top 3 em quase todos os anos (ver documentação).
- Valor de mercado é estimativa do Transfermarkt, não salário. Folha salarial não tem fonte pública consistente ano a ano.
- 15 trabalhos de 2019 começaram antes da tabela da Wikipedia; a data de início é aproximada e eles ficam fora da conta de duração.
- Estaduais e Copa do Nordeste não entram nos títulos.

## fotos.titulo
Créditos das fotos

## fotos.texto
<!-- {n} = técnicos com foto -->
As {n} fotos dos técnicos vêm da Wikimedia Commons, com licença livre, e foram recortadas em círculo. Quem não tem foto livre aparece com as iniciais. Autor e licença de cada uma:

## contato.titulo
Quer discutir esses números?

## contato.texto
Fiz este estudo sozinho, com dados públicos. Se você trabalha com futebol, imprensa ou dados e quer conversar sobre ele, fale comigo.

## contato.whatsapp
Falar no WhatsApp

## contato.email
Mandar e-mail

## contato.mensagem
<!-- texto que já vem escrito quando a pessoa abre o WhatsApp ou o e-mail -->
Olá, Guilherme! Vi o estudo sobre técnicos estrangeiros no Brasileirão e queria conversar.

## rodape
<!-- {ano} = ano atual -->
© {ano} Guilherme Dias · Fontes: football-data.co.uk (resultados e odds), Wikipedia (trocas de técnico e títulos, CC BY-SA), Brasileirao_Dataset (súmulas), Transfermarkt (valor de mercado dos jogadores) e Wikimedia Commons (fotos). Série A de 2019 a 2026.
