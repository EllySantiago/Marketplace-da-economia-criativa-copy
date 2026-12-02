# Benchmark de ordenação e busca

Gerado por `benchmark.py` em 01/12/2026 23:32. Python 3.13.16, x86_64, Linux. Mediana de 3 execuções; semente 2026.

## Ordenação

| algoritmo | entrada | n | tempo (s) | comparações | comparações ÷ n log₂ n | comparações ÷ n² |
|---|---|---:|---:|---:|---:|---:|
| insertion | aleatória | 1.000 | 0,1131 | 255.420 | 25,63 | 0,2554 |
| selection | aleatória | 1.000 | 0,0812 | 499.500 | 50,12 | 0,4995 |
| merge | aleatória | 1.000 | 0,0056 | 8.706 | 0,87 | 0,0087 |
| quick | aleatória | 1.000 | 0,0038 | 11.282 | 1,13 | 0,0113 |
| insertion | ordenada | 1.000 | 0,0005 | 999 | 0,10 | 0,0010 |
| selection | ordenada | 1.000 | 0,0787 | 499.500 | 50,12 | 0,4995 |
| merge | ordenada | 1.000 | 0,0044 | 5.052 | 0,51 | 0,0051 |
| quick | ordenada | 1.000 | 0,0014 | 7.188 | 0,72 | 0,0072 |
| insertion | invertida | 1.000 | 0,2100 | 499.500 | 50,12 | 0,4995 |
| selection | invertida | 1.000 | 0,0799 | 499.500 | 50,12 | 0,4995 |
| merge | invertida | 1.000 | 0,0044 | 4.932 | 0,49 | 0,0049 |
| quick | invertida | 1.000 | 0,0018 | 7.189 | 0,72 | 0,0072 |
| insertion | aleatória | 10.000 | 11,6890 | 25.055.504 | 188,56 | 0,2506 |
| selection | aleatória | 10.000 | 8,3835 | 49.995.000 | 376,25 | 0,5000 |
| merge | aleatória | 10.000 | 0,0815 | 123.746 | 0,93 | 0,0012 |
| quick | aleatória | 10.000 | 0,0524 | 156.666 | 1,18 | 0,0016 |
| insertion | ordenada | 10.000 | 0,0053 | 9.999 | 0,08 | 0,0001 |
| selection | ordenada | 10.000 | 8,0212 | 49.995.000 | 376,25 | 0,5000 |
| merge | ordenada | 10.000 | 0,0667 | 71.712 | 0,54 | 0,0007 |
| quick | ordenada | 10.000 | 0,0221 | 113.068 | 0,85 | 0,0011 |
| insertion | invertida | 10.000 | 22,2489 | 49.995.000 | 376,25 | 0,5000 |
| selection | invertida | 10.000 | 8,1491 | 49.995.000 | 376,25 | 0,5000 |
| merge | invertida | 10.000 | 0,0630 | 64.608 | 0,49 | 0,0006 |
| quick | invertida | 10.000 | 0,0243 | 113.069 | 0,85 | 0,0011 |
| insertion | aleatória | 100.000 | não medido | — | — | — |
| selection | aleatória | 100.000 | não medido | — | — | — |
| merge | aleatória | 100.000 | 1,1297 | 1.566.741 | 0,94 | 0,0002 |
| quick | aleatória | 100.000 | 0,6730 | 1.944.157 | 1,17 | 0,0002 |
| insertion | ordenada | 100.000 | não medido | — | — | — |
| selection | ordenada | 100.000 | não medido | — | — | — |
| merge | ordenada | 100.000 | 0,9244 | 877.968 | 0,53 | 0,0001 |
| quick | ordenada | 100.000 | 0,2806 | 1.424.572 | 0,86 | 0,0001 |
| insertion | invertida | 100.000 | não medido | — | — | — |
| selection | invertida | 100.000 | não medido | — | — | — |
| merge | invertida | 100.000 | 0,9122 | 815.024 | 0,49 | 0,0001 |
| quick | invertida | 100.000 | 0,3128 | 1.424.573 | 0,86 | 0,0001 |

## Busca (200 alvos sorteados num vetor ordenado de 0 a n-1)

| busca | n | comparações por busca | tempo por busca (ms) | log₂ n |
|---|---:|---:|---:|---:|
| sequencial | 1.000 | 555,8 | 0,0961 | 10,0 |
| binária | 1.000 | 10,0 | 0,0022 | 10,0 |
| sequencial | 10.000 | 5.588,7 | 0,9948 | 13,3 |
| binária | 10.000 | 13,3 | 0,0026 | 13,3 |
| sequencial | 100.000 | 54.872,8 | 9,6876 | 16,6 |
| binária | 100.000 | 16,7 | 0,0033 | 16,6 |
