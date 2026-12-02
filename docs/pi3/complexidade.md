# Análise de complexidade · PI 3 (AED)

Os números vêm de `estruturas/benchmark.py`, executado em 01/12/2026 num Intel Core i5-13450HX com Python 3.13, Linux. A tabela completa está em [`estruturas/resultados/benchmark.md`](../../estruturas/resultados/benchmark.md). Cada tempo é a mediana de 3 execuções. A máquina estava com outros programas abertos, então os tempos têm algum ruído; o número de comparações é exato e não depende da máquina.

Para reproduzir: `cd estruturas && uv run python benchmark.py`, que leva cerca de 3 minutos.

## Ordenação

Comparações em entrada aleatória:

| algoritmo | n = 1.000 | n = 10.000 | crescimento | n = 100.000 | comparações ÷ n log₂ n |
|---|---:|---:|---:|---:|---:|
| insertion | 255.420 | 25.055.504 | × 98 | não medido | — |
| selection | 499.500 | 49.995.000 | × 100 | não medido | — |
| merge | 8.706 | 123.746 | × 14,2 | 1.566.741 | 0,87 · 0,93 · 0,94 |
| quick | 11.282 | 156.666 | × 13,9 | 1.944.157 | 1,13 · 1,18 · 1,17 |

Tempo em entrada aleatória:

| algoritmo | n = 1.000 | n = 10.000 | n = 100.000 |
|---|---:|---:|---:|
| insertion | 0,113 s | 11,7 s | não medido |
| selection | 0,081 s | 8,4 s | não medido |
| merge | 0,006 s | 0,082 s | 1,13 s |
| quick | 0,004 s | 0,052 s | 0,67 s |

**O que os números mostram:**

- **Os quadráticos multiplicam por 100 quando n multiplica por 10.** Insertion e selection passaram de cerca de 250 mil e 500 mil comparações para 25 milhões e 50 milhões, e o tempo foi de 0,1 s para 8 a 12 s. É o comportamento de O(n²). Por isso não foram medidos com 100 mil: seguindo a mesma proporção, cada execução levaria na casa de 15 a 20 minutos. Essa é uma extrapolação, não uma medição.
- **Os O(n log n) multiplicam por cerca de 14.** Para n de 1 mil para 10 mil, n log₂ n cresce 13,3 vezes, e as comparações do merge e do quick cresceram 14,2 e 13,9. A razão comparações ÷ n log₂ n fica estável nos três tamanhos: perto de 0,9 no merge e de 1,2 no quick. Uma razão constante é a assinatura de O(n log n).
- **Quick sort é o mais rápido na prática, mesmo fazendo mais comparações.** Com 100 mil itens ele levou 0,67 s contra 1,13 s do merge, apesar de comparar cerca de 25% mais. O merge copia tudo para o vetor auxiliar a cada passada, e o quick troca elementos no próprio vetor.
- **Selection sort não se adapta à entrada.** Faz sempre n(n−1)/2 comparações, que é 499.500 com 1 mil e 49.995.000 com 10 mil, em entrada aleatória, ordenada ou invertida, e o tempo fica em cerca de 8 s com 10 mil nos três casos.

## Melhor e pior caso

Com 10 mil itens:

| algoritmo | ordenada | aleatória | invertida | o que isso confirma |
|---|---:|---:|---:|---|
| insertion | 9.999 comparações · 0,005 s | 25,1 milhões · 11,7 s | 50,0 milhões · 22,2 s | melhor caso O(n) com a entrada ordenada; o pior caso, invertida, faz o dobro do caso médio |
| selection | 50,0 milhões · 8,0 s | 50,0 milhões · 8,4 s | 50,0 milhões · 8,1 s | O(n²) sempre |
| merge | 71.712 · 0,067 s | 123.746 · 0,082 s | 64.608 · 0,063 s | O(n log n) sempre; com entrada já ordenada cada junção termina cedo |
| quick | 113.068 · 0,022 s | 156.666 · 0,052 s | 113.069 · 0,024 s | a mediana de três evita o pior caso O(n²) com entrada ordenada ou invertida |

O insertion sort com a entrada ordenada é o mais rápido de todos, com 0,005 s para 10 mil itens. Por isso o quick sort usa insertion nos trechos com menos de 16 itens.

O quick sort sem a mediana de três, escolhendo sempre o primeiro elemento como pivô, faria cerca de n²/2 comparações numa entrada já ordenada. O teste `test_quick_sort_com_100_mil_ordenados_nao_estoura_a_recursao` ordena 100 mil itens já em ordem para garantir que isso não acontece.

## Busca

Média de 200 buscas por alvos sorteados, num vetor ordenado:

| n | sequencial: comparações | binária: comparações | log₂ n | sequencial: tempo | binária: tempo |
|---:|---:|---:|---:|---:|---:|
| 1.000 | 555,8 | 10,0 | 10,0 | 0,096 ms | 0,0022 ms |
| 10.000 | 5.588,7 | 13,3 | 13,3 | 0,995 ms | 0,0026 ms |
| 100.000 | 54.872,8 | 16,7 | 16,6 | 9,688 ms | 0,0033 ms |

- **A busca sequencial cresce junto com n.** Em média olha metade do vetor, cerca de 0,55 n nessa amostra de alvos, e o tempo multiplica por 10 a cada vez que n multiplica por 10.
- **A busca binária faz log₂ n comparações**, exatamente como a teoria prevê: 10, 13,3 e 16,7. Com 100 mil itens ela é cerca de 3 mil vezes mais rápida que a sequencial.
- **O custo da binária é ordenar antes.** Ordenar 100 mil itens com quick sort levou 0,67 s, o tempo de cerca de 70 buscas sequenciais. Se o catálogo for consultado muitas vezes, vale ordenar uma vez e usar a binária. Para uma consulta só, a sequencial ganha. A `TabelaHash` do `Estoque` resolve a busca por id em O(1) médio sem precisar ordenar nada.

## Estruturas

| estrutura | operação | custo | onde está garantido |
|---|---|---|---|
| FilaCircular | colocar e retirar | O(1) | índices de início e fim andam em módulo da capacidade; nunca desloca elementos |
| TabelaHash | colocar, obter e remover | O(1) médio | dobra o número de baldes quando a carga passa de 0,75 |
| ListaEncadeada | inserir e remover nas pontas | O(1) | ponteiros para o início e o fim |
| ListaEncadeada | inserção ordenada | O(n) | percorre até achar a posição |
| ArvoreBuscaBinaria | inserir e buscar | O(h) | h ≈ log n com chaves em ordem aleatória; h = n se as chaves chegarem em ordem, porque a árvore não se balanceia |
| ArvoreBuscaBinaria | faixa de preço | O(h + k) | só desce nos galhos que podem ter chaves na faixa |
| Pilha e Fila | empilhar, desempilhar, enfileirar e desenfileirar | O(1) | nós encadeados |

**Limitação conhecida:** a árvore binária de busca não é balanceada. Se os produtos fossem inseridos em ordem crescente de preço, ela viraria uma lista e as operações cairiam para O(n). No catálogo do Origem os produtos chegam por ordem de id, que não tem relação com o preço, então a altura fica perto de log n.
