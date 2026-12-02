"""P6: ordenação dos containers (merge sort) e dos eventos (quick sort) no painel."""

import unittest

from fastapi.testclient import TestClient

from estruturas import ListaEncadeada, TabelaHash
from monitor import api_coletor
from monitor.ordenar import containers_ordenados, eventos_por_gravidade


def tabela(**campos):
    t = TabelaHash()
    for k, v in campos.items():
        t.colocar(k, v)
    return t


def containers():
    lista = ListaEncadeada()
    for nome, mem, cpu in (("api", 40.0, 3.0), ("front", 75.0, 1.0), ("ia", 40.0, 9.5), ("postgres", 12.0, 0.5)):
        lista.inserir_fim(tabela(nome=nome, memoria_percentual=mem, memoria_uso=int(mem * 10), cpu=cpu, reinicios=0))
    return lista


class TestOrdenarContainers(unittest.TestCase):
    def test_memoria_do_maior_para_o_menor_e_empate_mantem_a_ordem_alfabetica(self):
        nomes = [c["nome"] for c in containers_ordenados(containers(), "memoria_percentual")]
        self.assertEqual(nomes, ["front", "api", "ia", "postgres"])  # api e ia empatam em 40%

    def test_cpu_e_nome(self):
        self.assertEqual([c["nome"] for c in containers_ordenados(containers(), "cpu")], ["ia", "api", "front", "postgres"])
        self.assertEqual([c["nome"] for c in containers_ordenados(containers(), "nome")], ["api", "front", "ia", "postgres"])

    def test_criterio_invalido_e_lista_vazia(self):
        with self.assertRaises(ValueError):
            containers_ordenados(containers(), "senha")
        self.assertEqual(len(containers_ordenados(ListaEncadeada(), "cpu")), 0)


class TestOrdenarEventos(unittest.TestCase):
    def test_mais_grave_primeiro_e_mais_novo_dentro_da_mesma_gravidade(self):
        eventos = ListaEncadeada()
        for instante, severidade in ((1, "info"), (2, "critico"), (3, "atencao"), (4, "critico"), (5, "info")):
            eventos.inserir_fim(tabela(instante=instante, severidade=severidade))
        ordem = [e["instante"] for e in eventos_por_gravidade(eventos)]
        self.assertEqual(ordem, [4, 2, 3, 5, 1])


class TestRotas(unittest.TestCase):
    """As rotas reordenam o que o Estado já tem, sem subir as threads do coletor."""

    def setUp(self):
        self.cliente = TestClient(api_coletor.app)  # sem "with": o ciclo de vida (threads) não roda
        self.original = api_coletor.coletor.estado.ultimo
        api_coletor.coletor.estado.ultimo = lambda nivel: containers() if nivel == "containers" else None

    def tearDown(self):
        api_coletor.coletor.estado.ultimo = self.original

    def test_containers_por_memoria(self):
        r = self.cliente.get("/nivel/containers", params={"por": "memoria_percentual"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual([c["nome"] for c in r.json()["ultimo"]], ["front", "api", "ia", "postgres"])

    def test_parametros_invalidos_dao_400(self):
        self.assertEqual(self.cliente.get("/nivel/containers", params={"por": "senha"}).status_code, 400)
        self.assertEqual(self.cliente.get("/eventos", params={"ordem": "aleatoria"}).status_code, 400)


if __name__ == "__main__":
    unittest.main()
