# Relatório de Validação dos Totais — Brasileirão Série A 2026

**Data da validação:** 30/11/2026  
**Fonte analisada:** 370 súmulas oficiais em PDF (`Campeonato Brasileiro\Rodada 01` a `Rodada 37`) e `Controle_Completude.csv`.

---

## 1. Reconciliação Geral da Extração (Metodologia Oficial CBF 2026)

Aplicando o **Manual de Competições CBF 2026 (item 2.5.1, incisos I e III)** e o **REC Série A 2026 (Art. 15)**:
- **Inciso I:** 1º amarelo seguido de **Cartão Vermelho Direto** na mesma partida mantém o amarelo computado (`9` casos na temporada).
- **Inciso III:** 1º amarelo seguido de **2º Cartão Amarelo** (expulsão) na mesma partida **não entra** na contagem de amarelos — contabiliza-se apenas **1 Cartão Vermelho** (`30` casos na temporada).

| Métrica | Valor Oficial CBF | Observação |
| --- | ---: | --- |
| PDFs processados | **370** | 100% das partidas realizadas (Rodadas 01 a 37) |
| Partidas ainda não realizadas | **10** | Todas na Rodada 38 (agendadas para 02/12/2026 às 21:30) |
| Registros brutos nas súmulas | **1.939** | 1.803 linhas de amarelos + 136 de vermelhos (0 alertas) |
| Total oficial computado (CBF) | **1.909** | 1.939 brutos − 30 amarelos convertidos em 2º amarelo |
| Cartões amarelos oficiais (CBF) | **1.773** | 1.687 de jogadores · 86 da comissão técnica |
| Cartões vermelhos oficiais (CBF) | **136** | 96 de jogadores · 40 da comissão técnica |
| — Vermelhos diretos | **106** | 71 de jogadores · 35 da comissão técnica |
| — Expulsões por 2º cartão amarelo | **30** | 25 de jogadores · 5 da comissão técnica |
| Pessoas distintas advertidas | **601** | 535 jogadores · 66 integrantes da comissão técnica |
| Sobreposição Jogador × Comissão | **0** | Separação 100% preservada |
| 2º amarelo sem 1º amarelo prévio na súmula | **0** | Todos os 30 casos possuem exatamente 1 amarelo prévio na mesma partida |

**Reconciliação por equipe:** A soma dos totais por equipe (`validacao.json -> por_equipe`) resulta exatamente em **1.773 amarelos**, **136 vermelhos** e **1.909 cartões oficiais**.

---

## 2. Distribuição por Categoria e Função

- **Registros brutos nas súmulas:** 1.808 de jogadores e 131 da comissão técnica (1.939 no total).
- **Registros computados oficialmente:** 1.783 de jogadores e 126 da comissão técnica (1.909 no total).
- **Comissão técnica, registros brutos / computados oficialmente:**
  - Técnico (`TC`): 64 / 60
  - Assistente Técnico (`AT`): 38 / 37
  - Treinador de Goleiros (`TG`): 12
  - Preparador Físico (`PF`): 8
  - Massagista (`MG`): 4
  - Fisioterapeuta (`FT`): 3
  - Médico (`MD`): 1
  - Analista de Desempenho (`ADT`): 1

---

## 3. Comparação com a Tabela Web de Classificação da CBF

Ao comparar os totais extraídos diretamente dos PDFs das súmulas com os contadores agregados da página de classificação da CBF (`cartoes_amarelo` e `cartoes_vermelho` em 30/11/2026):

- **Cartões vermelhos:** **136 == 136** (coincidência exata em **todos os 20 clubes**).
- **Cartões amarelos:**
  - Na tabela de classificação web da CBF, o contador `cartoes_amarelo` desconta o amarelo associado à expulsão por `2º Cartão Amarelo`.
  - Esse critério coincide exatamente em **18 dos 20 clubes**.
  - **Limitação / divergência documentada da fonte externa:** para **Santos FC**, o cálculo oficial pelas súmulas é `108` (112 amarelos brutos − 4 expulsões por 2º amarelo), contra `109` no contador web; para **Corinthians**, é `100` (101 − 1), contra `102` no contador web. O painel mantém os registros individuais das **súmulas oficiais em PDF** e aplica a metodologia oficial descrita acima.

---

## 4. Amostras Conferidas (Jogadores e Comissão Técnica)

### Jogadores (Top 5)
1. **Luis Antonio da Rocha Junior** (`Red Bull Bragantino`) — 14 Amarelos, 0 Vermelhos, Total **14**
2. **Matheus Fellipe Costa Pereira** (`Cruzeiro`) — 13 Amarelos, 0 Vermelhos, Total **13**
3. **Nicolas Brian Acevedo Tabarez** (`Bahia`) — 11 Amarelos, 1 Vermelho (`2º Cartão Amarelo`), Total **12**
4. **Camilo Reijers de Oliveira** (`Chapecoense`) — 12 Amarelos, 0 Vermelhos, Total **12**
5. **Gabriel Ivan Mercado** (`Internacional`) — 12 Amarelos, 0 Vermelhos, Total **12**

### Comissão Técnica (Top 5)
1. **Paulo Cesar Pezzolano Suarez** (`Internacional` · Técnico) — 8 Amarelos, 0 Vermelhos, Total **8**
2. **Odair Hellmann** (`Athletico Paranaense` · Técnico) — 6 Amarelos, 1 Vermelho, Total **7**
3. **Abel Fernando Moreira Ferreira** (`Palmeiras` · Técnico) — 4 Amarelos, 2 Vermelhos (1 Direto + 1 por `2º Cartão Amarelo`), Total **6**
4. **Luis Francisco Zubeldía** (`Fluminense` · Técnico) — 5 Amarelos, 0 Vermelhos, Total **5**
5. **Nestor Esteban Conde Quintana** (`Internacional` · Técnico) — 2 Amarelos, 2 Vermelhos Diretos, Total **4**

---

## 5. Limitações Conhecidas da Base

1. **Rodada 38 ainda não disputada:** As 10 partidas finais da temporada estão agendadas para `02/12/2026 às 21:30`. Não possuem súmula e não são contabilizadas como erro.
2. **Transferências no decorrer do campeonato:** 13 pessoas receberam cartões atuando por dois clubes diferentes na Série A 2026 (ex.: *Dorival Silvestre Junior*, *Givanildo Vieira de Sousa (Hulk)*, *Alexander Nahuel Barboza Ullua*, *Everton Sousa Soares*). O painel preserva o clube de cada advertência individualmente e exibe o filtro por clube corretamente sem misturar registros.
3. **Grafia de nomes na seção de cartões da súmula:** As súmulas da CBF registram o nome completo para jogadores e, em alguns casos da comissão técnica, uma forma reduzida na tabela de cartões (ex.: `Jorge Luis Sampaoli` na tabela de cartões vs `Jorge Luis Sampaoli Moya` no cabeçalho da comissão técnica). A identificação mantém consistência de 100% entre todas as 370 súmulas (0 variações de grafia para a mesma pessoa na tabela de cartões e 0 homônimos detectados via ID CBF).
