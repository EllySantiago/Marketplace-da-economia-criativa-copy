"""Benchmark de rede do Origem: latência, jitter, perda e vazão (rubrica de SO).

Roda de dentro da rede do compose, num container avulso da imagem do monitor,
então mede o caminho real entre os containers:

    docker compose run --rm --no-deps coletor /app/monitor/.venv/bin/python -m monitor.benchmark_rede /dados/benchmark-rede.md

Fora do compose, aponte para as portas publicadas:

    ALVOS="api=http://localhost:3333/saude,..." CATALOGO=http://localhost:3333/produtos \\
        uv run python -m monitor.benchmark_rede saida.md

Fase 1, por serviço: AMOSTRAS requisições em sequência, uma a cada PAUSA_MS.
Dá a latência (mínimo, mediana, p95, p99, máximo), o jitter, que é a média da
diferença entre latências seguidas, e a perda, que são as requisições sem
resposta 2xx dentro de TIMEOUT_S.

Fase 2, no catálogo (GET /produtos, a resposta mais pesada da loja): carga com
1, 10 e 50 clientes simultâneos por SEGUNDOS cada, os cenários baixo, moderado
e alto do plano de implantação. Dá requisições por segundo, vazão em bytes por
segundo, latência e perda sob carga.

Os percentis saem de um Vetor ordenado com o quick sort próprio (estruturas/).
"""

import math
import os
import platform
import sys
import threading
import time
import urllib.error
import urllib.request

from estruturas import ListaEncadeada, Vetor, quick_sort

ALVOS = os.environ.get(
    "ALVOS",
    "api=http://api:3333/saude,ia=http://ia:3001/healthz,site=http://frontend:3000/,catalogo=http://api:3333/produtos",
)
CATALOGO = os.environ.get("CATALOGO", "http://api:3333/produtos")
AMOSTRAS = int(os.environ.get("AMOSTRAS", 200))
PAUSA_MS = float(os.environ.get("PAUSA_MS", 20))
SEGUNDOS = float(os.environ.get("SEGUNDOS", 15))
TIMEOUT_S = float(os.environ.get("TIMEOUT_S", 2))
CENARIOS = (("baixo", 1), ("moderado", 10), ("alto", 50))


def requisitar(url: str):
    """(ok, latência em ms, bytes recebidos)."""
    inicio = time.perf_counter()
    try:
        with urllib.request.urlopen(url, timeout=TIMEOUT_S) as r:
            corpo = r.read()
            ok = 200 <= r.status < 300
    except (urllib.error.URLError, OSError):
        return False, (time.perf_counter() - inicio) * 1000, 0
    return ok, (time.perf_counter() - inicio) * 1000, len(corpo)


def percentil(ordenado: Vetor, p: float) -> float:
    """Percentil pelo método do posto mais próximo, num vetor já ordenado."""
    indice = max(0, min(len(ordenado) - 1, math.ceil(p / 100 * len(ordenado)) - 1))
    return ordenado[indice]


def resumir(medidas: ListaEncadeada) -> dict:
    """medidas: (ok, latência, bytes) na ordem em que aconteceram."""
    total = len(medidas)
    latencias = ListaEncadeada()
    diferencas = pares = 0.0
    anterior = None
    falhas = bytes_ = 0
    for ok, latencia, tamanho in medidas:
        if not ok:
            falhas += 1
            anterior = None
            continue
        latencias.inserir_fim(latencia)
        bytes_ += tamanho
        if anterior is not None:
            diferencas += abs(latencia - anterior)
            pares += 1
        anterior = latencia
    r = {"total": total, "falhas": falhas, "perda_pct": 100 * falhas / total if total else 0.0, "bytes": bytes_}
    if len(latencias):
        v = Vetor.de(latencias)
        quick_sort(v)
        r.update(minimo=v[0], mediana=percentil(v, 50), p95=percentil(v, 95), p99=percentil(v, 99), maximo=v[len(v) - 1])
        r["jitter"] = diferencas / pares if pares else 0.0
    return r


def latencia_por_servico(nome: str, url: str) -> dict:
    medidas = ListaEncadeada()
    for _ in range(AMOSTRAS):
        medidas.inserir_fim(requisitar(url))
        time.sleep(PAUSA_MS / 1000)
    r = resumir(medidas)
    r["nome"], r["url"] = nome, url
    return r


def vazao(url: str, clientes: int) -> dict:
    fim = time.perf_counter() + SEGUNDOS
    por_cliente = [ListaEncadeada() for _ in range(clientes)]

    def cliente(medidas):
        while time.perf_counter() < fim:
            medidas.inserir_fim(requisitar(url))

    inicio = time.perf_counter()
    threads = [threading.Thread(target=cliente, args=(m,)) for m in por_cliente]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    duracao = time.perf_counter() - inicio
    todas = ListaEncadeada()
    for medidas in por_cliente:
        for m in medidas:
            todas.inserir_fim(m)
    r = resumir(todas)
    r["clientes"], r["duracao"] = clientes, duracao
    r["req_s"] = (r["total"] - r["falhas"]) / duracao
    r["bytes_s"] = r["bytes"] / duracao
    return r


def br(valor, casas=1) -> str:
    texto = f"{valor:,.{casas}f}"
    return texto.replace(",", "X").replace(".", ",").replace("X", ".")


def tamanho(n: float) -> str:
    for unidade in ("B", "KB", "MB", "GB"):
        if n < 1024 or unidade == "GB":
            return f"{br(n)} {unidade}"
        n /= 1024


def main(saida: str) -> None:
    alvos = ListaEncadeada()
    for item in ALVOS.split(","):
        nome, _, url = item.partition("=")
        alvos.inserir_fim((nome.strip(), url.strip()))

    md = ListaEncadeada()
    md.inserir_fim("# Benchmark de rede do Origem")
    md.inserir_fim("")
    md.inserir_fim(f"Gerado por `monitor/benchmark_rede.py` em {time.strftime('%d/%m/%Y %H:%M')}, a partir de "
                   f"`{platform.node()}`, Python {platform.python_version()}. Timeout de {br(TIMEOUT_S, 0)} s por requisição.")
    md.inserir_fim("")
    md.inserir_fim(f"## Latência, jitter e perda ({AMOSTRAS} requisições por serviço, uma a cada {br(PAUSA_MS, 0)} ms)")
    md.inserir_fim("")
    md.inserir_fim("| serviço | mínimo | mediana | p95 | p99 | máximo | jitter | perda |")
    md.inserir_fim("|---|---:|---:|---:|---:|---:|---:|---:|")
    for nome, url in alvos:
        r = latencia_por_servico(nome, url)
        print(f"{nome:10} mediana {r.get('mediana', 0):7.2f} ms  p95 {r.get('p95', 0):7.2f} ms  "
              f"jitter {r.get('jitter', 0):6.2f} ms  perda {r['perda_pct']:5.1f}%", flush=True)
        if "mediana" in r:
            md.inserir_fim(f"| {nome} | {br(r['minimo'], 2)} ms | {br(r['mediana'], 2)} ms | {br(r['p95'], 2)} ms | "
                           f"{br(r['p99'], 2)} ms | {br(r['maximo'], 2)} ms | {br(r['jitter'], 2)} ms | {br(r['perda_pct'])}% |")
        else:
            md.inserir_fim(f"| {nome} | — | — | — | — | — | — | {br(r['perda_pct'])}% |")

    md.inserir_fim("")
    md.inserir_fim(f"## Vazão no catálogo (`{CATALOGO}`, {br(SEGUNDOS, 0)} s por cenário)")
    md.inserir_fim("")
    md.inserir_fim("| cenário | clientes | requisições/s | vazão | mediana | p95 | jitter | perda |")
    md.inserir_fim("|---|---:|---:|---:|---:|---:|---:|---:|")
    for cenario, clientes in CENARIOS:
        r = vazao(CATALOGO, clientes)
        print(f"{cenario:9} {clientes:3} clientes  {r['req_s']:8.1f} req/s  {r['bytes_s'] / 2**20:6.2f} MB/s  "
              f"p95 {r.get('p95', 0):7.1f} ms  perda {r['perda_pct']:5.1f}%", flush=True)
        if "mediana" in r:
            md.inserir_fim(f"| {cenario} | {clientes} | {br(r['req_s'])} | {tamanho(r['bytes_s'])}/s | {br(r['mediana'])} ms | "
                           f"{br(r['p95'])} ms | {br(r['jitter'])} ms | {br(r['perda_pct'])}% |")
        else:
            md.inserir_fim(f"| {cenario} | {clientes} | 0 | — | — | — | — | {br(r['perda_pct'])}% |")

    with open(saida, "w", encoding="utf-8") as arquivo:
        for linha in md:
            arquivo.write(linha + "\n")
    print(f"\nResultado em {saida}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "benchmark-rede.md")
