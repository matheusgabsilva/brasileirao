#!/usr/bin/env python3
"""Prepare the static assets directory used by Cloudflare Workers."""

from __future__ import annotations

import shutil
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
OUTPUT_DIR = BASE_DIR / "dist"
PUBLIC_DATA_DIR = OUTPUT_DIR / "data"
DATA_FILES = ("cartoes.json", "partidas.json", "validacao.json", "cartoes.csv")


def main() -> None:
    if not (DATA_DIR / "cartoes.json").is_file():
        raise SystemExit("Dados consolidados não encontrados em dashboard/data/.")

    if OUTPUT_DIR.exists():
        shutil.rmtree(OUTPUT_DIR)

    shutil.copytree(PUBLIC_DIR, OUTPUT_DIR)
    PUBLIC_DATA_DIR.mkdir(parents=True, exist_ok=True)

    for filename in DATA_FILES:
        source = DATA_DIR / filename
        if not source.is_file():
            raise SystemExit(f"Arquivo de dados obrigatório não encontrado: {source}")
        shutil.copy2(source, PUBLIC_DATA_DIR / filename)

    print(f"Assets do Worker preparados em {OUTPUT_DIR}.")


if __name__ == "__main__":
    main()
