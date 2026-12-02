"""Produtor e consumidor com a FilaCircular própria (PI 3 · Infra de Software).

Produtores geram pedidos do Origem e os colocam num buffer de tamanho fixo;
consumidores retiram e "processam". É o mesmo desenho do coletor do monitor e
da fila do worker da API:

- buffer cheio: ``colocar`` bloqueia o produtor até abrir espaço (Condition);
- buffer vazio: ``retirar`` bloqueia o consumidor até chegar item;
- fim: cada produtor manda uma sentinela por consumidor, e todos param.

No final o programa confere que nenhum pedido se perdeu nem foi processado duas
vezes, somando os códigos produzidos e os consumidos.

    uv run python demos/produtor_consumidor.py [produtores] [consumidores] [pedidos_por_produtor] [capacidade]
"""

import sys
import threading
import time

from estruturas import FilaCircular, TabelaHash

FIM = object()  # sentinela: "não vem mais nada"


def main(produtores: int = 3, consumidores: int = 2, pedidos: int = 200, capacidade: int = 8) -> bool:
    buffer = FilaCircular(capacidade)
    processados = TabelaHash()  # código do pedido → quantas vezes foi processado
    trava = threading.Lock()
    contagem = TabelaHash()     # nome da thread → pedidos processados
    bloqueios = [0]             # vezes em que um produtor encontrou o buffer cheio

    def produtor(numero: int):
        for i in range(pedidos):
            codigo = numero * 1_000_000 + i
            if buffer.cheia():
                with trava:
                    bloqueios[0] += 1
            buffer.colocar(codigo)  # bloqueia enquanto estiver cheio
        for _ in range(consumidores):
            buffer.colocar(FIM)

    def consumidor(nome: str):
        fins = 0
        while fins < produtores:  # para depois de receber a sentinela de cada produtor
            item = buffer.retirar()  # bloqueia enquanto estiver vazio
            if item is FIM:
                fins += 1
                continue
            time.sleep(0.0005)  # "processar" o pedido
            with trava:
                processados.colocar(item, processados.obter(item, 0) + 1)
                contagem.colocar(nome, contagem.obter(nome, 0) + 1)

    inicio = time.perf_counter()
    threads = [threading.Thread(target=produtor, args=(n,)) for n in range(produtores)]
    threads += [threading.Thread(target=consumidor, args=(f"consumidor-{n}",)) for n in range(consumidores)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    duracao = time.perf_counter() - inicio

    esperado = produtores * pedidos
    duplicados = sum(1 for _, vezes in processados.itens() if vezes > 1)
    print(f"{produtores} produtores × {pedidos} pedidos, {consumidores} consumidores, buffer de {capacidade} posições.")
    for nome, n in contagem.itens():
        print(f"  {nome}: {n} pedidos")
    print(f"Produtores encontraram o buffer cheio {bloqueios[0]} vezes e esperaram.")
    print(f"Processados {len(processados)} de {esperado} pedidos, {duplicados} duplicados, em {duracao:.2f} s "
          f"({esperado / duracao:.0f} pedidos/s).")
    certo = len(processados) == esperado and duplicados == 0 and buffer.vazia()
    print("OK: nenhum pedido perdido nem duplicado." if certo else "ERRO: pedidos perdidos ou duplicados.")
    return certo


if __name__ == "__main__":
    argumentos = [int(a) for a in sys.argv[1:5]]
    sys.exit(0 if main(*argumentos) else 1)
