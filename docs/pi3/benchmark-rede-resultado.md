# Benchmark de rede do Origem

Gerado por `monitor/benchmark_rede.py` em 02/12/2026 03:50, a partir de `2c7ac38a19e2`, Python 3.13.18. Timeout de 2 s por requisição.

## Latência, jitter e perda (200 requisições por serviço, uma a cada 20 ms)

| serviço | mínimo | mediana | p95 | p99 | máximo | jitter | perda |
|---|---:|---:|---:|---:|---:|---:|---:|
| api | 1,15 ms | 1,58 ms | 1,97 ms | 2,50 ms | 15,27 ms | 0,27 ms | 0,0% |
| ia | 1,14 ms | 1,56 ms | 1,90 ms | 2,34 ms | 4,51 ms | 0,18 ms | 0,0% |
| site | 1,64 ms | 2,34 ms | 2,98 ms | 5,11 ms | 5,37 ms | 0,39 ms | 0,0% |
| catalogo | 1,11 ms | 1,55 ms | 1,84 ms | 1,95 ms | 31,28 ms | 0,32 ms | 0,0% |

## Vazão no catálogo (`http://api:3333/produtos`, 15 s por cenário)

| cenário | clientes | requisições/s | vazão | mediana | p95 | jitter | perda |
|---|---:|---:|---:|---:|---:|---:|---:|
| baixo | 1 | 1.400,0 | 11,9 MB/s | 0,7 ms | 0,8 ms | 0,1 ms | 0,0% |
| moderado | 10 | 2.406,7 | 20,4 MB/s | 4,0 ms | 5,4 ms | 0,5 ms | 0,0% |
| alto | 50 | 2.547,1 | 21,6 MB/s | 19,0 ms | 24,3 ms | 1,6 ms | 0,0% |
