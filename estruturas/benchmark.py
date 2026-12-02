"""Benchmark dos algoritmos de ordenação e de busca do PI 3 (AED).

Mede tempo (mediana de 3 execuções) e comparações, em entradas aleatórias,
já ordenadas e invertidas, e grava o resultado em resultados/benchmark.md.

    uv run python benchmark.py            # completo: ~3 min
    uv run python benchmark.py --rapido   # só tamanhos pequenos, para a CI

Os algoritmos O(n²) param em 10 mil itens: com 100 mil, cada execução levaria
mais de 15 minutos em Python. Isso é registrado na tabela como "não medido".
"""

import math
import pathlib
import platform
import random
import statistics
import sys
import time

from estruturas import Vetor, busca_binaria, busca_sequencial
from estruturas.ordenacao import ALGORITMOS

RAPIDO = "--rapido" in sys.argv
QUADRATICOS = ("insertion", "selection")
TAMANHOS = (1_000, 5_000) if RAPIDO else (1_000, 10_000, 100_000)
LIMITE_QUADRATICO = 5_000 if RAPIDO else 10_000
REPETICOES = 3
SEMENTE = 2026


def br(valor, casas=0) -> str:
    """Número no formato brasileiro: 1.234.567,89."""
    texto = f"{valor:,.{casas}f}"
    return texto.replace(",", "X").replace(".", ",").replace("X", ".")


def entradas(n):
    gerador = random.Random(SEMENTE + n)
    aleatoria = [gerador.random() for _ in range(n)]
    return (("aleatória", aleatoria), ("ordenada", sorted(aleatoria)), ("invertida", sorted(aleatoria, reverse=True)))


def medir_ordenacao(algoritmo, dados):
    tempos, comparacoes = [], 0
    for _ in range(REPETICOES):
        vetor = Vetor.de(dados)
        inicio = time.perf_counter()
        comparacoes = algoritmo(vetor)
        tempos.append(time.perf_counter() - inicio)
    return statistics.median(tempos), comparacoes


def medir_busca(n):
    vetor = Vetor.de(range(n))
    gerador = random.Random(SEMENTE)
    alvos = [gerador.randrange(n) for _ in range(200)]
    linhas = []
    for nome, funcao in (("sequencial", busca_sequencial), ("binária", busca_binaria)):
        inicio = time.perf_counter()
        total = sum(funcao(vetor, alvo)[1] for alvo in alvos)
        tempo = (time.perf_counter() - inicio) / len(alvos)
        linhas.append((nome, n, total / len(alvos), tempo))
    return linhas


def main():
    saida = pathlib.Path(__file__).resolve().parent / "resultados"
    saida.mkdir(exist_ok=True)
    md = [
        "# Benchmark de ordenação e busca",
        "",
        f"Gerado por `benchmark.py`{' --rapido' if RAPIDO else ''} em {time.strftime('%d/%m/%Y %H:%M')}. "
        f"Python {platform.python_version()}, {platform.machine()}, {platform.system()}. "
        f"Mediana de {REPETICOES} execuções; semente {SEMENTE}.",
        "",
        "## Ordenação",
        "",
        "| algoritmo | entrada | n | tempo (s) | comparações | comparações ÷ n log₂ n | comparações ÷ n² |",
        "|---|---|---:|---:|---:|---:|---:|",
    ]
    for n in TAMANHOS:
        for entrada, dados in entradas(n):
            for nome, algoritmo in ALGORITMOS:
                if nome in QUADRATICOS and n > LIMITE_QUADRATICO:
                    md.append(f"| {nome} | {entrada} | {br(n)} | não medido | — | — | — |")
                    continue
                tempo, comp = medir_ordenacao(algoritmo, dados)
                nlogn, n2 = comp / (n * math.log2(n)), comp / (n * n)
                md.append(f"| {nome} | {entrada} | {br(n)} | {br(tempo, 4)} | {br(comp)} | {br(nlogn, 2)} | {br(n2, 4)} |")
                print(f"{nome:9} {entrada:9} n={n:>7}  {tempo:8.4f} s  {comp:>12} comparações", flush=True)
    md += [
        "",
        "## Busca (200 alvos sorteados num vetor ordenado de 0 a n-1)",
        "",
        "| busca | n | comparações por busca | tempo por busca (ms) | log₂ n |",
        "|---|---:|---:|---:|---:|",
    ]
    for n in TAMANHOS:
        for nome, tamanho, comp, tempo in medir_busca(n):
            md.append(f"| {nome} | {br(tamanho)} | {br(comp, 1)} | {br(tempo * 1000, 4)} | {br(math.log2(tamanho), 1)} |")
            print(f"busca {nome:10} n={tamanho:>7}  {comp:10.1f} comparações  {tempo * 1000:.4f} ms", flush=True)
    nome_arquivo = "benchmark-rapido.md" if RAPIDO else "benchmark.md"
    (saida / nome_arquivo).write_text("\n".join(md) + "\n", encoding="utf-8")
    print(f"\nResultado em resultados/{nome_arquivo}")


if __name__ == "__main__":
    main()
