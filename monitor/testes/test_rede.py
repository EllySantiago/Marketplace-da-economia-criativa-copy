"""Tela 4 (rede): /proc/net/dev, vazão, perda por interface, jitter e perda por serviço."""

import pathlib
import tempfile
import unittest

from estruturas import TabelaHash
from monitor import rede
from monitor.eventos import AnalisadorDeAlertas, RegistroDeEventos

CABECALHO = (
    "Inter-|   Receive                                                |  Transmit\n"
    " face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed\n"
)


def linha(nome, rx_bytes, rx_pac, rx_err, rx_drop, tx_bytes, tx_pac, tx_err=0, tx_drop=0):
    return f"{nome:>6}: {rx_bytes} {rx_pac} {rx_err} {rx_drop} 0 0 0 0 {tx_bytes} {tx_pac} {tx_err} {tx_drop} 0 0 0 0\n"


class ProcFalso:
    def __init__(self):
        self.pasta = tempfile.TemporaryDirectory()
        (pathlib.Path(self.pasta.name) / "1" / "net").mkdir(parents=True)

    def escrever(self, *linhas):
        (pathlib.Path(self.pasta.name) / "1" / "net" / "dev").write_text(CABECALHO + "".join(linhas), encoding="utf-8")
        return self.pasta.name


def servico(nome, ok, latencia):
    s = TabelaHash()
    s.colocar("nome", nome)
    s.colocar("ok", ok)
    s.colocar("latencia_ms", latencia)
    return s


class TestInterfaces(unittest.TestCase):
    def test_le_os_contadores_e_classifica_as_interfaces(self):
        falso = ProcFalso()  # a pasta temporária vive enquanto o objeto existir
        proc = falso.escrever(linha("lo", 100, 1, 0, 0, 100, 1), linha("eth0", 5000, 50, 0, 0, 2000, 20),
                                    linha("docker0", 10, 1, 0, 0, 10, 1), linha("veth1a2b", 7, 1, 0, 0, 7, 1))
        i = rede.ler_interfaces(proc)
        self.assertEqual(i["eth0"]["rx_bytes"], 5000)
        self.assertEqual(i["eth0"]["tx_pacotes"], 20)
        self.assertEqual([rede._tipo(n) for n in ("lo", "eth0", "docker0", "veth1a2b", "br-12ab")],
                         ["loopback", "física", "ponte", "container", "ponte"])

    def test_taxas_por_segundo_perda_e_ordem_por_trafego(self):
        falso = ProcFalso()
        antes = rede.ler_interfaces(falso.escrever(linha("eth0", 0, 0, 0, 0, 0, 0), linha("docker0", 0, 0, 0, 0, 0, 0)))
        depois = rede.ler_interfaces(falso.escrever(linha("eth0", 4000, 98, 1, 1, 2000, 0),
                                                    linha("docker0", 100000, 10, 0, 0, 0, 0), linha("veth9", 5, 1, 0, 0, 5, 1)))
        lista = list(rede.taxas(antes, depois, 2.0))
        self.assertEqual([i["interface"] for i in lista], ["docker0", "eth0"])  # veth9 só aparece na próxima volta
        eth0 = lista[1]
        self.assertEqual((eth0["rx_bytes_s"], eth0["tx_bytes_s"], eth0["rx_pacotes_s"]), (2000.0, 1000.0, 49.0))
        self.assertEqual(eth0["erros_e_descartes"], 2)
        self.assertEqual(eth0["perda_pct"], 2.0)  # 2 problemas em 98 + 2

    def test_contador_que_voltou_a_zero_nao_da_taxa_negativa(self):
        falso = ProcFalso()
        antes = rede.ler_interfaces(falso.escrever(linha("eth0", 9000, 90, 0, 0, 9000, 90)))
        depois = rede.ler_interfaces(falso.escrever(linha("eth0", 100, 1, 0, 0, 100, 1)))
        eth0 = list(rede.taxas(antes, depois, 1.0))[0]
        self.assertEqual((eth0["rx_bytes_s"], eth0["perda_pct"]), (0.0, 0.0))

    def test_medidor_soma_so_as_interfaces_fisicas(self):
        falso = ProcFalso()
        proc = falso.escrever(linha("eth0", 0, 0, 0, 0, 0, 0), linha("docker0", 0, 0, 0, 0, 0, 0))
        medidor = rede.MedidorDeRede(proc)
        falso.escrever(linha("eth0", 1000, 10, 0, 0, 500, 5), linha("docker0", 99999, 9, 0, 0, 99999, 9))
        r = medidor.medir()
        por_nome = {i["interface"]: i for i in r["interfaces"]}
        self.assertEqual(len(por_nome), 2)
        # O total da máquina é só o da interface física: a ponte não entra.
        self.assertEqual(r["rx_bytes_s"], por_nome["eth0"]["rx_bytes_s"])
        self.assertEqual(r["tx_bytes_s"], por_nome["eth0"]["tx_bytes_s"])


class TestQualidadePorServico(unittest.TestCase):
    def test_jitter_e_media_das_diferencas_e_perda_conta_as_falhas(self):
        q = rede.QualidadePorServico(janela=5)
        for ok, lat in ((True, 10), (True, 14), (True, 12), (False, 3000), (True, 20)):
            s = servico("api", ok, lat)
            q.registrar(s)
        self.assertEqual(s["janela"], 5)
        self.assertEqual(s["perda_pct"], 20.0)
        self.assertEqual(s["latencia_media_ms"], 14.0)  # (10 + 14 + 12 + 20) / 4
        self.assertEqual(s["jitter_ms"], 3.0)  # |14-10| e |12-14|; a falha corta a sequência

    def test_janela_descarta_as_checagens_antigas(self):
        q = rede.QualidadePorServico(janela=3)
        for _ in range(3):
            q.registrar(servico("ia", False, 3000))
        for lat in (5, 5, 5):
            s = servico("ia", True, lat)
            q.registrar(s)
        self.assertEqual((s["perda_pct"], s["jitter_ms"]), (0.0, 0.0))

    def test_uma_checagem_so_ainda_nao_tem_jitter(self):
        s = servico("site", True, 8)
        rede.QualidadePorServico().registrar(s)
        self.assertIsNone(s["jitter_ms"])
        self.assertEqual(s["latencia_media_ms"], 8.0)


class TestAlertaDePerda(unittest.TestCase):
    def test_alerta_ao_passar_de_1_por_cento_e_avisa_quando_normaliza(self):
        registro = RegistroDeEventos(arquivo="")
        analisador = AnalisadorDeAlertas(registro)

        def amostra(perda, tipo="física"):
            i = TabelaHash()
            for k, v in (("interface", "eth0"), ("tipo", tipo), ("perda_pct", perda), ("erros_e_descartes", 3)):
                i.colocar(k, v)
            r = TabelaHash()
            r.colocar("interfaces", [i])
            return r

        analisador.rede(amostra(0.0))
        analisador.rede(amostra(2.5))
        analisador.rede(amostra(2.5))
        analisador.rede(amostra(0.0))
        mensagens = [e["mensagem"] for e in registro.recentes(10).reverso()]
        self.assertEqual(len(mensagens), 2)
        self.assertIn("perda de pacotes: 2.5%", mensagens[0])
        self.assertEqual(mensagens[1], "perda de pacotes normalizou")
        analisador.rede(amostra(50.0, tipo="container"))  # veth de container não alerta
        self.assertEqual(len(registro.recentes(10)), 2)


if __name__ == "__main__":
    unittest.main()
