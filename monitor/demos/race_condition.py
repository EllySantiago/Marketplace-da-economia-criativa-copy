"""Race condition no estoque do Origem: o erro e a correção (PI 3 · Infra de Software).

O cenário é o do checkout do FCCPD: 50 compradores tentam comprar ao mesmo tempo
uma peça com 10 unidades. Cada compra faz "ler o estoque, conferir, gravar o
estoque menos 1". Sem trava, duas threads leem o mesmo valor antes de qualquer
uma gravar, e a loja vende mais do que tem.

A GIL do Python troca de thread poucas vezes, o que esconde a corrida num
``estoque -= 1``. Para a demonstração ser reproduzível, ``time.sleep(0)`` entre
a leitura e a gravação cede a vez de propósito, alargando a janela em que outra
thread lê o valor velho. A correção é a mesma da API: fazer ler, conferir e
gravar como um passo só. Aqui isso é um ``threading.Lock``; no banco, é o UPDATE
condicional do ADR-001.

    uv run python demos/race_condition.py [compradores] [estoque] [rodadas]
"""

import sys
import threading
import time


class Estoque:
    def __init__(self, unidades: int):
        self.unidades = unidades
        self.vendidas = 0
        self._trava = threading.Lock()

    def comprar_sem_trava(self) -> bool:
        atual = self.unidades           # 1. lê
        time.sleep(0)                   #    (cede a vez: outra thread lê o mesmo valor)
        if atual <= 0:                  # 2. confere
            return False
        self.unidades = atual - 1       # 3. grava, possivelmente por cima de outra compra
        self.vendidas += 1
        return True

    def comprar_com_trava(self) -> bool:
        with self._trava:               # ler, conferir e gravar viram um passo só
            atual = self.unidades
            time.sleep(0)
            if atual <= 0:
                return False
            self.unidades = atual - 1
            self.vendidas += 1
            return True


def rodada(compradores: int, unidades: int, com_trava: bool) -> Estoque:
    estoque = Estoque(unidades)
    largada = threading.Barrier(compradores)  # todas começam juntas
    comprar = estoque.comprar_com_trava if com_trava else estoque.comprar_sem_trava

    def comprador():
        largada.wait()
        comprar()

    threads = [threading.Thread(target=comprador) for _ in range(compradores)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return estoque


def main(compradores: int = 50, unidades: int = 10, rodadas: int = 5) -> bool:
    print(f"{compradores} compradores, {unidades} unidades em estoque, {rodadas} rodadas de cada.\n")
    erradas = 0
    for nome, com_trava in (("SEM trava", False), ("COM trava", True)):
        print(nome)
        for i in range(1, rodadas + 1):
            e = rodada(compradores, unidades, com_trava)
            certo = e.vendidas == unidades and e.unidades == 0
            if not com_trava and not certo:
                erradas += 1
            print(f"  rodada {i}: vendidas {e.vendidas:3}, estoque final {e.unidades:3}  {'ok' if certo else 'ERRADO: vendeu além do estoque'}")
        print()
    print(f"Sem trava, {erradas} de {rodadas} rodadas venderam além do estoque. Com trava, todas venderam exatamente {unidades}.")
    return erradas > 0


if __name__ == "__main__":
    argumentos = [int(a) for a in sys.argv[1:4]]
    main(*argumentos)
