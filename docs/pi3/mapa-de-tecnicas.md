# Mapa de técnicas · PI 3 (AED)

Cada técnica, onde ela é usada no Origem ou no monitor, por que foi escolhida e quanto custa. Todas as estruturas e algoritmos estão em `estruturas/estruturas/`, sem as coleções prontas do Python: o teste `test_sem_colecoes_prontas.py` lê o código-fonte e falha se encontrar `list`, `dict`, `set`, `sorted`, `.sort()` ou imports de `collections`, `heapq`, `bisect`, `queue` e `array`.

## Estruturas

| Técnica | Onde aplica | Por quê | Complexidade |
|---|---|---|---|
| Vetor de tamanho fixo | `vetor.py`; base da fila circular, da tabela hash e dos algoritmos de ordenação | Acesso por índice sem usar a `list` do Python: um array C de referências criado com `ctypes` | O(1) para ler e gravar |
| Lista duplamente encadeada | Estoque do catálogo em `dominio.py` (`Estoque`); resultados das medições no monitor (`containers.py`, `eventos.py`) | Percorrer todos os produtos, inserir no fim e remover sem deslocar elementos | O(1) nas pontas; O(n) para buscar e remover pelo valor |
| Inserção ordenada | `SaidaPrioritaria` em `dominio.py`; lista de containers por nome em `containers.py` | A lista fica sempre em ordem e o mais prioritário sai primeiro, sem reordenar tudo | O(n) para entrar, O(1) para sair |
| Pilha | Histórico de operações do `Estoque`, com desfazer; percurso sem recursão da árvore | A última operação é a primeira a ser desfeita | O(1) |
| Fila | `FilaDePedidos` em `dominio.py`, que espelha a fila do worker da API | Pedidos atendidos na ordem de chegada | O(1) |
| Fila circular com trava | Buffer entre as threads produtoras e a consumidora do coletor (`coletor.py`); histórico de cada nível e últimos eventos (`eventos.py`) | Tamanho fixo e memória constante: quando enche, descarta a amostra mais antiga em vez de crescer. `Lock` e `Condition` sincronizam produtores e consumidor | O(1) para colocar e retirar |
| Tabela hash com encadeamento | Índice de produtos por id no `Estoque`; estado do coletor por nível e por container (`coletor.py`, `containers.py`) | Consulta pela chave em tempo constante | O(1) médio; O(n) no pior caso; redimensiona ao passar de 0,75 de carga |
| Árvore binária de busca | Produtos por preço no `Estoque` (`faixa_de_preco`) | Buscar uma faixa de preço sem varrer o catálogo | O(h + k), com h a altura e k os resultados; h ≈ log n em média, n no pior caso |

## Ordenação e busca

| Técnica | Onde aplica | Por quê | Complexidade |
|---|---|---|---|
| Merge sort | `Estoque.ordenados` em `dominio.py`; containers do painel por memória, CPU ou reinícios (`monitor/ordenar.py`) | Estável e sempre O(n log n). No painel, containers com o mesmo uso continuam em ordem alfabética | O(n log n) em todos os casos; O(n) de memória extra |
| Quick sort | Eventos do painel por gravidade (`monitor/ordenar.py`); nomes do catálogo antes da busca binária (`origem.py`) | O mais rápido na média e com pouca memória extra. A mediana de três evita o pior caso com entrada já ordenada | O(n log n) médio; O(n²) no pior caso; O(log n) de pilha |
| Insertion sort | Trechos com menos de 16 itens dentro do quick sort | Para n pequeno ou quase ordenado é o mais rápido, porque tem pouco custo fixo | O(n) no melhor caso; O(n²) no médio e no pior |
| Selection sort | Base de comparação no benchmark | Faz sempre n(n−1)/2 comparações, o que mostra bem o crescimento quadrático | O(n²) em todos os casos |
| Busca binária | `Estoque.buscar_por_id_binaria`; busca por nome no catálogo ordenado (`origem.py`) | Com o vetor ordenado, corta o intervalo pela metade a cada passo | O(log n) |
| Busca sequencial | Comparação com a binária no catálogo não ordenado (`origem.py`) e no benchmark | Não exige ordem | O(n) |

## Onde ver funcionando

- `uv run python -m estruturas.origem`, dentro de `estruturas/`: carrega o catálogo real do Origem, exportado em `ia-recomendacao/dados/catalogo.json` ou lido da API publicada, e usa cada estrutura nele.
- Painel do monitor, tela 2: o seletor "ordenar por" reordena os containers com merge sort. Tela 3: "mais graves" reordena os eventos com quick sort.
- Medições e análise: [`complexidade.md`](complexidade.md).

## O que ficou fora

O módulo de IA, `ia-recomendacao/`, continua com `dict` e `sorted`. Ele é publicado no Render a partir da própria pasta, e importar `estruturas/` exigiria mudar a forma de compilar o serviço na véspera da entrega de Web. O mesmo papel, ordenar produtos por pontuação e achar produto por id, é mostrado no `Estoque` com os dados reais do catálogo.
