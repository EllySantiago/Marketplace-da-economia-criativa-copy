// Tira um print de cada tela do painel do monitor (PI 3), para guardar como
// evidência da demonstração.
//
// Uso: PLAYWRIGHT=/caminho/playwright/index.mjs node prints-painel.mjs [url] [pasta]
//      padrão: http://localhost:8080 e ./prints-painel
import { mkdirSync } from "node:fs";

const pw = await import(process.env.PLAYWRIGHT ?? "playwright");
const chromium = pw.chromium ?? pw.default.chromium;
const URL_PAINEL = process.argv[2] ?? "http://localhost:8080";
const PASTA = process.argv[3] ?? "prints-painel";
mkdirSync(PASTA, { recursive: true });

const navegador = await chromium.launch();
const pagina = await navegador.newPage({ viewport: { width: 1366, height: 900 } });
await pagina.goto(URL_PAINEL);
await pagina.waitForTimeout(4000); // o painel atualiza sozinho; espera a primeira leitura das três telas

const telas = [
  ["hardware", "1-hardware-e-so.png"],
  ["containers", "2-containers.png"],
  ["servicos", "3-servicos-e-eventos.png"],
  ["rede", "4-rede.png"],
];
for (const [aba, arquivo] of telas) {
  await pagina.click(`button[data-aba="${aba}"]`);
  await pagina.waitForTimeout(800);
  await pagina.screenshot({ path: `${PASTA}/${arquivo}`, fullPage: true });
  console.log(`print: ${PASTA}/${arquivo}`);
}
await navegador.close();
