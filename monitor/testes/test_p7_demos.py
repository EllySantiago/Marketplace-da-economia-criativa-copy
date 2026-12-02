"""P7: a Prática 1 (monitor.sh) e as demonstrações de concorrência."""

import contextlib
import io
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "demos"))

import produtor_consumidor  # noqa: E402
import race_condition  # noqa: E402


class TestRaceCondition(unittest.TestCase):
    def test_com_trava_vende_exatamente_o_estoque_em_todas_as_rodadas(self):
        for _ in range(10):
            e = race_condition.rodada(50, 10, com_trava=True)
            self.assertEqual((e.vendidas, e.unidades), (10, 0))

    def test_sem_trava_vende_alem_do_estoque(self):
        # Não determinístico por natureza: basta errar em uma de 10 rodadas.
        erradas = sum(1 for _ in range(10) if race_condition.rodada(50, 10, com_trava=False).vendidas != 10)
        self.assertGreater(erradas, 0, "a corrida não apareceu em 10 rodadas")


class TestProdutorConsumidor(unittest.TestCase):
    def test_nenhum_pedido_perdido_nem_duplicado_com_buffer_pequeno(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(produtor_consumidor.main(produtores=4, consumidores=3, pedidos=150, capacidade=2))


def _ambiente():
    # Outros testes do monitor apontam PROC para um /proc falso; o script deve ler o real.
    env = {k: v for k, v in os.environ.items() if k not in ("PROC", "DISCO")}
    env["DISCO"] = tempfile.gettempdir()
    return env


@unittest.skipUnless(shutil.which("bash") and pathlib.Path("/proc/stat").exists(), "precisa de bash e /proc")
class TestMonitorSh(unittest.TestCase):
    def test_uma_amostra_mostra_os_itens_e_grava_o_csv(self):
        with tempfile.TemporaryDirectory() as pasta:
            csv = pathlib.Path(pasta) / "m.csv"
            r = subprocess.run(["bash", str(RAIZ / "pratica1" / "monitor.sh"), "0.2", "1", str(csv)],
                               capture_output=True, text=True, timeout=60, env=_ambiente())
            self.assertEqual(r.returncode, 0, r.stderr)
            for trecho in ("CPU por núcleo", "cpu0", "Memória:", "Disco", "Processos:", "threads:"):
                self.assertIn(trecho, r.stdout)
            linhas = csv.read_text(encoding="utf-8").splitlines()
            self.assertEqual(len(linhas), 2)
            self.assertEqual(len(linhas[1].split(",")), 8)

    def test_argumento_invalido_sai_com_codigo_2(self):
        r = subprocess.run(["bash", str(RAIZ / "pratica1" / "monitor.sh"), "abc"], capture_output=True, text=True, timeout=10, env=_ambiente())
        self.assertEqual(r.returncode, 2)


if __name__ == "__main__":
    unittest.main()
