# Dashboard Disciplinar — Brasileirão Série A 2026

Aplicação web responsiva para visualização, filtragem e auditoria dos cartões disciplinares (amarelos e vermelhos) extraídos exclusivamente das **súmulas oficiais em PDF da CBF** do Campeonato Brasileiro Série A 2026.

---

## 1. Arquitetura e Separação de Camadas

```text
./
├── Campeonato Brasileiro\             # Dados originais (SOMENTE LEITURA — nunca modificados)
│   ├── Controle_Completude.csv        # Controle das 380 partidas (370 realizadas + 10 agendadas)
│   ├── Relatorio_Final.txt
│   └── Rodada 01\ ... Rodada 38\      # 370 súmulas oficiais em PDF (Rodada 38 aguardando 02/12/2026)
│
└── dashboard\                         # Aplicação do Dashboard
    ├── scripts\
    │   └── extract_cards.py           # Processamento e consolidação estatística (Python stdlib)
    ├── data\                          # Base consolidada gerada pelo extrator
    │   ├── cartoes.json               # Payload principal consumido pelo frontend
    │   ├── cartoes.csv                # Exportação tabular (UTF-8 BOM, separador ";")
    │   ├── partidas.json              # Cadastro das 380 partidas (realizadas e agendadas)
    │   └── validacao.json             # Métricas e checagens de integridade
    ├── public\                        # Interface Web Estática Responsiva
    │   ├── index.html
    │   ├── styles.css
    │   ├── app.js
    │   └── vendor\chart.umd.min.js    # Chart.js v4.4.7 embutido localmente (sem dependência de CDN)
    ├── deploy\                        # Templates prontos para VPS
    │   ├── nginx.conf
    │   ├── brasileirao-dashboard.service
    │   └── Dockerfile
    ├── server.py                      # Servidor HTTP leve (Python stdlib, zero dependências externas)
    ├── README.md                      # Este guia
    └── VALIDACAO.md                   # Relatório detalhado de validação dos totais
```

**Requisitos de sistema:** Python 3.10+ para o servidor local e o extrator. O deploy no Cloudflare Workers requer Node.js 20+ e npm.

## Publicação no Cloudflare Workers

O Worker publica a interface em `public/` e os arquivos consolidados de `data/`. Antes do deploy, `scripts/build_worker.py` monta `dist/` com esses arquivos. Os PDFs, o extrator Python, o servidor local, os logs e os caches não entram nos assets do Worker.

Na pasta `dashboard/`, instale as dependências e inicie o preview local:

```bash
npm ci
npm run dev
```

Para validar e publicar na conta Cloudflare autenticada:

```bash
npm run deploy:dry-run
npm run deploy
```

O Worker fornece `GET /api/health` e `GET /api/validacao`; os demais arquivos são servidos como assets. A extração de novas súmulas continua sendo uma etapa local: execute `python scripts/extract_cards.py` na pasta `dashboard/`, depois `npm run build:worker` e publique novamente. Não existe rota de produção `/api/refresh`, pois Workers não executa o subprocesso Python do servidor local.

Os PDFs originais permanecem versionados em `Campeonato Brasileiro/` no GitHub, mas ficam fora de `dashboard/dist/` e não são enviados ao Worker.

---

## 2. Execução Local

1. **(Opcional) Reprocessar as súmulas PDF para atualizar `data/`:**
   ```bash
   cd dashboard
   python scripts/extract_cards.py
   ```
   > Sempre que novas súmulas forem adicionadas (por exemplo, na pasta `Rodada 38\`), basta executar o comando acima. Os PDFs originais permanecem intactos.

2. **Iniciar o servidor web local:**
   ```bash
   cd dashboard
   python server.py --host 127.0.0.1 --port 8080
   ```

3. **Acessar no navegador:**
   - URL: `http://127.0.0.1:8080`
   - Healthcheck: `http://127.0.0.1:8080/api/health`
   - Validação JSON: `http://127.0.0.1:8080/api/validacao`

---

## 3. Hospedagem em VPS (Linux)

Como a aplicação não depende de banco de dados nem de bibliotecas externas, há **três formas simples** de publicar em VPS:

### Opção A — Nginx puro (mais leve, ideal para alto tráfego)
1. Copie os arquivos para `/opt/brasileirao/dashboard/` (ou sincronize `public/` e `data/`).
2. Configure o VirtualHost usando `deploy/nginx.conf`:
   ```bash
   sudo cp /opt/brasileirao/dashboard/deploy/nginx.conf /etc/nginx/sites-available/brasileirao
   sudo ln -s /etc/nginx/sites-available/brasileirao /etc/nginx/sites-enabled/brasileirao
   sudo nginx -t && sudo systemctl reload nginx
   ```
3. Para HTTPS gratuito, execute `sudo certbot --nginx -d seu-dominio.com.br`.

### Opção B — Python (`systemd`) + Proxy Reverso Nginx
Útil se desejar manter os endpoints `/api/health`, `/api/validacao` e `/api/refresh` ativos:
1. Copie o projeto para `/opt/brasileirao/` (mantendo `Campeonato Brasileiro/` ao lado de `dashboard/`).
2. Instale o serviço systemd:
   ```bash
   sudo cp /opt/brasileirao/dashboard/deploy/brasileirao-dashboard.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now brasileirao-dashboard
   ```
3. Configure o Nginx com `deploy/nginx.conf` e recarregue o Nginx.

A rota `POST /api/refresh` exige `DASHBOARD_REFRESH_TOKEN` no ambiente e o cabeçalho `Authorization: Bearer <token>`. Sem esse segredo, a atualização permanece desativada. Não grave o token em arquivos versionados.

### Opção C — Docker
```bash
cd /opt/brasileirao/dashboard
docker build -t brasileirao-dashboard -f deploy/Dockerfile .
docker run -d --name brasileirao-dashboard -p 8080:8080 \
  -v /opt/brasileirao/Campeonato\ Brasileiro:/app/Campeonato\ Brasileiro:ro \
  brasileirao-dashboard
```

---

## 4. Estrutura dos Dados (`data/`)

### `data/cartoes.json`
Objeto JSON com quatro chaves principais:
- `meta`: resumo quantitativo da extração. `total_registros_sumula` conta as 1.939 linhas originais das súmulas; `total_registros` conta os 1.909 cartões computados segundo a metodologia oficial da CBF. Os campos `total_amarelos_brutos_sumula`, `amarelos_convertidos_em_vermelho` e `total_amarelos` distinguem os amarelos brutos, os 30 convertidos em expulsão e os 1.773 amarelos oficiais.
- `equipes`: lista ordenada com os 20 clubes participantes com grafia padronizada.
- `partidas`: array com todas as 380 partidas (370 `REALIZADA` + 10 `AGENDADA_NAO_REALIZADA`).
- `cartoes`: array com os **1.939 registros individuais** de advertências e expulsões, onde cada item contém:

| Campo | Descrição |
| --- | --- |
| `id` | Identificador sequencial único do evento |
| `rodada` | Número da rodada (`1` a `37`) |
| `data` / `hora` | Data (`DD/MM/AAAA`) e horário da partida |
| `id_jogo_cbf` / `num_jogo` | Identificadores oficiais da CBF |
| `mandante` / `visitante` / `placar` / `partida` | Dados da partida |
| `local` | Estádio e cidade/UF |
| `nome` / `nome_chave` | Nome completo na súmula e chave normalizada (sem acentos/minúsculas) |
| `equipe` | Clube pelo qual a pessoa recebeu o cartão naquela partida |
| `categoria` | `"Jogador"` ou `"Comissão Técnica"` |
| `funcao` | `"Jogador"` ou função específica (`"Técnico"`, `"Assistente Técnico"`, `"Preparador Físico"`, `"Treinador de Goleiros"`, `"Médico"`, `"Fisioterapeuta"`, `"Massagista"`, `"Analista de Desempenho"`) |
| `codigo_sumula` | Número da camisa (jogadores) ou sigla da função (`TC`, `AT`, `PF`, `TG`, `MD`, `FT`, `MG`, `ADT`) |
| `tipo_cartao` | `"Amarelo"` ou `"Vermelho"` |
| `subtipo_cartao` | `"Amarelo"`, `"Cartão Vermelho Direto"` ou `"2º Cartão Amarelo"` |
| `segundo_amarelo` | `true` se a expulsão decorreu de 2º cartão amarelo, `false` caso contrário |
| `tempo` / `periodo` | Minuto registrado e período (`1T`, `2T`, `INT`, `PJ`) |
| `motivo` | Descrição oficial da infração conforme consta na súmula |
| `arquivo_pdf` | Nome do PDF original de origem |
| `computado_cbf` | `true` se o registro entra nos totais oficiais exibidos; `false` para o amarelo convertido em expulsão por 2º amarelo |
| `convertido_em_vermelho` | `true` quando o amarelo da súmula é excluído da contagem oficial e representado pela expulsão |

### Regra Oficial de Tratamento do 2º Cartão Amarelo (Manual CBF 2026, item 2.5.1)
De acordo com o **Manual de Competições CBF 2026 (item 2.5.1, incisos I e III)** e o **REC Série A 2026 (Art. 15)**:
1. **Expulsão por 2º cartão amarelo (inciso III):** quando um atleta ou membro da comissão técnica recebe o 1º amarelo e posteriormente o 2º amarelo (resultando em expulsão), os cartões amarelos dessa partida **não entram** na contagem oficial de cartões amarelos — contabiliza-se apenas **1 Cartão Vermelho**.
2. **Amarelo + Vermelho Direto no mesmo jogo (inciso I):** quando ocorre advertência com cartão amarelo e posterior expulsão com **Cartão Vermelho Direto**, o cartão amarelo inicial **permanece computado** normalmente junto ao cartão vermelho.

O extrator sinaliza `computado_cbf` e `convertido_em_vermelho` em cada registro para que todos os painéis, gráficos e rankings sigam exatamente a regra oficial da CBF, preservando no detalhamento individual a visualização completa das linhas originais da súmula.
