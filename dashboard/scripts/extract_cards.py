#!/usr/bin/env python3
"""
Extrator e consolidador de cartões disciplinares das súmulas oficiais (PDF)
do Campeonato Brasileiro Série A 2026.

Lê exclusivamente os arquivos originais em:
  ../Campeonato Brasileiro/Controle_Completude.csv
  ../Campeonato Brasileiro/Rodada XX/*.pdf

Sem modificar ou sobrescrever nenhum arquivo original.
Pode ser reexecutado a qualquer momento quando novas súmulas forem adicionadas.
"""

from __future__ import annotations

import csv
import glob
import hashlib
import json
import os
import re
import unicodedata
import zlib
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_SRC_DIR = BASE_DIR.parent / "Campeonato Brasileiro"
CONTROLE_CSV = DATA_SRC_DIR / "Controle_Completude.csv"
OUT_DATA_DIR = BASE_DIR / "data"

FOOTER_RE = re.compile(
    r"^(Confederação Brasileira de Futebol|Publicação da Súmula:|Emissão desta via:|Página \d+/\d+|\s*\d+\s*/\s*\d+\s*)$"
)
TIME_RE = re.compile(r"^(\+?\d{1,2}(:\d{2})?|-)$")
PERIOD_RE = re.compile(r"^(1T|2T|INT|PJ|AJ|PR1|PR2)$")

ROLE_LABELS = {
    "TC": "Técnico",
    "AT": "Assistente Técnico",
    "PF": "Preparador Físico",
    "TG": "Treinador de Goleiros",
    "MD": "Médico",
    "FT": "Fisioterapeuta",
    "MG": "Massagista",
    "ADT": "Analista de Desempenho",
}

TEAM_CANON = {
    "athletico paranaense": "Athletico Paranaense",
    "atletico mineiro": "Atlético Mineiro",
    "bahia": "Bahia",
    "botafogo": "Botafogo",
    "chapecoense": "Chapecoense",
    "corinthians": "Corinthians",
    "coritiba": "Coritiba SAF",
    "cruzeiro": "Cruzeiro",
    "flamengo": "Flamengo",
    "fluminense": "Fluminense",
    "gremio": "Grêmio",
    "internacional": "Internacional",
    "mirassol": "Mirassol",
    "palmeiras": "Palmeiras",
    "red bull bragantino": "Red Bull Bragantino",
    "remo": "Remo",
    "santos": "Santos FC",
    "sao paulo": "São Paulo",
    "vasco da gama": "Vasco da Gama SAF",
    "vitoria": "Vitória",
}


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(c for c in nfkd if not unicodedata.combining(c))


def norm_key(text: str) -> str:
    return re.sub(r"\s+", " ", strip_accents(text).lower()).strip()


def canon_team(raw_team: str) -> str:
    s = raw_team.strip()
    s = re.sub(r"\s*/\s*[A-Z]{2}$", "", s).strip()
    s = re.sub(r"\s*-\s*[A-Z]{2}$", "", s).strip()
    # Remove sufixos S.a.f. / SAF / Saf / FC / Fc com segurança
    s = re.sub(r"(?i)\b(?:s\.a\.f\.?|saf|fc)\b\.?", "", s).strip()
    key = norm_key(s)
    return TEAM_CANON.get(key, raw_team.strip())


def extract_content_tokens(pdf_bytes: bytes) -> list[str]:
    """Descompacta streams FlateDecode via /Length exato e extrai strings PDF."""
    tokens: list[str] = []
    for m in re.finditer(rb"<<(.*?)>>\s*stream\r?\n", pdf_bytes, re.S):
        dict_bytes = m.group(1)
        start = m.end()
        lm = re.search(rb"/Length\s+(\d+)", dict_bytes)
        if not lm:
            continue
        length = int(lm.group(1))
        data = pdf_bytes[start : start + length]
        if b"/FlateDecode" not in dict_bytes:
            continue
        try:
            dec = zlib.decompress(data)
        except Exception:
            continue
        txt = dec.decode("latin-1", errors="ignore")
        if "BT" in txt or "Tj" in txt or "TJ" in txt:
            parts = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", txt)
            for p in parts:
                cleaned = (
                    p.replace(r"\(", "(")
                    .replace(r"\)", ")")
                    .replace(r"\\", "\\")
                )
                tokens.append(cleaned)
    return tokens


def clean_card_slice(sl: list[str]) -> list[str]:
    out = []
    for t in sl:
        ts = t.strip()
        if not ts:
            continue
        if FOOTER_RE.match(t):
            continue
        if re.match(r"^[A-Z]{2,4}\s*-\s*", ts):
            continue
        out.append(ts)
    return out


def load_controle_metadata() -> dict[str, dict]:
    """Carrega metadados das partidas de Controle_Completude.csv indexados por caminho e por (rodada, mandante, visitante)."""
    by_filename: dict[str, dict] = {}
    all_rows: list[dict] = []
    if not CONTROLE_CSV.exists():
        return {"by_filename": by_filename, "rows": all_rows}
    with CONTROLE_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, delimiter=";")
        for row in reader:
            all_rows.append(row)
            p = row.get("Caminho_Arquivo", "").strip()
            if p:
                by_filename[Path(p).name] = row
    return {"by_filename": by_filename, "rows": all_rows}


def parse_pdf(pdf_path: Path, controle_meta: dict | None) -> tuple[dict, list[dict], list[str]]:
    raw = pdf_path.read_bytes()
    toks = extract_content_tokens(raw)
    warnings: list[str] = []

    round_match = re.search(r"Rodada (\d+)", str(pdf_path))
    rodada = int(round_match.group(1)) if round_match else 0

    def header_val(label: str) -> str:
        if label in toks:
            idx = toks.index(label)
            if idx + 1 < len(toks):
                return toks[idx + 1].strip()
        return ""

    data_pdf = header_val("Data:")
    hora_pdf = header_val("Horário:")
    estadio_pdf = header_val("Estádio:")
    jogo_pdf = header_val("Jogo:")
    num_jogo_pdf = ""
    for t in toks[:10]:
        if t.startswith("Jogo:"):
            num_jogo_pdf = t.replace("Jogo:", "").strip()
            break

    # Resultado Final
    placar_mandante = ""
    placar_visitante = ""
    for t in toks[:120]:
        rm = re.search(r"Resultado Final:\s*(\d+)\s*X\s*(\d+)", t)
        if rm:
            placar_mandante, placar_visitante = rm.group(1), rm.group(2)
            break

    if controle_meta:
        mandante = canon_team(controle_meta.get("Mandante", ""))
        visitante = canon_team(controle_meta.get("Visitante", ""))
        data_jogo = controle_meta.get("Data", data_pdf).strip()
        hora_jogo = controle_meta.get("Hora", hora_pdf).strip()
        local_jogo = controle_meta.get("Local", estadio_pdf).strip()
        id_jogo_cbf = controle_meta.get("ID_Jogo_CBF", "").strip()
        num_jogo = controle_meta.get("Numero_Jogo", num_jogo_pdf).strip()
        gm = controle_meta.get("Gols_Mandante", placar_mandante).strip()
        gv = controle_meta.get("Gols_Visitante", placar_visitante).strip()
    else:
        # Fallback para PDFs novos ainda não listados no CSV
        parts_j = jogo_pdf.split(" X ")
        mandante = canon_team(parts_j[0]) if len(parts_j) == 2 else ""
        visitante = canon_team(parts_j[1]) if len(parts_j) == 2 else ""
        data_jogo = data_pdf
        hora_jogo = hora_pdf
        local_jogo = estadio_pdf
        id_jogo_cbf = ""
        num_jogo = num_jogo_pdf
        gm, gv = placar_mandante, placar_visitante

    if "Cartões Amarelos" not in toks or "Cartões Vermelhos" not in toks:
        warnings.append(f"Seção de cartões ausente em {pdf_path.name}")
        return {}, [], warnings

    iy = toks.index("Cartões Amarelos")
    ir = toks.index("Cartões Vermelhos")
    io = next(
        (
            idx
            for idx in range(ir + 1, len(toks))
            if toks[idx].startswith("Ocorrências")
            or toks[idx] in ("Substituições", "Observações Eventuais")
        ),
        len(toks),
    )

    y_toks = clean_card_slice(toks[iy + 1 : ir])
    r_toks = clean_card_slice(toks[ir + 1 : io])

    cards: list[dict] = []
    match_label = f"{mandante} {gm}x{gv} {visitante}" if gm != "" and gv != "" else f"{mandante} x {visitante}"

    # Cartões Amarelos
    if y_toks and "NÃO HOUVE" not in y_toks[0]:
        i = 0
        while i < len(y_toks):
            if y_toks[i : i + 5] == ["Tempo", "1T/2T", "Nº", "Nome do Jogador", "Equipe"]:
                i += 5
                continue
            if i + 4 < len(y_toks) and TIME_RE.match(y_toks[i]) and PERIOD_RE.match(y_toks[i + 1]):
                tempo = y_toks[i]
                periodo = y_toks[i + 1]
                codigo = y_toks[i + 2]
                nome = y_toks[i + 3]
                equipe = canon_team(y_toks[i + 4])
                i += 5
                motivo_parts = []
                while i < len(y_toks):
                    if y_toks[i : i + 5] == ["Tempo", "1T/2T", "Nº", "Nome do Jogador", "Equipe"]:
                        break
                    if i + 4 < len(y_toks) and TIME_RE.match(y_toks[i]) and PERIOD_RE.match(y_toks[i + 1]):
                        break
                    motivo_parts.append(y_toks[i])
                    i += 1
                is_player = codigo.isdigit()
                cards.append(
                    {
                        "rodada": rodada,
                        "data": data_jogo,
                        "hora": hora_jogo,
                        "id_jogo_cbf": id_jogo_cbf,
                        "num_jogo": num_jogo,
                        "mandante": mandante,
                        "visitante": visitante,
                        "placar": f"{gm}x{gv}" if gm != "" else "",
                        "partida": match_label,
                        "local": local_jogo,
                        "arquivo_pdf": pdf_path.name,
                        "nome": nome,
                        "nome_chave": norm_key(nome),
                        "equipe": equipe,
                        "categoria": "Jogador" if is_player else "Comissão Técnica",
                        "funcao": "Jogador" if is_player else ROLE_LABELS.get(codigo, codigo),
                        "codigo_sumula": codigo,
                        "tipo_cartao": "Amarelo",
                        "subtipo_cartao": "Amarelo",
                        "segundo_amarelo": False,
                        "tempo": tempo,
                        "periodo": periodo,
                        "motivo": re.sub(r"\s+", " ", " ".join(motivo_parts)).strip(),
                    }
                )
            else:
                warnings.append(f"Token inesperado em Cartões Amarelos ({pdf_path.name}): {y_toks[i:i+4]}")
                i += 1

    # Cartões Vermelhos
    if r_toks and "NÃO HOUVE" not in r_toks[0]:
        i = 0
        while i < len(r_toks):
            if r_toks[i : i + 4] == ["Tempo", "1T/2T", "Nº", "Nome do Jogador"]:
                i += 4
                continue
            if i + 4 < len(r_toks) and TIME_RE.match(r_toks[i]) and PERIOD_RE.match(r_toks[i + 1]):
                tempo = r_toks[i]
                periodo = r_toks[i + 1]
                codigo = r_toks[i + 2]
                nome_eq = r_toks[i + 3]
                tipo_exp = r_toks[i + 4]
                if " - " in nome_eq:
                    nome, eq_raw = nome_eq.rsplit(" - ", 1)
                else:
                    nome, eq_raw = nome_eq, ""
                    warnings.append(f"Sem separador equipe em vermelho ({pdf_path.name}): {nome_eq}")
                nome = nome.strip()
                equipe = canon_team(eq_raw)
                i += 5
                motivo_parts = []
                while i < len(r_toks):
                    if r_toks[i : i + 4] == ["Tempo", "1T/2T", "Nº", "Nome do Jogador"]:
                        break
                    if i + 4 < len(r_toks) and TIME_RE.match(r_toks[i]) and PERIOD_RE.match(r_toks[i + 1]):
                        break
                    motivo_parts.append(r_toks[i])
                    i += 1
                is_player = codigo.isdigit()
                is_2nd = "2º" in tipo_exp or "2o" in tipo_exp.lower()
                cards.append(
                    {
                        "rodada": rodada,
                        "data": data_jogo,
                        "hora": hora_jogo,
                        "id_jogo_cbf": id_jogo_cbf,
                        "num_jogo": num_jogo,
                        "mandante": mandante,
                        "visitante": visitante,
                        "placar": f"{gm}x{gv}" if gm != "" else "",
                        "partida": match_label,
                        "local": local_jogo,
                        "arquivo_pdf": pdf_path.name,
                        "nome": nome,
                        "nome_chave": norm_key(nome),
                        "equipe": equipe,
                        "categoria": "Jogador" if is_player else "Comissão Técnica",
                        "funcao": "Jogador" if is_player else ROLE_LABELS.get(codigo, codigo),
                        "codigo_sumula": codigo,
                        "tipo_cartao": "Vermelho",
                        "subtipo_cartao": "2º Cartão Amarelo" if is_2nd else "Cartão Vermelho Direto",
                        "segundo_amarelo": is_2nd,
                        "tempo": tempo,
                        "periodo": periodo,
                        "motivo": re.sub(r"\s+", " ", " ".join(motivo_parts)).strip(),
                    }
                )
            else:
                warnings.append(f"Token inesperado em Cartões Vermelhos ({pdf_path.name}): {r_toks[i:i+4]}")
                i += 1

    match_info = {
        "rodada": rodada,
        "num_jogo": num_jogo,
        "id_jogo_cbf": id_jogo_cbf,
        "data": data_jogo,
        "hora": hora_jogo,
        "mandante": mandante,
        "visitante": visitante,
        "gols_mandante": int(gm) if gm.isdigit() else None,
        "gols_visitante": int(gv) if gv.isdigit() else None,
        "local": local_jogo,
        "status": "REALIZADA",
        "arquivo_pdf": pdf_path.name,
        "amarelos": sum(1 for c in cards if c["tipo_cartao"] == "Amarelo"),
        "vermelhos": sum(1 for c in cards if c["tipo_cartao"] == "Vermelho"),
    }
    return match_info, cards, warnings


def main() -> None:
    OUT_DATA_DIR.mkdir(parents=True, exist_ok=True)
    controle = load_controle_metadata()
    by_filename = controle["by_filename"]

    pdf_paths = sorted(
        Path(p) for p in glob.glob(str(DATA_SRC_DIR / "Rodada *" / "*.pdf"))
    )

    all_cards: list[dict] = []
    partidas_realizadas: list[dict] = []
    all_warnings: list[str] = []
    seen_pdfs: set[str] = set()

    for pdf_path in pdf_paths:
        seen_pdfs.add(pdf_path.name)
        cmeta = by_filename.get(pdf_path.name)
        match_info, cards, warnings = parse_pdf(pdf_path, cmeta)
        if match_info:
            partidas_realizadas.append(match_info)
        all_cards.extend(cards)
        all_warnings.extend(warnings)

    # Incluir partidas futuras / ainda não realizadas listadas no Controle_Completude.csv
    partidas_nao_realizadas: list[dict] = []
    for row in controle["rows"]:
        if row.get("Status_Partida") != "REALIZADA":
            partidas_nao_realizadas.append(
                {
                    "rodada": int(row["Rodada"]),
                    "num_jogo": row.get("Numero_Jogo", ""),
                    "id_jogo_cbf": row.get("ID_Jogo_CBF", ""),
                    "data": row.get("Data", ""),
                    "hora": row.get("Hora", ""),
                    "mandante": canon_team(row.get("Mandante", "")),
                    "visitante": canon_team(row.get("Visitante", "")),
                    "gols_mandante": None,
                    "gols_visitante": None,
                    "local": row.get("Local", ""),
                    "status": "AGENDADA_NAO_REALIZADA",
                    "arquivo_pdf": "",
                    "amarelos": 0,
                    "vermelhos": 0,
                }
            )

    all_partidas = sorted(
        partidas_realizadas + partidas_nao_realizadas,
        key=lambda x: (x["rodada"], int(x["num_jogo"] or 0)),
    )

    # Ordenação determinística e atribuição de ID único a cada evento de cartão
    all_cards.sort(
        key=lambda c: (
            c["rodada"],
            int(c["num_jogo"] or 0),
            0 if c["tipo_cartao"] == "Amarelo" else 1,
            c["periodo"],
            c["tempo"],
            c["nome"],
        )
    )
    for idx, c in enumerate(all_cards, start=1):
        c["id"] = idx

    # Validação e aplicação da metodologia oficial CBF (Manual de Competições 2026, item 2.5.1):
    # - Inciso I: 1º amarelo + Vermelho Direto na mesma partida -> o amarelo inicial PERMANECE computado.
    # - Inciso III: 1º amarelo + 2º Cartão Amarelo (expulsão) na mesma partida -> tais amarelos NÃO são computados (conta-se apenas 1 Cartão Vermelho).
    cards_by_match_person: dict[tuple[str, str], list[dict]] = defaultdict(list)
    for c in all_cards:
        c["computado_cbf"] = True
        c["convertido_em_vermelho"] = False
        cards_by_match_person[(c["arquivo_pdf"], c["nome_chave"])].append(c)

    segundo_amarelo_sem_primeiro = 0
    amarelos_convertidos_cbf = 0
    amarelos_mantidos_com_vermelho_direto = 0

    for key_mp, evs in cards_by_match_person.items():
        has_2nd_yellow = any(x["segundo_amarelo"] for x in evs)
        has_direct_red = any(x["tipo_cartao"] == "Vermelho" and not x["segundo_amarelo"] for x in evs)
        yellows = [x for x in evs if x["tipo_cartao"] == "Amarelo"]

        if has_2nd_yellow:
            if len(yellows) != 1:
                segundo_amarelo_sem_primeiro += 1
                all_warnings.append(
                    f"2º amarelo com {len(yellows)} amarelos prévios na súmula: {key_mp[0]} - {key_mp[1]}"
                )
            for y in yellows:
                y["computado_cbf"] = False
                y["convertido_em_vermelho"] = True
                amarelos_convertidos_cbf += 1
        elif has_direct_red and yellows:
            amarelos_mantidos_com_vermelho_direto += len(yellows)

    equipes = sorted(set(TEAM_CANON.values()))
    unknown_teams = sorted({c["equipe"] for c in all_cards} - set(equipes))
    if unknown_teams:
        all_warnings.append(f"Equipes não canonizadas detectadas: {unknown_teams}")
        equipes = sorted(set(equipes) | set(unknown_teams))

    cbf_cards = [c for c in all_cards if c["computado_cbf"]]
    pessoas_unicas = {(c["nome_chave"], c["categoria"]) for c in cbf_cards}
    jogadores_unicos = {c["nome_chave"] for c in cbf_cards if c["categoria"] == "Jogador"}
    comissao_unica = {c["nome_chave"] for c in cbf_cards if c["categoria"] == "Comissão Técnica"}

    total_amarelos_brutos = sum(1 for c in all_cards if c["tipo_cartao"] == "Amarelo")
    total_amarelos_cbf = sum(1 for c in cbf_cards if c["tipo_cartao"] == "Amarelo")
    total_vermelhos = sum(1 for c in cbf_cards if c["tipo_cartao"] == "Vermelho")
    total_v_direto = sum(1 for c in cbf_cards if c["subtipo_cartao"] == "Cartão Vermelho Direto")
    total_v_2a = sum(1 for c in cbf_cards if c["segundo_amarelo"])

    meta = {
        "competicao": "Campeonato Brasileiro Série A 2026",
        "fonte": "Súmulas Oficiais CBF (PDF)",
        "metodologia_oficial": "Manual de Competições CBF 2026 (item 2.5.1, incisos I e III) e REC 2026 (Art. 15)",
        "gerado_em": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "total_pdfs_processados": len(pdf_paths),
        "total_rodadas": len({p["rodada"] for p in all_partidas}),
        "rodadas_realizadas": len({p["rodada"] for p in partidas_realizadas}),
        "total_partidas": len(all_partidas),
        "partidas_realizadas": len(partidas_realizadas),
        "partidas_nao_realizadas": len(partidas_nao_realizadas),
        "total_registros_sumula": len(all_cards),
        "total_registros": len(cbf_cards),
        "total_amarelos": total_amarelos_cbf,
        "total_amarelos_brutos_sumula": total_amarelos_brutos,
        "amarelos_convertidos_em_vermelho": amarelos_convertidos_cbf,
        "amarelos_mantidos_com_vermelho_direto": amarelos_mantidos_com_vermelho_direto,
        "total_vermelhos": total_vermelhos,
        "total_vermelhos_diretos": total_v_direto,
        "total_vermelhos_2_amarelo": total_v_2a,
        "total_pessoas_advertidas": len(pessoas_unicas),
        "total_jogadores_advertidos": len(jogadores_unicos),
        "total_comissao_advertida": len(comissao_unica),
        "sobreposicao_jogador_comissao": len(jogadores_unicos & comissao_unica),
    }

    payload = {
        "meta": meta,
        "equipes": equipes,
        "partidas": all_partidas,
        "cartoes": all_cards,
    }

    with (OUT_DATA_DIR / "cartoes.json").open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    with (OUT_DATA_DIR / "partidas.json").open("w", encoding="utf-8") as f:
        json.dump(all_partidas, f, ensure_ascii=False, indent=2)

    # Exportar CSV tabular dos cartões
    csv_fields = [
        "id",
        "rodada",
        "data",
        "hora",
        "id_jogo_cbf",
        "num_jogo",
        "mandante",
        "visitante",
        "placar",
        "partida",
        "local",
        "nome",
        "equipe",
        "categoria",
        "funcao",
        "codigo_sumula",
        "tipo_cartao",
        "subtipo_cartao",
        "segundo_amarelo",
        "computado_cbf",
        "convertido_em_vermelho",
        "tempo",
        "periodo",
        "motivo",
        "arquivo_pdf",
    ]
    with (OUT_DATA_DIR / "cartoes.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=csv_fields, delimiter=";")
        w.writeheader()
        for c in all_cards:
            w.writerow({k: c.get(k, "") for k in csv_fields})

    # Resumo de validação por equipe (metodologia oficial CBF)
    por_equipe: dict[str, dict] = {}
    for eq in equipes:
        eq_cards = [c for c in all_cards if c["equipe"] == eq and c["computado_cbf"]]
        eq_brutos = [c for c in all_cards if c["equipe"] == eq]
        por_equipe[eq] = {
            "amarelos": sum(1 for c in eq_cards if c["tipo_cartao"] == "Amarelo"),
            "amarelos_brutos_sumula": sum(1 for c in eq_brutos if c["tipo_cartao"] == "Amarelo"),
            "amarelos_convertidos": sum(1 for c in eq_brutos if c["convertido_em_vermelho"]),
            "vermelhos": sum(1 for c in eq_cards if c["tipo_cartao"] == "Vermelho"),
            "vermelhos_diretos": sum(1 for c in eq_cards if c["subtipo_cartao"] == "Cartão Vermelho Direto"),
            "vermelhos_2_amarelo": sum(1 for c in eq_cards if c["segundo_amarelo"]),
            "jogadores_amarelos": sum(1 for c in eq_cards if c["categoria"] == "Jogador" and c["tipo_cartao"] == "Amarelo"),
            "jogadores_vermelhos": sum(1 for c in eq_cards if c["categoria"] == "Jogador" and c["tipo_cartao"] == "Vermelho"),
            "comissao_amarelos": sum(1 for c in eq_cards if c["categoria"] == "Comissão Técnica" and c["tipo_cartao"] == "Amarelo"),
            "comissao_vermelhos": sum(1 for c in eq_cards if c["categoria"] == "Comissão Técnica" and c["tipo_cartao"] == "Vermelho"),
            "jogadores_cartoes": sum(1 for c in eq_cards if c["categoria"] == "Jogador"),
            "comissao_cartoes": sum(1 for c in eq_cards if c["categoria"] == "Comissão Técnica"),
            "total": len(eq_cards),
        }

    validacao = {
        "meta": meta,
        "warnings_count": len(all_warnings),
        "warnings": all_warnings,
        "segundo_amarelo_sem_primeiro": segundo_amarelo_sem_primeiro,
        "por_categoria": dict(Counter(c["categoria"] for c in all_cards if c["computado_cbf"])),
        "por_funcao": dict(Counter(c["funcao"] for c in all_cards if c["computado_cbf"])),
        "por_subtipo": dict(Counter(c["subtipo_cartao"] for c in all_cards if c["computado_cbf"])),
        "por_equipe": por_equipe,
    }
    with (OUT_DATA_DIR / "validacao.json").open("w", encoding="utf-8") as f:
        json.dump(validacao, f, ensure_ascii=False, indent=2)

    print("Extração concluída com sucesso!")
    print(json.dumps(meta, ensure_ascii=False, indent=2))
    print("Warnings:", len(all_warnings))


if __name__ == "__main__":
    main()
