(() => {
  "use strict";

  const state = {
    meta: null,
    equipes: [],
    partidas: [],
    cartoes: [],
    validacao: null,
    filters: {
      team: "ALL",
      category: "ALL",
      cardType: "ALL",
      round: "ALL",
      name: "",
    },
    clubSort: {
      key: "total",
      dir: "desc",
    },
    sort: {
      key: "total",
      dir: "desc",
    },
    page: 1,
    pageSize: 15,
    charts: {
      byTeam: null,
      yellowVsRed: null,
      teamRanking: null,
      byRound: null,
    },
    modalPersonKey: null,
    modalFullHistory: false,
  };

  const els = {};

  function stripAccents(str) {
    return (str || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString("pt-BR");
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hasActiveFilters() {
    const f = state.filters;
    return (
      f.team !== "ALL" ||
      f.category !== "ALL" ||
      f.cardType !== "ALL" ||
      f.round !== "ALL" ||
      f.name.trim() !== ""
    );
  }

  function getFilteredCards() {
    const f = state.filters;
    const q = stripAccents(f.name);
    const roundNum = f.round === "ALL" ? null : Number(f.round);

    return state.cartoes.filter((c) => {
      if (c.computado_cbf === false) return false;
      if (f.team !== "ALL" && c.equipe !== f.team) return false;
      if (f.category !== "ALL" && c.categoria !== f.category) return false;
      if (f.cardType === "Amarelo" && c.tipo_cartao !== "Amarelo") return false;
      if (f.cardType === "Vermelho" && c.tipo_cartao !== "Vermelho") return false;
      if (f.cardType === "Vermelho Direto" && c.subtipo_cartao !== "Cartão Vermelho Direto") return false;
      if (f.cardType === "2º Cartão Amarelo" && !c.segundo_amarelo) return false;
      if (roundNum !== null && c.rodada !== roundNum) return false;
      if (q && !c.nome_chave.includes(q)) return false;
      return true;
    });
  }

  function aggregateClubs(cards) {
    const teamsInScope = state.filters.team === "ALL" ? state.equipes : [state.filters.team];
    const map = new Map();
    for (const eq of teamsInScope) {
      map.set(eq, {
        equipe: eq,
        jog_amarelo: 0,
        jog_vermelho: 0,
        com_amarelo: 0,
        com_vermelho: 0,
        total: 0,
      });
    }

    for (const c of cards) {
      let row = map.get(c.equipe);
      if (!row) {
        row = {
          equipe: c.equipe,
          jog_amarelo: 0,
          jog_vermelho: 0,
          com_amarelo: 0,
          com_vermelho: 0,
          total: 0,
        };
        map.set(c.equipe, row);
      }
      if (c.categoria === "Jogador") {
        if (c.tipo_cartao === "Amarelo") row.jog_amarelo += 1;
        else row.jog_vermelho += 1;
      } else {
        if (c.tipo_cartao === "Amarelo") row.com_amarelo += 1;
        else row.com_vermelho += 1;
      }
      row.total += 1;
    }

    const list = Array.from(map.values());
    if (state.filters.name.trim() !== "") {
      return list.filter((r) => r.total > 0);
    }
    return list;
  }

  function sortClubs(clubs) {
    const { key, dir } = state.clubSort;
    const mul = dir === "asc" ? 1 : -1;

    return [...clubs].sort((a, b) => {
      if (key === "equipe") {
        return a.equipe.localeCompare(b.equipe, "pt-BR") * mul;
      }
      const diff = (a[key] - b[key]) * mul;
      if (diff !== 0) return diff;
      const totDiff = b.total - a.total;
      if (totDiff !== 0) return totDiff;
      const redDiff = (b.jog_vermelho + b.com_vermelho) - (a.jog_vermelho + a.com_vermelho);
      if (redDiff !== 0) return redDiff;
      return a.equipe.localeCompare(b.equipe, "pt-BR");
    });
  }

  function renderClubTable(sortedClubs) {
    els.clubRankingCount.textContent = `${fmtNum(sortedClubs.length)} ${sortedClubs.length === 1 ? "clube" : "clubes"}`;

    if (sortedClubs.length === 0) {
      els.clubRankingBody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-cell">Nenhum clube com cartões para os filtros selecionados.</td>
        </tr>`;
      els.clubRankingFoot.innerHTML = "";
    } else {
      const totals = {
        jog_amarelo: 0,
        jog_vermelho: 0,
        com_amarelo: 0,
        com_vermelho: 0,
        total: 0,
      };

      els.clubRankingBody.innerHTML = sortedClubs
        .map((c, idx) => {
          totals.jog_amarelo += c.jog_amarelo;
          totals.jog_vermelho += c.jog_vermelho;
          totals.com_amarelo += c.com_amarelo;
          totals.com_vermelho += c.com_vermelho;
          totals.total += c.total;

          const selectedClass = state.filters.team === c.equipe ? "is-selected-club" : "";
          return `
            <tr class="${selectedClass}" data-club="${escapeHtml(c.equipe)}" tabindex="0" role="button" title="Clique para filtrar/alternar ${escapeHtml(c.equipe)}">
              <td class="col-rank">${idx + 1}</td>
              <td><span class="club-name">${escapeHtml(c.equipe)}</span></td>
              <td class="num col-sep"><span class="pill-num ${c.jog_amarelo > 0 ? "pill-num--yellow" : "pill-num--zero"}">${c.jog_amarelo}</span></td>
              <td class="num"><span class="pill-num ${c.jog_vermelho > 0 ? "pill-num--red" : "pill-num--zero"}">${c.jog_vermelho}</span></td>
              <td class="num col-sep"><span class="pill-num ${c.com_amarelo > 0 ? "pill-num--yellow" : "pill-num--zero"}">${c.com_amarelo}</span></td>
              <td class="num"><span class="pill-num ${c.com_vermelho > 0 ? "pill-num--red" : "pill-num--zero"}">${c.com_vermelho}</span></td>
              <td class="num col-total-cell"><span class="pill-num pill-num--total">${c.total}</span></td>
            </tr>`;
        })
        .join("");

      els.clubRankingFoot.innerHTML = `
        <tr>
          <td class="col-rank">—</td>
          <td>TOTAL</td>
          <td class="num col-sep text-yellow">${fmtNum(totals.jog_amarelo)}</td>
          <td class="num text-red">${fmtNum(totals.jog_vermelho)}</td>
          <td class="num col-sep text-yellow">${fmtNum(totals.com_amarelo)}</td>
          <td class="num text-red">${fmtNum(totals.com_vermelho)}</td>
          <td class="num col-total-cell">${fmtNum(totals.total)}</td>
        </tr>`;
    }

    document.querySelectorAll(".club-sort-btn").forEach((btn) => {
      const k = btn.dataset.clubSort;
      const ind = btn.querySelector(".sort-ind");
      if (k === state.clubSort.key) {
        btn.classList.add("is-active");
        ind.textContent = state.clubSort.dir === "asc" ? "↑" : "↓";
      } else {
        btn.classList.remove("is-active");
        ind.textContent = "";
      }
    });
  }

  function aggregatePeople(cards) {
    const map = new Map();
    for (const c of cards) {
      const key = `${c.nome_chave}::${c.categoria}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          nome: c.nome,
          nome_chave: c.nome_chave,
          categoria: c.categoria,
          funcoes: new Set(),
          equipes: new Set(),
          amarelos: 0,
          vermelhos: 0,
          vermelhosDiretos: 0,
          vermelhosSegundo: 0,
          total: 0,
          eventos: [],
        };
        map.set(key, entry);
      }
      entry.equipes.add(c.equipe);
      entry.funcoes.add(c.funcao);
      if (c.tipo_cartao === "Amarelo") {
        entry.amarelos += 1;
      } else {
        entry.vermelhos += 1;
        if (c.segundo_amarelo) {
          entry.vermelhosSegundo += 1;
        } else {
          entry.vermelhosDiretos += 1;
        }
      }
      entry.total += 1;
      entry.eventos.push(c);
    }

    const list = [];
    for (const item of map.values()) {
      const equipesArr = Array.from(item.equipes).sort((a, b) => a.localeCompare(b, "pt-BR"));
      const funcoesArr = Array.from(item.funcoes);
      list.push({
        ...item,
        equipesList: equipesArr,
        equipeLabel: equipesArr.join(" / "),
        funcaoLabel: item.categoria === "Jogador" ? "Jogador" : funcoesArr.join(" / "),
      });
    }
    return list;
  }

  function sortPeople(people) {
    const { key, dir } = state.sort;
    const mul = dir === "asc" ? 1 : -1;

    return [...people].sort((a, b) => {
      if (key === "nome") {
        return a.nome.localeCompare(b.nome, "pt-BR") * mul;
      }
      if (key === "equipe") {
        const cmp = a.equipeLabel.localeCompare(b.equipeLabel, "pt-BR") * mul;
        return cmp !== 0 ? cmp : b.total - a.total;
      }
      if (key === "amarelos") {
        const diff = (a.amarelos - b.amarelos) * mul;
        return diff !== 0 ? diff : b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR");
      }
      if (key === "vermelhos") {
        const diff = (a.vermelhos - b.vermelhos) * mul;
        return diff !== 0 ? diff : b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR");
      }
      const diff = (a.total - b.total) * mul;
      if (diff !== 0) return diff;
      if (a.vermelhos !== b.vermelhos) return b.vermelhos - a.vermelhos;
      if (a.amarelos !== b.amarelos) return b.amarelos - a.amarelos;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
  }

  function updateKPIs(cards, people) {
    const totalY = cards.filter((c) => c.tipo_cartao === "Amarelo").length;
    const totalR = cards.filter((c) => c.tipo_cartao === "Vermelho").length;
    const totalRDirect = cards.filter((c) => c.subtipo_cartao === "Cartão Vermelho Direto").length;
    const totalRSecond = cards.filter((c) => c.segundo_amarelo).length;

    const playersCount = people.filter((p) => p.categoria === "Jogador").length;
    const staffCount = people.filter((p) => p.categoria === "Comissão Técnica").length;

    const yPlayers = cards.filter((c) => c.tipo_cartao === "Amarelo" && c.categoria === "Jogador").length;
    const yStaff = totalY - yPlayers;

    els.kpiYellow.textContent = fmtNum(totalY);
    els.kpiYellowSub.textContent = `${fmtNum(yPlayers)} jogadores · ${fmtNum(yStaff)} comissão técnica`;

    els.kpiRed.textContent = fmtNum(totalR);
    els.kpiRedSub.textContent = `${fmtNum(totalRDirect)} diretos · ${fmtNum(totalRSecond)} por 2º amarelo`;

    els.kpiPeople.textContent = fmtNum(people.length);
    els.kpiPeopleSub.textContent = `${fmtNum(playersCount)} jogadores · ${fmtNum(staffCount)} comissão técnica`;

    const teamCounts = new Map();
    for (const c of cards) {
      let t = teamCounts.get(c.equipe);
      if (!t) {
        t = { equipe: c.equipe, amarelos: 0, vermelhos: 0, total: 0 };
        teamCounts.set(c.equipe, t);
      }
      if (c.tipo_cartao === "Amarelo") t.amarelos += 1;
      else t.vermelhos += 1;
      t.total += 1;
    }
    const sortedTeams = Array.from(teamCounts.values()).sort(
      (a, b) => b.total - a.total || b.vermelhos - a.vermelhos || a.equipe.localeCompare(b.equipe, "pt-BR")
    );

    if (sortedTeams.length > 0) {
      const top = sortedTeams[0];
      els.kpiTopTeam.textContent = top.equipe;
      els.kpiTopTeam.title = top.equipe;
      els.kpiTopTeamSub.textContent = `${fmtNum(top.total)} cartões (${fmtNum(top.amarelos)} A · ${fmtNum(top.vermelhos)} V)`;
    } else {
      els.kpiTopTeam.textContent = "Sem registros";
      els.kpiTopTeamSub.textContent = "Nenhuma equipe no filtro atual";
    }
  }

  function updateCharts(cards) {
    if (typeof window.Chart === "undefined") return;

    Chart.defaults.color = "#94a3b8";
    Chart.defaults.borderColor = "rgba(148, 163, 184, 0.12)";
    Chart.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';

    const teamsInScope = state.filters.team === "ALL" ? state.equipes : [state.filters.team];
    const teamStats = teamsInScope.map((eq) => {
      const sub = cards.filter((c) => c.equipe === eq);
      const y = sub.filter((c) => c.tipo_cartao === "Amarelo").length;
      const rd = sub.filter((c) => c.subtipo_cartao === "Cartão Vermelho Direto").length;
      const r2 = sub.filter((c) => c.segundo_amarelo).length;
      return { equipe: eq, y, rd, r2, total: y + rd + r2 };
    });

    const teamByTotal = [...teamStats].sort((a, b) => b.total - a.total || b.rd + b.r2 - (a.rd + a.r2));

    // Chart 1: Cartões por equipe
    const ctxTeam = document.getElementById("chartByTeam").getContext("2d");
    if (state.charts.byTeam) state.charts.byTeam.destroy();
    state.charts.byTeam = new Chart(ctxTeam, {
      type: "bar",
      data: {
        labels: teamByTotal.map((t) => t.equipe),
        datasets: [
          {
            label: "Amarelos",
            data: teamByTotal.map((t) => t.y),
            backgroundColor: "rgba(251, 191, 36, 0.85)",
            borderRadius: 4,
          },
          {
            label: "Vermelho Direto",
            data: teamByTotal.map((t) => t.rd),
            backgroundColor: "rgba(239, 68, 68, 0.9)",
            borderRadius: 4,
          },
          {
            label: "2º Cartão Amarelo",
            data: teamByTotal.map((t) => t.r2),
            backgroundColor: "rgba(249, 115, 22, 0.9)",
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "top", labels: { boxWidth: 12, usePointStyle: true } },
          tooltip: {
            callbacks: {
              footer: (items) => {
                const sum = items.reduce((acc, it) => acc + it.parsed.y, 0);
                return `Total: ${fmtNum(sum)} cartões`;
              },
            },
          },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: { maxRotation: 48, minRotation: 30, font: { size: 10.5 } },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { precision: 0 },
          },
        },
      },
    });

    // Chart 2: Amarelos vs Vermelhos (Doughnut)
    const yCount = cards.filter((c) => c.tipo_cartao === "Amarelo").length;
    const rdCount = cards.filter((c) => c.subtipo_cartao === "Cartão Vermelho Direto").length;
    const r2Count = cards.filter((c) => c.segundo_amarelo).length;

    const ctxYR = document.getElementById("chartYellowVsRed").getContext("2d");
    if (state.charts.yellowVsRed) state.charts.yellowVsRed.destroy();
    state.charts.yellowVsRed = new Chart(ctxYR, {
      type: "doughnut",
      data: {
        labels: ["Cartão Amarelo", "Vermelho Direto", "2º Cartão Amarelo"],
        datasets: [
          {
            data: [yCount, rdCount, r2Count],
            backgroundColor: ["#fbbf24", "#ef4444", "#f97316"],
            borderColor: "#111a2e",
            borderWidth: 3,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: { position: "bottom", labels: { padding: 14, boxWidth: 12, usePointStyle: true } },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const tot = yCount + rdCount + r2Count;
                const val = ctx.parsed;
                const pct = tot > 0 ? ((val / tot) * 100).toFixed(1) : "0.0";
                return ` ${ctx.label}: ${fmtNum(val)} (${pct}%)`;
              },
            },
          },
        },
      },
    });

    // Chart 3: Top 10 Ranking Equipes Mais Advertidas
    const top10 = teamByTotal.filter((t) => t.total > 0).slice(0, 10);
    const ctxRank = document.getElementById("chartTeamRanking").getContext("2d");
    if (state.charts.teamRanking) state.charts.teamRanking.destroy();
    state.charts.teamRanking = new Chart(ctxRank, {
      type: "bar",
      data: {
        labels: top10.map((t) => t.equipe),
        datasets: [
          {
            label: "Amarelos",
            data: top10.map((t) => t.y),
            backgroundColor: "rgba(251, 191, 36, 0.85)",
            borderRadius: 4,
          },
          {
            label: "Vermelhos",
            data: top10.map((t) => t.rd + t.r2),
            backgroundColor: "rgba(239, 68, 68, 0.9)",
            borderRadius: 4,
          },
        ],
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "top", labels: { boxWidth: 12, usePointStyle: true } },
          tooltip: {
            callbacks: {
              footer: (items) => {
                const sum = items.reduce((acc, it) => acc + it.parsed.x, 0);
                return `Total: ${fmtNum(sum)}`;
              },
            },
          },
        },
        scales: {
          x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } },
          y: { stacked: true, grid: { display: false }, ticks: { font: { size: 11 } } },
        },
      },
    });

    // Chart 4: Evolução por Rodada (01..37)
    const maxPlayedRound = state.meta ? state.meta.rodadas_realizadas : 37;
    const roundLabels = [];
    const roundYellow = [];
    const roundRed = [];
    const roundFilter = state.filters.round === "ALL" ? null : Number(state.filters.round);

    for (let r = 1; r <= maxPlayedRound; r++) {
      if (roundFilter !== null && r !== roundFilter) continue;
      roundLabels.push(`R${String(r).padStart(2, "0")}`);
      const sub = cards.filter((c) => c.rodada === r);
      roundYellow.push(sub.filter((c) => c.tipo_cartao === "Amarelo").length);
      roundRed.push(sub.filter((c) => c.tipo_cartao === "Vermelho").length);
    }

    const ctxRound = document.getElementById("chartByRound").getContext("2d");
    if (state.charts.byRound) state.charts.byRound.destroy();
    state.charts.byRound = new Chart(ctxRound, {
      type: "line",
      data: {
        labels: roundLabels,
        datasets: [
          {
            label: "Cartões Amarelos",
            data: roundYellow,
            borderColor: "#fbbf24",
            backgroundColor: "rgba(251, 191, 36, 0.14)",
            fill: true,
            tension: 0.25,
            pointRadius: 3,
            pointHoverRadius: 5,
          },
          {
            label: "Cartões Vermelhos",
            data: roundRed,
            borderColor: "#ef4444",
            backgroundColor: "rgba(239, 68, 68, 0.18)",
            fill: true,
            tension: 0.25,
            pointRadius: 3,
            pointHoverRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "top", labels: { boxWidth: 12, usePointStyle: true } },
        },
        scales: {
          x: { grid: { display: false } },
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
  }

  function renderTable(sortedPeople) {
    const total = sortedPeople.length;
    els.rankingCount.textContent = `${fmtNum(total)} ${total === 1 ? "pessoa" : "pessoas"}`;

    const size = state.pageSize === "ALL" ? Math.max(total, 1) : Number(state.pageSize);
    const totalPages = Math.max(1, Math.ceil(total / size));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * size;
    const endIdx = Math.min(startIdx + size, total);
    const slice = sortedPeople.slice(startIdx, endIdx);

    if (slice.length === 0) {
      els.rankingBody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-cell">
            Nenhum registro encontrado para os filtros selecionados.
          </td>
        </tr>`;
    } else {
      els.rankingBody.innerHTML = slice
        .map((p, idx) => {
          const rank = startIdx + idx + 1;
          const catClass = p.categoria === "Jogador" ? "cat-badge--player" : "cat-badge--staff";
          const transferTag =
            p.equipesList.length > 1
              ? `<span class="transfer-tag" title="Atuou por mais de uma equipe na competição">${p.equipesList.length} clubes</span>`
              : "";
          const secondHint =
            p.vermelhosSegundo > 0
              ? `<span class="second-yellow-hint" title="${p.vermelhosSegundo} expulsão(ões) por 2º cartão amarelo">(${p.vermelhosSegundo}× 2ºA)</span>`
              : "";

          return `
            <tr data-person-key="${escapeHtml(p.key)}" tabindex="0" role="button" aria-label="Ver advertências de ${escapeHtml(p.nome)}">
              <td class="col-rank">${rank}</td>
              <td><span class="person-name">${escapeHtml(p.nome)}</span></td>
              <td class="team-list">${escapeHtml(p.equipeLabel)}${transferTag}</td>
              <td><span class="cat-badge ${catClass}">${escapeHtml(p.funcaoLabel)}</span></td>
              <td class="num">
                <span class="pill-num ${p.amarelos > 0 ? "pill-num--yellow" : "pill-num--zero"}">${p.amarelos}</span>
              </td>
              <td class="num">
                <span class="pill-num ${p.vermelhos > 0 ? "pill-num--red" : "pill-num--zero"}">${p.vermelhos}</span>${secondHint}
              </td>
              <td class="num">
                <span class="pill-num pill-num--total">${p.total}</span>
              </td>
            </tr>`;
        })
        .join("");
    }

    if (total === 0) {
      els.paginationInfo.textContent = "0 resultados";
    } else {
      els.paginationInfo.textContent = `Exibindo ${startIdx + 1}–${endIdx} de ${fmtNum(total)} (Página ${state.page} de ${totalPages})`;
    }
    els.btnPrevPage.disabled = state.page <= 1;
    els.btnNextPage.disabled = state.page >= totalPages;

    document.querySelectorAll(".individual-table .sort-btn").forEach((btn) => {
      const k = btn.dataset.sort;
      const ind = btn.querySelector(".sort-ind");
      if (k === state.sort.key) {
        btn.classList.add("is-active");
        ind.textContent = state.sort.dir === "asc" ? "↑" : "↓";
      } else {
        btn.classList.remove("is-active");
        ind.textContent = "";
      }
    });
  }

  function updateFilterBadges() {
    const f = state.filters;
    const active = [];
    if (f.team !== "ALL") active.push(`Equipe: ${f.team}`);
    if (f.category !== "ALL") active.push(`Categoria: ${f.category}`);
    if (f.cardType !== "ALL") active.push(`Cartão: ${f.cardType}`);
    if (f.round !== "ALL") active.push(`Rodada ${String(f.round).padStart(2, "0")}`);
    if (f.name.trim()) active.push(`Nome: "${f.name.trim()}"`);

    els.activeFilterCount.textContent =
      active.length === 0 ? "Visão geral da competição" : `${active.length} filtro(s): ${active.join(" · ")}`;

    if (f.round === "38") {
      els.round38Notice.textContent =
        "A Rodada 38 está agendada para 02/12/2026 às 21:30. As partidas ainda não foram disputadas e não possuem súmulas publicadas.";
      els.round38Notice.classList.remove("hidden");
    } else {
      els.round38Notice.classList.add("hidden");
    }
  }

  function renderAll() {
    updateFilterBadges();
    const filteredCards = getFilteredCards();
    const clubs = sortClubs(aggregateClubs(filteredCards));
    const people = aggregatePeople(filteredCards);
    const sortedPeople = sortPeople(people);
    updateKPIs(filteredCards, people);
    renderClubTable(clubs);
    renderTable(sortedPeople);
    updateCharts(filteredCards);
  }

  function openPersonModal(personKey) {
    state.modalPersonKey = personKey;
    state.modalFullHistory = false;
    renderPersonModal();
    els.personModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function renderPersonModal() {
    const key = state.modalPersonKey;
    if (!key) return;
    const [nomeChave, categoria] = key.split("::");

    const allEvents = state.cartoes
      .filter((c) => c.nome_chave === nomeChave && c.categoria === categoria && c.computado_cbf !== false)
      .sort((a, b) => a.rodada - b.rodada || a.tipo_cartao.localeCompare(b.tipo_cartao));

    const allSumulaEvents = state.cartoes
      .filter((c) => c.nome_chave === nomeChave && c.categoria === categoria)
      .sort((a, b) => a.rodada - b.rodada || a.tipo_cartao.localeCompare(b.tipo_cartao));

    const filteredEvents = getFilteredCards()
      .filter((c) => c.nome_chave === nomeChave && c.categoria === categoria)
      .sort((a, b) => a.rodada - b.rodada || a.tipo_cartao.localeCompare(b.tipo_cartao));

    const showFull = state.modalFullHistory || !hasActiveFilters();
    const events = showFull ? allEvents : filteredEvents;
    const displayEvents = showFull ? allSumulaEvents : allSumulaEvents.filter((ev) => {
      const roundNum = state.filters.round === "ALL" ? null : Number(state.filters.round);
      if (state.filters.team !== "ALL" && ev.equipe !== state.filters.team) return false;
      if (roundNum !== null && ev.rodada !== roundNum) return false;
      if (state.filters.cardType === "Amarelo" && (ev.tipo_cartao !== "Amarelo" || ev.computado_cbf === false)) return false;
      if (state.filters.cardType === "Vermelho" && ev.tipo_cartao !== "Vermelho") return false;
      if (state.filters.cardType === "Vermelho Direto" && ev.subtipo_cartao !== "Cartão Vermelho Direto") return false;
      if (state.filters.cardType === "2º Cartão Amarelo" && !ev.segundo_amarelo) return false;
      return true;
    });
    const ref = allEvents[0] || events[0] || allSumulaEvents[0];
    if (!ref) return;

    const equipesAll = Array.from(new Set(allEvents.map((e) => e.equipe))).join(" / ");
    const funcoesAll = Array.from(new Set(allEvents.map((e) => e.funcao))).join(" / ");

    els.modalPersonCategory.textContent =
      ref.categoria === "Jogador" ? "JOGADOR" : `COMISSÃO TÉCNICA · ${funcoesAll.toUpperCase()}`;
    els.modalPersonName.textContent = ref.nome;
    els.modalPersonTeam.textContent = `Equipe(s): ${equipesAll}`;

    const y = events.filter((e) => e.tipo_cartao === "Amarelo").length;
    const rd = events.filter((e) => e.subtipo_cartao === "Cartão Vermelho Direto").length;
    const r2 = events.filter((e) => e.segundo_amarelo).length;

    els.modalYellows.textContent = fmtNum(y);
    els.modalRedDirect.textContent = fmtNum(rd);
    els.modalRedSecond.textContent = fmtNum(r2);
    els.modalTotal.textContent = fmtNum(events.length);

    if (hasActiveFilters() && filteredEvents.length !== allEvents.length) {
      els.modalFilterScopeRow.classList.remove("hidden");
      if (state.modalFullHistory) {
        els.modalScopeText.textContent = `Exibindo temporada completa (${allEvents.length} registro(s)).`;
        els.btnToggleFullHistory.textContent = `Voltar ao recorte filtrado (${filteredEvents.length})`;
      } else {
        els.modalScopeText.textContent = `Exibindo ${filteredEvents.length} de ${allEvents.length} registro(s) conforme os filtros ativos.`;
        els.btnToggleFullHistory.textContent = `Ver temporada completa (${allEvents.length})`;
      }
    } else {
      els.modalFilterScopeRow.classList.add("hidden");
    }

    els.modalCardsList.innerHTML = displayEvents
      .map((ev) => {
        let tagClass = "card-tag--yellow";
        let tagText = "Cartão Amarelo";
        if (ev.tipo_cartao === "Vermelho") {
          if (ev.segundo_amarelo) {
            tagClass = "card-tag--red-second";
            tagText = "Vermelho · 2º Cartão Amarelo";
          } else {
            tagClass = "card-tag--red-direct";
            tagText = "Cartão Vermelho Direto";
          }
        } else if (ev.convertido_em_vermelho) {
          tagClass = "card-tag--converted";
          tagText = "1º Amarelo (convertido em 2ºA · não somado)";
        }
        const roleDetail = ev.categoria === "Jogador" ? `Camisa ${ev.codigo_sumula}` : ev.funcao;

        return `
          <div class="event-item${ev.convertido_em_vermelho ? " event-item--converted" : ""}">
            <div class="event-top">
              <div>
                <span class="event-match">Rodada ${String(ev.rodada).padStart(2, "0")} · ${escapeHtml(ev.partida)}</span>
                <div class="event-meta">
                  Data: ${escapeHtml(ev.data)} ${escapeHtml(ev.hora)} · Equipe: <strong>${escapeHtml(ev.equipe)}</strong> (${escapeHtml(roleDetail)}) · Tempo: ${escapeHtml(ev.tempo)} (${escapeHtml(ev.periodo)})
                </div>
              </div>
              <span class="card-tag ${tagClass}">${tagText}</span>
            </div>
            <div class="event-reason">${escapeHtml(ev.motivo || "Motivo não especificado na súmula.")}</div>
          </div>`;
      })
      .join("");
  }

  function closePersonModal() {
    els.personModal.classList.add("hidden");
    document.body.style.overflow = "";
    state.modalPersonKey = null;
  }

  function openAuditModal() {
    const v = state.validacao;
    if (!v) return;
    const m = v.meta;
    const futureGames = state.partidas.filter((p) => p.status !== "REALIZADA");

    const rolesHtml = Object.entries(v.por_funcao || {})
      .map(([k, val]) => `<li><strong>${escapeHtml(k)}:</strong> ${fmtNum(val)} registro(s)</li>`)
      .join("");

    const futureHtml = futureGames
      .map(
        (g) =>
          `<li>Rodada ${String(g.rodada).padStart(2, "0")} · ${escapeHtml(g.data)} ${escapeHtml(g.hora)} — ${escapeHtml(g.mandante)} x ${escapeHtml(g.visitante)}</li>`
      )
      .join("");

    els.auditBody.innerHTML = `
      <div class="audit-grid">
        <div class="audit-box">
          <div class="audit-box-label">Súmulas PDF Processadas</div>
          <div class="audit-box-val">${fmtNum(m.total_pdfs_processados)} / ${fmtNum(m.total_partidas)} jogos</div>
        </div>
        <div class="audit-box">
          <div class="audit-box-label">Alertas / Inconsistências</div>
          <div class="audit-box-val">${fmtNum(v.warnings_count)} (0 sobreposições)</div>
        </div>
        <div class="audit-box">
          <div class="audit-box-label">Amarelos Extraídos</div>
          <div class="audit-box-val text-yellow">${fmtNum(m.total_amarelos)}</div>
        </div>
        <div class="audit-box">
          <div class="audit-box-label">Vermelhos Extraídos</div>
          <div class="audit-box-val text-red">${fmtNum(m.total_vermelhos)} (${fmtNum(m.total_vermelhos_diretos)} dir. + ${fmtNum(m.total_vermelhos_2_amarelo)} 2ºA)</div>
        </div>
      </div>
      <p style="font-size:13px;color:var(--text-soft);margin-top:0">
        <strong>Metodologia Oficial CBF (Manual de Competições 2026, item 2.5.1):</strong> Nas ${fmtNum(m.total_vermelhos_2_amarelo)} expulsões por 2º cartão amarelo (inciso III), os amarelos daquela partida não entram na soma de advertências (contabiliza-se apenas 1 cartão vermelho: <strong>${fmtNum(m.total_amarelos_brutos_sumula)}</strong> brutos − <strong>${fmtNum(m.amarelos_convertidos_em_vermelho)}</strong> convertidos = <strong>${fmtNum(m.total_amarelos)}</strong> oficiais). Nos ${fmtNum(m.amarelos_mantidos_com_vermelho_direto)} casos de amarelo seguido de vermelho direto (inciso I), o amarelo inicial permanece computado. Sobreposição jogador × comissão: <strong>${fmtNum(m.sobreposicao_jogador_comissao)}</strong>.
      </p>
      <h4 style="margin:14px 0 6px;font-size:13px;color:var(--emerald)">Distribuição por Categoria / Função</h4>
      <ul class="audit-list">${rolesHtml}</ul>
      <h4 style="margin:14px 0 6px;font-size:13px;color:var(--blue)">Partidas Ainda Não Realizadas (${futureGames.length} jogos — Rodada 38)</h4>
      <ul class="audit-list">${futureHtml || "<li>Nenhuma partida pendente.</li>"}</ul>
    `;

    els.auditModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeAuditModal() {
    els.auditModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  function exportFilteredCsv() {
    const rows = getFilteredCards();
    const cols = [
      "rodada",
      "data",
      "hora",
      "partida",
      "equipe",
      "nome",
      "categoria",
      "funcao",
      "codigo_sumula",
      "tipo_cartao",
      "subtipo_cartao",
      "tempo",
      "periodo",
      "motivo",
      "arquivo_pdf",
    ];
    const esc = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const lines = [cols.join(";")];
    for (const r of rows) {
      lines.push(cols.map((c) => esc(r[c])).join(";"));
    }
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "brasileirao_2026_cartoes_filtrado.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function populateSelects() {
    for (const eq of state.equipes) {
      const opt = document.createElement("option");
      opt.value = eq;
      opt.textContent = eq;
      els.filterTeam.appendChild(opt);
    }

    const totalRounds = state.meta ? state.meta.total_rodadas : 38;
    const playedRounds = state.meta ? state.meta.rodadas_realizadas : 37;
    for (let r = 1; r <= totalRounds; r++) {
      const opt = document.createElement("option");
      opt.value = String(r);
      opt.textContent =
        r > playedRounds
          ? `Rodada ${String(r).padStart(2, "0")} (Agendada — 02/12/2026)`
          : `Rodada ${String(r).padStart(2, "0")}`;
      els.filterRound.appendChild(opt);
    }
  }

  function toggleClubFilter(clubName) {
    state.filters.team = state.filters.team === clubName ? "ALL" : clubName;
    els.filterTeam.value = state.filters.team;
    state.page = 1;
    renderAll();
  }

  function bindEvents() {
    els.filterTeam.addEventListener("change", (e) => {
      state.filters.team = e.target.value;
      state.page = 1;
      renderAll();
    });
    els.filterCategory.addEventListener("change", (e) => {
      state.filters.category = e.target.value;
      state.page = 1;
      renderAll();
    });
    els.filterCardType.addEventListener("change", (e) => {
      state.filters.cardType = e.target.value;
      state.page = 1;
      renderAll();
    });
    els.filterRound.addEventListener("change", (e) => {
      state.filters.round = e.target.value;
      state.page = 1;
      renderAll();
    });
    els.filterName.addEventListener("input", (e) => {
      state.filters.name = e.target.value;
      state.page = 1;
      renderAll();
    });

    els.btnResetFilters.addEventListener("click", () => {
      state.filters = { team: "ALL", category: "ALL", cardType: "ALL", round: "ALL", name: "" };
      els.filterTeam.value = "ALL";
      els.filterCategory.value = "ALL";
      els.filterCardType.value = "ALL";
      els.filterRound.value = "ALL";
      els.filterName.value = "";
      state.page = 1;
      renderAll();
    });

    els.pageSizeSelect.addEventListener("change", (e) => {
      state.pageSize = e.target.value;
      state.page = 1;
      renderAll();
    });

    els.btnPrevPage.addEventListener("click", () => {
      if (state.page > 1) {
        state.page -= 1;
        renderAll();
      }
    });
    els.btnNextPage.addEventListener("click", () => {
      state.page += 1;
      renderAll();
    });

    // Ordenação Ranking por Clube
    document.querySelectorAll(".club-sort-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.clubSort;
        if (state.clubSort.key === key) {
          state.clubSort.dir = state.clubSort.dir === "asc" ? "desc" : "asc";
        } else {
          state.clubSort.key = key;
          state.clubSort.dir = key === "equipe" ? "asc" : "desc";
        }
        renderAll();
      });
    });

    // Clique em clube no Ranking por Clube filtra pelo clube
    els.clubRankingBody.addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-club]");
      if (tr) toggleClubFilter(tr.dataset.club);
    });
    els.clubRankingBody.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const tr = e.target.closest("tr[data-club]");
        if (tr) {
          e.preventDefault();
          toggleClubFilter(tr.dataset.club);
        }
      }
    });

    // Ordenação Ranking Individual
    document.querySelectorAll(".individual-table .sort-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.sort;
        if (state.sort.key === key) {
          state.sort.dir = state.sort.dir === "asc" ? "desc" : "asc";
        } else {
          state.sort.key = key;
          state.sort.dir = key === "nome" || key === "equipe" ? "asc" : "desc";
        }
        state.page = 1;
        renderAll();
      });
    });

    els.rankingBody.addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-person-key]");
      if (tr) openPersonModal(tr.dataset.personKey);
    });
    els.rankingBody.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const tr = e.target.closest("tr[data-person-key]");
        if (tr) {
          e.preventDefault();
          openPersonModal(tr.dataset.personKey);
        }
      }
    });

    els.btnCloseModal.addEventListener("click", closePersonModal);
    els.personModal.addEventListener("click", (e) => {
      if (e.target === els.personModal) closePersonModal();
    });
    els.btnToggleFullHistory.addEventListener("click", () => {
      state.modalFullHistory = !state.modalFullHistory;
      renderPersonModal();
    });

    els.btnAudit.addEventListener("click", openAuditModal);
    els.btnCloseAudit.addEventListener("click", closeAuditModal);
    els.auditModal.addEventListener("click", (e) => {
      if (e.target === els.auditModal) closeAuditModal();
    });

    els.btnExportCsv.addEventListener("click", exportFilteredCsv);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!els.personModal.classList.contains("hidden")) closePersonModal();
        if (!els.auditModal.classList.contains("hidden")) closeAuditModal();
      }
    });
  }

  async function init() {
    [
      "metaCoverage",
      "metaSync",
      "filterTeam",
      "filterCategory",
      "filterCardType",
      "filterRound",
      "filterName",
      "btnResetFilters",
      "activeFilterCount",
      "round38Notice",
      "kpiYellow",
      "kpiYellowSub",
      "kpiRed",
      "kpiRedSub",
      "kpiPeople",
      "kpiPeopleSub",
      "kpiTopTeam",
      "kpiTopTeamSub",
      "clubRankingCount",
      "clubRankingBody",
      "clubRankingFoot",
      "rankingCount",
      "pageSizeSelect",
      "rankingBody",
      "paginationInfo",
      "btnPrevPage",
      "btnNextPage",
      "personModal",
      "btnCloseModal",
      "modalPersonCategory",
      "modalPersonName",
      "modalPersonTeam",
      "modalYellows",
      "modalRedDirect",
      "modalRedSecond",
      "modalTotal",
      "modalFilterScopeRow",
      "modalScopeText",
      "btnToggleFullHistory",
      "modalCardsList",
      "btnAudit",
      "auditModal",
      "btnCloseAudit",
      "auditBody",
      "btnExportCsv",
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });

    try {
      const [cartoesResp, valResp] = await Promise.all([
        fetch("/data/cartoes.json"),
        fetch("/data/validacao.json"),
      ]);
      if (!cartoesResp.ok) throw new Error(`Falha ao carregar cartoes.json (${cartoesResp.status})`);
      const payload = await cartoesResp.json();
      state.meta = payload.meta;
      state.equipes = payload.equipes;
      state.partidas = payload.partidas;
      state.cartoes = payload.cartoes;
      state.validacao = valResp.ok ? await valResp.json() : null;

      els.metaCoverage.textContent = `${state.meta.rodadas_realizadas}/${state.meta.total_rodadas} rodadas realizadas · ${fmtNum(state.meta.partidas_realizadas)} súmulas oficiais · ${fmtNum(state.meta.total_registros)} cartões`;
      const dt = new Date(state.meta.gerado_em);
      els.metaSync.textContent = `Base consolidada em ${dt.toLocaleString("pt-BR")} · Rodada 38 prevista para 02/12/2026`;

      populateSelects();
      els.filterTeam.value = "ALL";
      els.filterCategory.value = "ALL";
      els.filterCardType.value = "ALL";
      els.filterRound.value = "ALL";
      els.filterName.value = "";
      bindEvents();
      renderAll();
    } catch (err) {
      els.metaCoverage.textContent = "Erro ao carregar base de dados";
      els.rankingBody.innerHTML = `<tr><td colspan="7" class="empty-cell">Erro ao carregar os dados: ${escapeHtml(err.message)}</td></tr>`;
      console.error(err);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
