// =============================================================================
// Casos de TELA do Plano de Testes v2.10 (a "Fase 2" da seção 8.4) + CT-33.
// Mesmo estilo do roteiro-navegador.mjs: Chromium headless, saída "OK/FALHA".
//
//   CT-02 checkout            CT-03 estoque insuficiente   CT-04 cadastro e login
//   CT-05 login recusado      CT-06 artesão pendente       CT-07 /admin bloqueado
//   CT-08 vitrine             CT-09 busca                  CT-10 produto esgotado
//   CT-11 carrinho            CT-12 limite de estoque      CT-13 frete (valores-limite)
//   CT-14 status do pedido    CT-15 painel -> vitrine      CT-16 formulário inválido
//   CT-17 filtros             CT-18 IA fora do ar          CT-19 transições de status
//   CT-20 /painel-artesao bloqueado                         CT-33 recomendação (IA real)
//
// Uso (site em http://localhost:3000, API, IA e banco no ar, banco com o seed):
//   PLAYWRIGHT=/caminho/playwright/index.mjs node evidencias-u2/casos-de-tela.mjs [pasta-dos-prints]
//
// Variáveis:
//   SITE_URL       padrão http://localhost:3000
//   PLAYWRIGHT     caminho alternativo do pacote playwright (igual ao roteiro-navegador.mjs)
//   ESCREVE_DADOS  "0" pula os casos que gravam no banco (compra, cadastro, produto).
//                  Os casos gravam: use só em banco de teste, nunca no publicado.
//   EXIGIR_IA      "1" faz o CT-33 exigir fonte "ia" (com a IA no ar). Padrão: aceita "popularidade".
//
// Termina com código 1 se alguma verificação falhar (o roteiro antigo não faz isso).
// Rode DEPOIS do casos.sh da IA: as compras daqui mudam a popularidade.
// =============================================================================
import { mkdirSync } from "node:fs";

const pw = await import(process.env.PLAYWRIGHT ?? "playwright");
const chromium = pw.chromium ?? pw.default.chromium;

const BASE = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const SAIDA = process.argv[2] ?? new URL("./prints-casos", import.meta.url).pathname;
const ESCREVE = process.env.ESCREVE_DADOS !== "0";
const EXIGIR_IA = process.env.EXIGIR_IA === "1";
const SENHA = "origem123";
const RODADA = Date.now();
mkdirSync(SAIDA, { recursive: true });

const api = (caminho) => `${BASE}/api${caminho}`;
const moeda = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\s/g, " ");
const norm = (s) => String(s).replace(/\s+/g, " ").trim();
const freteEsperado = (subtotal) => (subtotal === 0 || subtotal >= 400 ? 0 : 35.9);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
// O textarea fica dentro do <label>, e o React grava o texto digitado como conteúdo dele: depois do
// primeiro preenchimento o rótulo vira "Descrição<texto>" e getByLabel("Descrição", { exact: true })
// para de achar o campo. Por isso a descrição é localizada pelo começo do rótulo.
const campoDescricao = (page) => page.locator("label").filter({ hasText: /^\s*Descrição/ }).locator("textarea");

// ------------------------------------------------------------------ resultado
const linhas = [];
let falhas = 0;
function ok(caso, nome, cond, extra = "") {
  if (!cond) falhas++;
  linhas.push(`${cond ? "OK   " : "FALHA"} ${caso} · ${nome}${extra ? ` — ${extra}` : ""}`);
}

const browser = await chromium.launch();
const contextos = [];
async function novoContexto() {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "pt-BR" });
  contextos.push(ctx);
  return ctx;
}
async function abrir() {
  const ctx = await novoContexto();
  const page = await ctx.newPage();
  page.erros = [];
  page.on("pageerror", (e) => page.erros.push(e.message));
  return { ctx, page };
}

/** Roda um caso. Se ele estourar, vira FALHA com a mensagem (e o próximo caso segue). */
async function caso(id, titulo, fn, { escreve = false } = {}) {
  if (escreve && !ESCREVE) {
    linhas.push(`PULOU ${id} · ${titulo} (ESCREVE_DADOS=0)`);
    return;
  }
  let principal = null;
  try {
    await fn({ marcar: (page) => (principal = page), v: (nome, cond, extra) => ok(id, nome, cond, extra) });
  } catch (erro) {
    ok(id, `${titulo} (a execução parou)`, false, String(erro.message).split("\n").slice(0, 3).map((l) => l.trim()).filter(Boolean).join(" | "));
  } finally {
    if (principal) await principal.screenshot({ path: `${SAIDA}/${id}.png`, fullPage: true }).catch(() => {});
    while (contextos.length) await contextos.pop().close().catch(() => {});
  }
}

// -------------------------------------------------------------------- ajudas
async function json(resposta) {
  try {
    return await resposta.json();
  } catch {
    return null;
  }
}
async function entrarApi(ctx, email, senha = SENHA) {
  const r = await ctx.request.post(api("/auth/login"), { data: { email, senha } });
  if (!r.ok()) throw new Error(`login pela API de ${email}: HTTP ${r.status()}`);
  return json(r);
}
let sequencia = 0;
async function registrarApi(ctx, perfil, extra = {}) {
  const email = `e2e.${perfil}.${RODADA}.${sequencia++}@e2e.origem.invalid`;
  const r = await ctx.request.post(api("/auth/registrar"), { data: { nome: `E2E ${perfil}`, email, senha: "segredo1", perfil, ...extra } });
  if (r.status() !== 201) throw new Error(`registrar ${perfil}: HTTP ${r.status()}`);
  return { email, senha: "segredo1", corpo: await json(r) };
}
/** Entra pela tela de login. Devolve o status HTTP do POST /auth/login. */
async function entrarUi(page, email, senha = SENHA) {
  await page.goto(`${BASE}/login`);
  await page.fill("#login-email", email);
  await page.fill("#login-senha", senha);
  const resposta = page.waitForResponse((r) => r.url().includes("/api/auth/login"));
  await page.click("button[type=submit]");
  const status = (await resposta).status();
  if (status === 200) await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 10000 });
  return status;
}
const listarProdutos = async (ctx) => json(await ctx.request.get(api("/produtos")));
const limparCarrinhoServidor = (ctx) => ctx.request.delete(api("/carrinho"));

/** Abre o produto e põe no carrinho (vezesMais cliques no "+" antes). */
async function adicionarNoCarrinho(page, produto, vezesMais = 0) {
  await page.goto(`${BASE}/produtos/${produto.id}`);
  const botao = page.getByRole("button", { name: "Adicionar ao Carrinho" });
  await botao.waitFor({ timeout: 15000 });
  for (let i = 0; i < vezesMais; i++) await page.getByRole("button", { name: "Aumentar quantidade" }).click();
  await botao.click();
  await page.getByRole("button", { name: /Adicionado ao Carrinho/ }).waitFor({ timeout: 5000 });
}
/** Preenche um input numérico (inclusive com valor negativo) como o React enxerga: valor nativo + evento input. */
async function definirNumero(campo, valor) {
  await campo.evaluate((el, v) => {
    const definir = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    definir.call(el, String(v));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, valor);
}
/** Valor de uma linha do resumo (Subtotal, Frete, Total) em /carrinho ou /checkout. */
async function linhaResumo(page, rotulo) {
  const valor = page.locator("aside").getByText(rotulo, { exact: true }).locator("xpath=following-sibling::span[1]");
  await valor.waitFor({ timeout: 15000 });
  return norm(await valor.innerText());
}
/** Alertas da página, sem o anunciador de rota do Next (que também é role=alert e existe sempre). */
const alertas = (page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
const itemDoCarrinho = (page, nome) => page.locator("article").filter({ hasText: nome });
const nomesNaGrade = async (page) => (await page.locator("article a.font-display").allInnerTexts()).map(norm).sort();
async function esperarCatalogo(page) {
  await dormir(200);
  await page.waitForFunction(() => !document.body.innerText.includes("Buscando peças"), null, { timeout: 15000 });
  await dormir(200);
}
/** Espera a grade ficar igual ao esperado (a lista chega depois da resposta da API). */
async function grade(page, esperados, limite = 10000) {
  const alvo = JSON.stringify([...esperados].sort());
  const ate = Date.now() + limite;
  while (Date.now() < ate) {
    if (JSON.stringify(await nomesNaGrade(page)) === alvo) return true;
    await dormir(250);
  }
  return false;
}
const emOrdem = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

// Estado que um caso deixa para outro (CT-02 -> CT-14 -> CT-19).
const compartilhado = { pedido: null };

// ----------------------------------------------------------- dados do começo
const ctxDados = await browser.newContext({ locale: "pt-BR" }); // fora do registro: nenhum caso o fecha
const todos = await listarProdutos(ctxDados);
if (!Array.isArray(todos) || todos.length === 0) {
  console.log("FALHA preparação · GET /api/produtos não devolveu produtos: o site e a API estão no ar, com o seed?");
  await browser.close();
  process.exit(1);
}

// =============================================================================
await caso("CT-02", "checkout: pedido, estoque, carrinho vazio e pedido na lista", async ({ marcar, v }) => {
  const { ctx, page } = await abrir();
  marcar(page);
  // Produto da Maria (artesão 2) com mais estoque: o CT-14 e o CT-19 usam este pedido.
  const produto = [...todos].filter((p) => p.artesaoId === 2 && p.estoque > 0).sort((a, b) => b.estoque - a.estoque)[0];
  await entrarApi(ctx, "comprador@origem.com.br");
  await limparCarrinhoServidor(ctx);
  v("login do comprador", (await entrarUi(page, "comprador@origem.com.br")) === 200);

  await adicionarNoCarrinho(page, produto);
  await page.goto(`${BASE}/checkout`);
  await page.getByPlaceholder("Rua, número").fill("Rua do Teste, 10 — Recife/PE — 50000-000");
  const resposta = page.waitForResponse((r) => r.url().endsWith("/api/pedidos") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Confirmar pedido" }).click();
  const pedido = await json(await resposta);
  v("pedido criado com código PE-XXXX", /^PE-/.test(pedido?.codigo ?? ""), pedido?.codigo);
  v("pagamento simulado aprovado", pedido?.pagamento?.status === "aprovado");
  await page.waitForURL(/checkout\/sucesso/, { timeout: 10000 });
  v("redireciona para /checkout/sucesso", true);

  const depois = (await listarProdutos(ctxDados)).find((p) => p.id === produto.id);
  v("estoque baixou 1 unidade", depois.estoque === produto.estoque - 1, `${produto.estoque} -> ${depois.estoque}`);
  const guardado = await page.evaluate(() => localStorage.getItem("origem:carrinho"));
  v("carrinho esvaziado", !guardado || JSON.parse(guardado).state.itens.length === 0);

  await page.goto(`${BASE}/pedidos`);
  const cartao = page.locator("article").filter({ hasText: pedido.codigo });
  await cartao.waitFor({ timeout: 10000 });
  v("pedido aparece em /pedidos com status inicial correto", /confirmado/i.test(await cartao.locator("span.inline-block").first().textContent()));
  compartilhado.pedido = pedido.codigo;
}, { escreve: true });

await caso("CT-03", "checkout recusado quando o estoque acabou no meio-tempo", async ({ marcar, v }) => {
  const { ctx, page } = await abrir();
  marcar(page);
  const produto = todos.find((p) => p.estoque >= 2 && p.estoque <= 6 && p.artesaoId !== 2);
  if (!produto) throw new Error("não achei produto com estoque de 2 a 6 fora da Maria");
  await entrarApi(ctx, "comprador@origem.com.br");
  await limparCarrinhoServidor(ctx);
  await entrarUi(page, "comprador@origem.com.br");
  const pedidosAntes = (await json(await ctx.request.get(api("/pedidos")))).length;

  // O comprador põe TODO o estoque no carrinho...
  await adicionarNoCarrinho(page, produto, produto.estoque - 1);
  // ...e outro comprador leva 1 unidade antes dele.
  const { ctx: ctxOutro } = await abrir();
  const outro = await registrarApi(ctxOutro, "comprador");
  await entrarApi(ctxOutro, outro.email, outro.senha);
  const compra = await ctxOutro.request.post(api("/pedidos"), {
    data: { enderecoEntrega: "Rua Outra, 1", metodoPagamento: "pix", itens: [{ produtoId: produto.id, quantidade: 1 }] },
  });
  v("a outra compra foi aceita (pré-condição)", compra.status() === 201, `HTTP ${compra.status()}`);

  await page.goto(`${BASE}/checkout`);
  const aviso = page.getByRole("alert").filter({ hasText: "Estoque insuficiente" });
  await aviso.waitFor({ timeout: 15000 });
  v("tela informa o problema de estoque", true, norm(await aviso.innerText()).slice(0, 120));
  v("o aviso traz a quantidade disponível", (await aviso.innerText()).includes(`disponível: ${produto.estoque - 1}`));
  v("botão Confirmar pedido fica desabilitado", await page.getByRole("button", { name: "Confirmar pedido" }).isDisabled());

  const pedidosDepois = (await json(await ctx.request.get(api("/pedidos")))).length;
  v("nenhum pedido novo para o comprador", pedidosDepois === pedidosAntes);
  const depois = (await listarProdutos(ctxDados)).find((p) => p.id === produto.id);
  v("estoque só caiu pela outra compra", depois.estoque === produto.estoque - 1, `${produto.estoque} -> ${depois.estoque}`);
  await page.goto(`${BASE}/carrinho`);
  v("carrinho segue intacto, com a quantidade original", (await itemDoCarrinho(page, produto.nome).locator("span.text-center").innerText()).trim() === String(produto.estoque));
  await limparCarrinhoServidor(ctx);
}, { escreve: true });

await caso("CT-04", "cadastro de comprador e login com a conta nova", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  const email = `e2e.cadastro.${RODADA}@e2e.origem.invalid`;
  await page.goto(`${BASE}/cadastro`);
  await page.fill("#cadastro-nome", "Compradora Cadastro E2E");
  await page.fill("#cadastro-email", email);
  await page.fill("#cadastro-senha", "segredo1");
  await page.fill("#cadastro-confirmar", "segredo1");
  await page.check("input[type=checkbox]");
  const reg = page.waitForResponse((r) => r.url().includes("/api/auth/registrar"));
  await page.getByRole("button", { name: "Criar Minha Conta" }).click();
  v("conta criada (201)", (await reg).status() === 201);
  await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 });
  v("cadastro leva à vitrine, já com o nome no cabeçalho", await page.getByRole("link", { name: "Compradora" }).isVisible());

  await page.getByRole("button", { name: "Sair" }).first().click();
  await page.getByRole("link", { name: "Entrar" }).first().waitFor({ timeout: 10000 });
  v("sair mostra o botão Entrar de novo", true);

  v("login com o e-mail e a senha recém-criados", (await entrarUi(page, email, "segredo1")) === 200);
  v("login direciona à área do comprador (nome no cabeçalho)", await page.getByRole("link", { name: "Compradora" }).isVisible());
  await page.reload();
  // Depois do reload o cabeçalho só mostra o nome quando GET /auth/eu responde: espera em vez de conferir na hora.
  const sessao = await page.getByRole("link", { name: "Compradora" }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  v("a sessão permanece depois de recarregar", sessao);
}, { escreve: true });

await caso("CT-05", "login recusado com a mesma mensagem, exista ou não o e-mail", async ({ marcar, v }) => {
  const { ctx, page } = await abrir();
  marcar(page);
  const tentar = async (email, senha) => {
    const status = await entrarUi(page, email, senha);
    const alerta = alertas(page).first();
    await alerta.waitFor({ timeout: 10000 });
    return { status, texto: norm(await alerta.innerText()) };
  };
  const a = await tentar("comprador@origem.com.br", "senha-errada-123");
  const b = await tentar(`ninguem.${RODADA}@e2e.origem.invalid`, "qualquer-coisa");
  v("e-mail existente + senha errada: 401", a.status === 401, `HTTP ${a.status}`);
  v("e-mail inexistente: 401", b.status === 401, `HTTP ${b.status}`);
  v("a mensagem exibida é a mesma nos dois casos", a.texto === b.texto, a.texto.slice(0, 120));
  v("a mensagem não diz qual campo está errado", !/não (está )?cadastrad|não existe|e-mail (inválido|não)/i.test(a.texto + b.texto));
  const cookies = await ctx.cookies();
  v("nenhuma sessão criada", !cookies.some((c) => c.name === "origem_sessao" && c.value));
  v("continua na tela de login", new URL(page.url()).pathname === "/login");
});

await caso("CT-06", "artesão pendente e seus produtos não aparecem na vitrine pública", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  const nomeArtesao = `Artesã Pendente E2E ${RODADA}`;
  const nomeProduto = `Peça Pendente E2E ${RODADA}`;
  const email = `e2e.pendente.${RODADA}@e2e.origem.invalid`;

  await page.goto(`${BASE}/cadastro`);
  await page.getByRole("button", { name: /Artesão/ }).click();
  await page.fill("#cadastro-nome", nomeArtesao);
  await page.fill("#cadastro-email", email);
  await page.fill("#cadastro-senha", "segredo1");
  await page.fill("#cadastro-confirmar", "segredo1");
  await page.selectOption("#cadastro-regiao", "RMR");
  await page.check("input[type=checkbox]");
  const reg = page.waitForResponse((r) => r.url().includes("/api/auth/registrar"));
  await page.getByRole("button", { name: "Criar Minha Conta" }).click();
  v("cadastro de artesão aceito (201)", (await reg).status() === 201);
  await page.waitForURL(/painel-artesao/, { timeout: 10000 });
  await page.getByText("Cadastro em análise").waitFor({ timeout: 10000 });
  v("painel avisa que o cadastro está em análise", true);

  // O artesão pendente já pode montar o catálogo.
  await page.getByRole("button", { name: "Adicionar Produto" }).click();
  await page.getByLabel("Título", { exact: true }).fill(nomeProduto);
  await campoDescricao(page).fill("Produto de teste de um artesão ainda não aprovado.");
  await page.getByLabel("Preço (R$)").fill("80");
  await page.getByLabel("Estoque", { exact: true }).fill("2");
  const criado = page.waitForResponse((r) => r.url().endsWith("/api/produtos") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Publicar produto" }).click();
  const produto = await json(await criado);
  v("o artesão pendente consegue salvar o produto", Boolean(produto?.id), `id ${produto?.id}`);

  // Visitante anônimo: nada disso aparece.
  const { page: anonimo, ctx: ctxAnonimo } = await abrir();
  await anonimo.goto(`${BASE}/produtos?busca=${encodeURIComponent(nomeProduto)}`);
  await esperarCatalogo(anonimo);
  v("catálogo público não lista o produto", (await nomesNaGrade(anonimo)).length === 0 && (await anonimo.getByText("Nenhuma peça encontrada").isVisible()));
  await anonimo.goto(BASE);
  await anonimo.getByText("Peças únicas para levar para casa").waitFor({ timeout: 15000 });
  v("vitrine não mostra o produto", (await anonimo.getByText(nomeProduto).count()) === 0);
  await anonimo.goto(`${BASE}/artesoes`);
  await anonimo.getByText("Quem faz o Origem acontecer").waitFor();
  await esperarCatalogo(anonimo);
  v("lista de artesãos não mostra o pendente", (await anonimo.getByText(nomeArtesao).count()) === 0);
  await anonimo.goto(`${BASE}/produtos/${produto.id}`);
  v("a página do produto, por URL direta, diz que não foi encontrado", await anonimo.getByText("Produto não encontrado").isVisible().catch(() => false) || (await anonimo.getByText("Produto não encontrado").waitFor({ timeout: 10000 }).then(() => true).catch(() => false)));

  // Depois da aprovação do admin, aparece.
  const { page: admin } = await abrir();
  await entrarUi(admin, "admin@origem.com.br");
  await admin.goto(`${BASE}/admin`);
  const linha = admin.getByText(nomeArtesao).first().locator("xpath=ancestor::div[contains(@class,'border-b')][1]");
  await linha.waitFor({ timeout: 15000 });
  await linha.getByRole("button", { name: "Aprovar" }).click();
  await dormir(1500);
  const visivel = await json(await ctxAnonimo.request.get(api(`/produtos?busca=${encodeURIComponent(nomeProduto)}`)));
  v("depois que o admin aprova, o produto entra na vitrine", Array.isArray(visivel) && visivel.length === 1);
}, { escreve: true });

await caso("CT-07", "comprador e artesão não abrem /admin", async ({ marcar, v }) => {
  for (const [perfil, email, areaPropria] of [
    ["comprador", "comprador@origem.com.br", { url: "/pedidos", texto: "Meus pedidos" }],
    ["artesão", "maria@origem.com.br", { url: "/painel-artesao", texto: "Painel do Artesão" }],
  ]) {
    const { page } = await abrir();
    marcar(page);
    await entrarUi(page, email);
    await page.goto(`${BASE}/admin`);
    await page.getByText("Área exclusiva da administração").waitFor({ timeout: 10000 });
    v(`${perfil}: /admin mostra o acesso negado`, true);
    await dormir(800);
    v(`${perfil}: nenhum dado administrativo na tela`, (await page.getByText("Painel Administrativo").count()) === 0 && (await page.getByText("Aprovações pendentes").count()) === 0 && (await page.getByText("Artesãos cadastrados").count()) === 0);
    await page.goto(`${BASE}${areaPropria.url}`);
    v(`${perfil}: a sessão segue válida na área do próprio perfil`, await page.getByText(areaPropria.texto).first().isVisible().catch(() => false) || (await page.getByText(areaPropria.texto).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false)));
  }
  const { page: visitante } = await abrir();
  await visitante.goto(`${BASE}/admin`);
  await visitante.getByText("Área exclusiva da administração").waitFor({ timeout: 10000 });
  v("visitante sem login também é barrado", true);
});

await caso("CT-08", "vitrine mostra os produtos ativos e o estado vazio", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  await page.goto(BASE);
  await page.getByText("Peças únicas para levar para casa").waitFor({ timeout: 20000 });
  const ativos = todos.filter((p) => p.status === "ativo");
  let faltando = [];
  for (const p of ativos) if ((await page.locator("article").filter({ hasText: p.nome }).count()) === 0) faltando.push(p.nome);
  v("todos os produtos ativos da API aparecem", faltando.length === 0, faltando.join(" | "));
  const primeiro = page.locator("article").filter({ hasText: ativos[0].nome }).first();
  v("cada card tem imagem, nome e preço", (await primeiro.locator("img").getAttribute("src")) && (await primeiro.innerText()).includes(ativos[0].nome) && norm(await primeiro.innerText()).includes(moeda(ativos[0].preco)));

  // Vitrine sem nenhum produto: estado vazio, não erro.
  const { page: vazia } = await abrir();
  await vazia.route((u) => new URL(u).pathname === "/api/produtos", (rota) => rota.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await vazia.goto(BASE);
  await vazia.getByText("Nenhum produto disponível").waitFor({ timeout: 15000 });
  v("sem produtos ativos: mostra o estado vazio", true);
  v("e não mostra tela de erro", (await alertas(vazia).count()) === 0 && vazia.erros.length === 0);
  // O caso do produto inativo fora da vitrine está no CT-15 (cadastra e remove).
});

await caso("CT-09", "busca com e sem resultado", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  await page.goto(BASE);
  const caixa = page.getByPlaceholder("Buscar peças, artesãos, técnicas...");
  await caixa.fill("renda");
  await caixa.press("Enter");
  await page.waitForURL(/busca=renda/);
  await esperarCatalogo(page);
  const comRenda = await nomesNaGrade(page);
  v("'renda' retorna produtos", comRenda.length > 0, `${comRenda.length} peças`);
  v("os resultados têm relação com o termo", comRenda.some((n) => /renda/i.test(n)), comRenda.join(" | ").slice(0, 120));

  await page.goto(BASE);
  await caixa.fill("xyzabc123");
  await caixa.press("Enter");
  await page.waitForURL(/busca=xyzabc123/);
  await esperarCatalogo(page);
  v("'xyzabc123' informa que nenhuma peça foi encontrada", await page.getByText("Nenhuma peça encontrada").isVisible());
  v("sem tela de erro nem erro de JavaScript", (await alertas(page).count()) === 0 && page.erros.length === 0);

  // Com o catálogo JÁ aberto, buscar de novo pelo cabeçalho tem de atualizar a lista.
  await caixa.fill("renda");
  await caixa.press("Enter");
  await page.waitForURL(/busca=renda/);
  await dormir(2000);
  const aposNovaBusca = await nomesNaGrade(page);
  v("busca do cabeçalho com o catálogo já aberto atualiza a lista", aposNovaBusca.some((n) => /renda/i.test(n)), `a lista mostrou ${aposNovaBusca.length} peça(s)`);
});

await caso("CT-10", "produto esgotado: indisponível, mas continua no catálogo", async ({ marcar, v }) => {
  const esgotado = todos.find((p) => p.estoque === 0);
  const normal = [...todos].filter((p) => p.estoque > 0).sort((a, b) => b.estoque - a.estoque)[0];
  if (!esgotado) throw new Error("o seed não tem produto com estoque 0 (esperado: id 8)");
  const { page } = await abrir();
  marcar(page);

  await page.goto(`${BASE}/produtos/${normal.id}`);
  await page.getByRole("heading", { name: normal.nome }).waitFor({ timeout: 15000 });
  const textoNormal = norm(await page.locator("main, body").first().innerText());
  v("com estoque: mostra descrição, técnica, região, preço e estoque", [normal.tecnica, normal.regiao, moeda(normal.preco), `${normal.estoque} peças em estoque`].every((t) => textoNormal.includes(t)));
  v("com estoque: ação de compra habilitada", await page.getByRole("button", { name: "Adicionar ao Carrinho" }).isEnabled() && await page.getByRole("button", { name: "Comprar Agora" }).isEnabled());

  await page.goto(`${BASE}/produtos/${esgotado.id}`);
  await page.getByRole("heading", { name: esgotado.nome }).waitFor({ timeout: 15000 });
  v("esgotado: mostra 'Esgotado' na disponibilidade", await page.locator("dd", { hasText: "Esgotado" }).isVisible());
  v("esgotado: botão de adicionar desabilitado e rotulado", await page.getByRole("button", { name: "Esgotado" }).isDisabled());
  v("esgotado: 'Comprar Agora' desabilitado", await page.getByRole("button", { name: "Comprar Agora" }).isDisabled());

  await page.goto(`${BASE}/produtos`);
  await esperarCatalogo(page);
  const cartao = page.locator("article").filter({ hasText: esgotado.nome });
  v("esgotado: continua listado no catálogo", (await cartao.count()) === 1);
  v("esgotado: o card traz a marca de esgotado", (await cartao.first().getByText("Esgotado").count()) >= 1);
});

await caso("CT-11", "carrinho: adicionar, alterar quantidade, remover e persistir", async ({ marcar, v }) => {
  const { page } = await abrir(); // visitante: o carrinho fica no navegador
  marcar(page);
  const [a, b] = [...todos].filter((p) => p.estoque >= 2).sort((x, y) => x.preco - y.preco).slice(0, 2);
  await adicionarNoCarrinho(page, a);
  await adicionarNoCarrinho(page, b);
  await page.goto(`${BASE}/carrinho`);
  await itemDoCarrinho(page, a.nome).waitFor({ timeout: 10000 });
  const resumo = async (itens) => {
    const sub = itens.reduce((s, [p, q]) => s + p.preco * q, 0);
    return { sub, frete: freteEsperado(sub), total: sub + freteEsperado(sub) };
  };
  let esp = await resumo([[a, 1], [b, 1]]);
  v("os dois itens aparecem com o subtotal certo", (await linhaResumo(page, "Subtotal")) === moeda(esp.sub), moeda(esp.sub));

  await itemDoCarrinho(page, a.nome).getByLabel("Aumentar quantidade").click();
  esp = await resumo([[a, 2], [b, 1]]);
  v("aumentar a quantidade recalcula subtotal e total", (await linhaResumo(page, "Subtotal")) === moeda(esp.sub) && (await linhaResumo(page, "Total")) === moeda(esp.total));
  v("a quantidade do item vai a 2", (await itemDoCarrinho(page, a.nome).locator("span.text-center").innerText()).trim() === "2");

  await itemDoCarrinho(page, b.nome).getByRole("button", { name: "Remover" }).click();
  esp = await resumo([[a, 2]]);
  v("remover tira o item da lista", (await itemDoCarrinho(page, b.nome).count()) === 0);
  v("remover atualiza o total", (await linhaResumo(page, "Total")) === moeda(esp.total));

  await page.reload();
  await itemDoCarrinho(page, a.nome).waitFor({ timeout: 10000 });
  v("o carrinho sobrevive ao recarregamento da página", (await itemDoCarrinho(page, a.nome).locator("span.text-center").innerText()).trim() === "2" && (await itemDoCarrinho(page, b.nome).count()) === 0);
});

await caso("CT-12", "carrinho não deixa passar do estoque", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  const produto = todos.find((p) => p.estoque === 3) ?? [...todos].filter((p) => p.estoque >= 2).sort((x, y) => x.estoque - y.estoque)[0];
  const S = produto.estoque;
  // Na página do produto, o seletor de quantidade para no estoque.
  await page.goto(`${BASE}/produtos/${produto.id}`);
  await page.getByRole("button", { name: "Adicionar ao Carrinho" }).waitFor({ timeout: 15000 });
  for (let i = 0; i < S + 2; i++) await page.getByRole("button", { name: "Aumentar quantidade" }).click();
  const seletor = norm(await page.locator("span.font-semibold", { hasText: /^\d+$/ }).first().innerText());
  v(`seletor da página para em ${S} (o estoque)`, seletor === String(S), `mostra ${seletor}`);
  await page.getByRole("button", { name: "Adicionar ao Carrinho" }).click();

  await page.goto(`${BASE}/carrinho`);
  const item = itemDoCarrinho(page, produto.nome);
  await item.waitFor({ timeout: 10000 });
  v(`carrinho começa com ${S} unidade(s)`, (await item.locator("span.text-center").innerText()).trim() === String(S));
  const subtotal = await linhaResumo(page, "Subtotal");
  await item.getByLabel("Aumentar quantidade").click();
  await item.getByLabel("Aumentar quantidade").click();
  v(`tentar passar de ${S} mantém ${S}`, (await item.locator("span.text-center").innerText()).trim() === String(S));
  v("o subtotal não muda", (await linhaResumo(page, "Subtotal")) === subtotal);
});

await caso("CT-13", "frete nos valores-limite, igual no carrinho e no checkout", async ({ marcar, v }) => {
  // Produtos de preço exato criados pela API pela Maria (a tela só lê o preço do banco).
  const { ctx: ctxMaria } = await abrir();
  await entrarApi(ctxMaria, "maria@origem.com.br");
  const filtros = await json(await ctxMaria.request.get(api("/filtros")));
  const criados = [];
  const { ctx, page } = await abrir();
  marcar(page);
  try {
  const casos = [
    { preco: 399.9, qtd: 1, frete: 35.9, rotulo: "R$ 399,90" },
    { preco: 400.0, qtd: 1, frete: 0, rotulo: "R$ 400,00" },
    { preco: 400.1, qtd: 1, frete: 0, rotulo: "R$ 400,10" },
    { preco: 133.3, qtd: 3, frete: 35.9, rotulo: "3 × R$ 133,30 (soma com erro de arredondamento)" },
  ];
  for (const c of casos) {
    const r = await ctxMaria.request.post(api("/produtos"), {
      data: { nome: `Frete E2E ${c.rotulo.slice(0, 9)} ${RODADA}`, descricao: "Produto do CT-13: valor exato para o limite do frete grátis.", preco: c.preco, estoque: 3, categoria: filtros.categorias[0], tecnica: filtros.tecnicas[0], regiao: filtros.regioes[0], imagem: "https://exemplo.org/ct13.jpg" },
    });
    const aceito = r.status() === 201;
    v(`${c.rotulo}: a API aceita cadastrar um produto com esse preço`, aceito, aceito ? "" : `HTTP ${r.status()} ${(await json(r))?.mensagem ?? ""}`);
    if (aceito) criados.push({ ...c, produto: await json(r) });
  }
    await entrarApi(ctx, "comprador@origem.com.br");
    await limparCarrinhoServidor(ctx);
    await entrarUi(page, "comprador@origem.com.br");
    for (const c of criados) {
      await adicionarNoCarrinho(page, c.produto, c.qtd - 1);
      await page.goto(`${BASE}/carrinho`);
      await itemDoCarrinho(page, c.produto.nome).waitFor({ timeout: 10000 });
      const freteCarrinho = await linhaResumo(page, "Frete");
      const totalCarrinho = await linhaResumo(page, "Total");
      const subtotal = c.preco * c.qtd;
      const esperado = c.frete === 0 ? "Grátis" : moeda(c.frete);
      v(`${c.rotulo}: frete no carrinho = ${esperado}`, freteCarrinho === esperado, `veio "${freteCarrinho}"`);
      await page.goto(`${BASE}/checkout`);
      const freteCheckout = await linhaResumo(page, "Frete");
      const totalCheckout = await linhaResumo(page, "Total");
      v(`${c.rotulo}: checkout mostra o mesmo frete`, freteCheckout === freteCarrinho, `"${freteCheckout}"`);
      v(`${c.rotulo}: checkout mostra o mesmo total`, totalCheckout === totalCarrinho && totalCheckout === moeda(Math.round((subtotal + c.frete) * 100) / 100), totalCheckout);
      await page.goto(`${BASE}/carrinho`);
      await itemDoCarrinho(page, c.produto.nome).getByRole("button", { name: "Remover" }).click();
      await dormir(700);
    }
  } finally {
    await limparCarrinhoServidor(ctx).catch(() => {});
    for (const c of criados) await ctxMaria.request.delete(api(`/produtos/${c.produto.id}`)).catch(() => {});
  }
}, { escreve: true });

await caso("CT-14", "artesão atualiza o status e o comprador vê; outro artesão é recusado", async ({ marcar, v }) => {
  const codigo = compartilhado.pedido;
  if (!codigo) throw new Error("sem pedido do CT-02 (ele falhou ou foi pulado)");
  const { ctx: ctxMaria, page } = await abrir();
  marcar(page);
  await entrarUi(page, "maria@origem.com.br");
  await page.goto(`${BASE}/painel-artesao`);
  await page.getByRole("button", { name: "Pedidos" }).click();
  const seletor = page.getByLabel(`Próximo status do pedido ${codigo}`);
  await seletor.waitFor({ timeout: 15000 });
  v("a Maria vê o pedido no painel", true, codigo);
  await seletor.selectOption("em_producao");
  const patch = page.waitForResponse((r) => r.url().includes(`/api/pedidos/${codigo}/status`) && r.request().method() === "PATCH");
  await seletor.locator("xpath=following-sibling::button[normalize-space()='Salvar']").click();
  v("o status é aceito pela API (200)", (await patch).status() === 200);
  await page.locator("span.inline-block", { hasText: "Em produção" }).first().waitFor({ timeout: 10000 });
  v("o painel mostra 'Em produção'", true);

  const { page: comprador } = await abrir();
  await entrarUi(comprador, "comprador@origem.com.br");
  await comprador.goto(`${BASE}/pedidos`);
  const cartao = comprador.locator("article").filter({ hasText: codigo });
  await cartao.waitFor({ timeout: 10000 });
  v("o comprador vê o novo status em /pedidos", /em produção/i.test(await cartao.locator("span.inline-block").first().textContent()));

  // Outro artesão (João) não tem esse pedido: a tela não oferece ação, então a recusa é conferida na API.
  const { ctx: ctxJoao } = await abrir();
  await entrarApi(ctxJoao, "joao@origem.com.br");
  const lista = await json(await ctxJoao.request.get(api("/pedidos")));
  v("o pedido não aparece na lista do outro artesão", !lista.some((p) => p.codigo === codigo));
  const recusa = await ctxJoao.request.patch(api(`/pedidos/${codigo}/status`), { data: { status: "enviado" } });
  v("a tentativa do outro artesão é recusada (403)", recusa.status() === 403, `HTTP ${recusa.status()}`);
  const atual = await json(await ctxMaria.request.get(api(`/pedidos/${codigo}`)));
  v("o status do pedido não mudou por causa dela", atual.status === "em_producao", atual.status);
}, { escreve: true });

await caso("CT-15", "produto criado no painel aparece na vitrine; estoque 0 vira esgotado; remover tira da vitrine", async ({ marcar, v }) => {
  const nome = `Peça E2E CT15 ${RODADA}`;
  const { page } = await abrir();
  marcar(page);
  await entrarUi(page, "maria@origem.com.br");
  await page.goto(`${BASE}/painel-artesao`);
  await page.getByRole("button", { name: "Adicionar Produto" }).click();
  await page.getByLabel("Título", { exact: true }).fill(nome);
  await campoDescricao(page).fill("Produto do CT-15, criado pelo painel e conferido na vitrine.");
  await page.getByLabel("Preço (R$)").fill("55");
  await page.getByLabel("Estoque", { exact: true }).fill("5");
  const criado = page.waitForResponse((r) => r.url().endsWith("/api/produtos") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Publicar produto" }).click();
  const produto = await json(await criado);
  await page.getByText("Produto publicado com sucesso.").waitFor({ timeout: 10000 });
  v("produto publicado pelo painel", Boolean(produto?.id));
  await page.getByRole("button", { name: "Meu Catálogo" }).click();
  const cartao = page.locator("article").filter({ hasText: nome });
  await cartao.waitFor({ timeout: 10000 });
  v("aparece no catálogo do artesão, com estoque 5", (await cartao.innerText()).includes("5 em estoque"));

  const { ctx: ctxAnonimo, page: publico } = await abrir();
  await publico.goto(`${BASE}/produtos/${produto.id}`);
  await publico.getByRole("heading", { name: nome }).waitFor({ timeout: 15000 });
  v("a vitrine pública já mostra o produto, sem passo manual", true);
  v("com estoque 5: compra habilitada", await publico.getByRole("button", { name: "Adicionar ao Carrinho" }).isEnabled());

  // Zerar o estoque pela edição.
  await cartao.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Estoque", { exact: true }).fill("0");
  const salvou = page.waitForResponse((r) => r.url().includes(`/api/produtos/${produto.id}`) && r.request().method() === "PUT");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  v("a edição do estoque foi aceita (200)", (await salvou).status() === 200);
  v("a confirmação de salvamento continua visível na tela", await page.getByText("Alterações salvas com sucesso.").waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  // Cancelar a edição tem de deixar o formulário vazio (regressão possível na troca editar -> novo).
  await page.getByRole("button", { name: "Cancelar" }).click();
  await page.getByRole("heading", { name: "Novo produto" }).waitFor({ timeout: 5000 });
  v("cancelar a edição limpa o formulário", (await page.getByLabel("Título", { exact: true }).inputValue()) === "");
  await publico.reload();
  await publico.getByRole("heading", { name: nome }).waitFor({ timeout: 15000 });
  v("estoque 0: a página pública mostra 'Esgotado'", await publico.locator("dd", { hasText: "Esgotado" }).isVisible());
  v("estoque 0: compra desabilitada", await publico.getByRole("button", { name: "Esgotado" }).isDisabled());
  await publico.goto(`${BASE}/produtos?busca=${encodeURIComponent(nome)}`);
  await esperarCatalogo(publico);
  v("estoque 0: segue no catálogo, com a marca de esgotado", (await publico.locator("article").filter({ hasText: nome }).getByText("Esgotado").count()) >= 1);

  // Remover (exclusão lógica): some da vitrine.
  await page.getByRole("button", { name: "Meu Catálogo" }).click();
  page.once("dialog", (d) => d.accept());
  await page.locator("article").filter({ hasText: nome }).getByRole("button", { name: "Remover" }).click();
  await page.locator("article").filter({ hasText: nome }).getByText("Fora da vitrine").waitFor({ timeout: 10000 });
  v("removido: o painel marca 'Fora da vitrine'", true);
  const publicos = await json(await ctxAnonimo.request.get(api(`/produtos?busca=${encodeURIComponent(nome)}`)));
  v("removido: a vitrine pública não lista o produto inativo (CT-08)", Array.isArray(publicos) && publicos.length === 0);
  await publico.goto(`${BASE}/produtos/${produto.id}`);
  v("removido: a URL direta responde 'não encontrado'", await publico.getByText("Produto não encontrado").waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
}, { escreve: true });

await caso("CT-16", "formulário de produto recusa dados inválidos", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  let posts = 0;
  page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/api/produtos") && posts++);
  await entrarUi(page, "maria@origem.com.br");
  await page.goto(`${BASE}/painel-artesao`);
  await page.getByRole("button", { name: "Adicionar Produto" }).click();
  await page.getByLabel("Título", { exact: true }).waitFor();

  const preencher = async ({ nome, preco, estoque = "1" }) => {
    await page.getByLabel("Título", { exact: true }).fill(nome);
    await campoDescricao(page).fill("Texto válido para o teste do formulário.");
    await definirNumero(page.getByLabel("Preço (R$)"), preco);
    await definirNumero(page.getByLabel("Estoque", { exact: true }), estoque);
  };
  const tentar = async () => {
    await page.getByRole("button", { name: "Publicar produto" }).click();
    await dormir(700);
    return page.evaluate(() => {
      const f = document.querySelector("form");
      const invalido = f.querySelector(":invalid");
      return { valido: f.checkValidity(), campo: invalido ? invalido.closest("label")?.innerText.split("\n")[0] ?? invalido.name : null };
    });
  };

  await preencher({ nome: "", preco: "50" });
  let r = await tentar();
  v("nome em branco: o formulário recusa e aponta o campo", !r.valido && /Título/.test(r.campo ?? ""), r.campo);
  v("nome em branco: nenhuma requisição é enviada", posts === 0);

  await preencher({ nome: `Preço negativo ${RODADA}`, preco: "-5" });
  r = await tentar();
  v("preço negativo: o formulário recusa e aponta o campo", !r.valido && /Preço/.test(r.campo ?? ""), r.campo);
  v("preço negativo: nenhuma requisição é enviada", posts === 0);

  await preencher({ nome: `Estoque negativo ${RODADA}`, preco: "50", estoque: "-1" });
  r = await tentar();
  v("estoque negativo: o formulário recusa e aponta o campo", !r.valido && /Estoque/.test(r.campo ?? ""), r.campo);
  v("estoque negativo: nenhuma requisição é enviada", posts === 0);

  // Preço zero passa pelo navegador, mas a API recusa e a tela mostra o erro.
  const nomeZero = `Preço zero ${RODADA}`;
  await preencher({ nome: nomeZero, preco: "0" });
  await page.getByRole("button", { name: "Publicar produto" }).click();
  await page.getByRole("alert").filter({ hasText: "Não foi possível publicar" }).waitFor({ timeout: 10000 });
  v("preço zero: a API recusa e a tela mostra o erro", true);
  const { ctx: ctxVer } = await abrir();
  const publicos = await json(await ctxVer.request.get(api(`/produtos?busca=${encodeURIComponent(nomeZero)}`)));
  v("nenhum produto inválido entrou no catálogo", Array.isArray(publicos) && publicos.length === 0);
}, { escreve: true });

await caso("CT-17", "filtros do catálogo: isolados, combinados e removidos", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  // Os casos anteriores criaram produtos: compara com a lista de agora, não com a do início da execução.
  const ativos = (await listarProdutos(ctxDados)).filter((p) => p.status === "ativo");
  const nomes = (lista) => lista.map((p) => norm(p.nome)).sort();
  // Escolhe uma região e uma categoria em que a combinação seja menor que cada filtro sozinho.
  let par = null;
  for (const p of ativos) {
    const r = ativos.filter((x) => x.regiao === p.regiao);
    const c = ativos.filter((x) => x.categoria === p.categoria);
    const rc = r.filter((x) => x.categoria === p.categoria);
    if (rc.length > 0 && rc.length < r.length && rc.length < c.length) { par = { regiao: p.regiao, categoria: p.categoria, r, c, rc }; break; }
  }
  if (!par) throw new Error("o seed não permite uma combinação região × categoria menor que cada filtro");

  await page.goto(`${BASE}/produtos`);
  await esperarCatalogo(page);
  const selRegiao = page.locator("label").filter({ hasText: /Região de Pernambuco/ }).locator("select");
  const selCategoria = page.locator("label").filter({ hasText: /^\s*Categoria/ }).locator("select");
  v("sem filtro: todos os produtos ativos", await grade(page, nomes(ativos)), `${ativos.length}`);

  await selRegiao.selectOption(par.regiao);
  await esperarCatalogo(page);
  v(`só região "${par.regiao}": exatamente o subconjunto`, await grade(page, nomes(par.r)), `${par.r.length} peças`);

  await selRegiao.selectOption("Todas");
  await selCategoria.selectOption(par.categoria);
  await esperarCatalogo(page);
  v(`só categoria "${par.categoria}": exatamente o subconjunto`, await grade(page, nomes(par.c)), `${par.c.length} peças`);

  await selRegiao.selectOption(par.regiao);
  await esperarCatalogo(page);
  v("região + categoria combinadas: a interseção", await grade(page, nomes(par.rc)), `${par.rc.length} peças`);

  await selRegiao.selectOption("Todas");
  await esperarCatalogo(page);
  v("removendo a região, os produtos dela voltam", await grade(page, nomes(par.c)));
  v("o filtro de categoria continua ativo e visível", (await selCategoria.inputValue()) === par.categoria);

  // Preço máximo e "somente em estoque" (filtros feitos na própria tela).
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await esperarCatalogo(page);
  const teto = 200;
  await page.getByLabel(/Preço máximo/).evaluate((el, valor) => {
    const definir = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    definir.call(el, String(valor));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, teto);
  await dormir(300);
  v(`preço máximo R$ ${teto}: só peças até esse valor`, await grade(page, nomes(ativos.filter((p) => p.preco <= teto))));
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await page.getByLabel("Somente em estoque").check();
  await dormir(300);
  v("'somente em estoque' tira os esgotados", await grade(page, nomes(ativos.filter((p) => p.estoque > 0))));
  // OBS: a tela NÃO tem filtro de técnica (o CT-17 do plano cita técnica × região); aqui foi usado região × categoria.
});

await caso("CT-18", "recomendação fora do ar não derruba a página do produto", async ({ marcar, v }) => {
  const produto = [...todos].filter((p) => p.estoque > 0).sort((a, b) => b.estoque - a.estoque)[0];
  for (const [rotulo, derrubar] of [
    ["resposta 503", (rota) => rota.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ erro: "INDISPONIVEL", mensagem: "Recomendações indisponíveis." }) })],
    ["conexão cortada", (rota) => rota.abort()],
  ]) {
    const { page } = await abrir();
    marcar(page);
    let derrubadas = 0;
    await page.route((u) => new URL(u).pathname.startsWith("/api/recomendacoes"), (rota) => { derrubadas++; derrubar(rota); });
    await page.goto(`${BASE}/produtos/${produto.id}`);
    await page.getByRole("heading", { name: produto.nome }).waitFor({ timeout: 15000 });
    await dormir(1500);
    v(`${rotulo}: o pedido de recomendação foi mesmo derrubado`, derrubadas >= 1, `${derrubadas}`);
    v(`${rotulo}: produto, preço e descrição seguem na tela`, (await page.getByText(moeda(produto.preco)).first().isVisible()) && (await page.getByText(produto.descricao.slice(0, 30)).first().isVisible()));
    v(`${rotulo}: a seção de peças relacionadas não aparece`, (await page.getByText("Peças relacionadas").count()) === 0);
    v(`${rotulo}: nenhuma mensagem de erro na página`, (await alertas(page).count()) === 0, (await alertas(page).allInnerTexts()).join(" | "));
    await page.getByRole("button", { name: "Adicionar ao Carrinho" }).click();
    v(`${rotulo}: o carrinho continua funcionando`, await page.getByRole("button", { name: /Adicionado ao Carrinho/ }).isVisible());
    v(`${rotulo}: sem erro de JavaScript`, page.erros.length === 0, page.erros.join(" | "));
  }
});

await caso("CT-19", "transições de status: só as válidas na tela; a inválida é recusada", async ({ marcar, v }) => {
  const codigo = compartilhado.pedido;
  if (!codigo) throw new Error("sem pedido do CT-02 (ele falhou ou foi pulado)");
  const { ctx: ctxMaria, page } = await abrir();
  marcar(page);
  await entrarUi(page, "maria@origem.com.br");
  const { page: comprador } = await abrir();
  await entrarUi(comprador, "comprador@origem.com.br");

  const rotulo = { em_producao: "em produção", enviado: "enviado", entregue: "entregue" };
  const statusDoComprador = async () => {
    await comprador.goto(`${BASE}/pedidos`);
    const cartao = comprador.locator("article").filter({ hasText: codigo });
    await cartao.waitFor({ timeout: 10000 });
    return (await cartao.locator("span.inline-block").first().textContent()).trim().toLowerCase();
  };
  const abrirPedidos = async () => {
    await page.goto(`${BASE}/painel-artesao`);
    await page.getByRole("button", { name: "Pedidos" }).click();
    return page.getByLabel(`Próximo status do pedido ${codigo}`);
  };
  const opcoes = (seletor) => seletor.locator("option").evaluateAll((os) => os.map((o) => o.value));
  const avancar = async (seletor, novo) => {
    await seletor.selectOption(novo);
    const patch = page.waitForResponse((r) => r.url().includes(`/api/pedidos/${codigo}/status`) && r.request().method() === "PATCH");
    await seletor.locator("xpath=following-sibling::button[normalize-space()='Salvar']").click();
    return (await patch).status();
  };

  // O CT-14 deixou o pedido em "em produção": confirmado -> em_producao já foi feito lá.
  let seletor = await abrirPedidos();
  await seletor.waitFor({ timeout: 15000 });
  let o = await opcoes(seletor);
  v("em produção: a tela oferece só enviado e cancelado", emOrdem(o.filter(Boolean), ["enviado", "cancelado"]), o.join(","));
  v("nunca oferece voltar a pendente ou confirmado", !o.includes("pendente") && !o.includes("confirmado"));
  v("em produção -> enviado: aceito (200)", (await avancar(seletor, "enviado")) === 200);
  v("o comprador vê 'enviado'", (await statusDoComprador()).includes(rotulo.enviado));

  // Transição inválida (enviado -> pendente) tentada direto na API: tem de ser recusada.
  const invalida = await ctxMaria.request.patch(api(`/pedidos/${codigo}/status`), { data: { status: "pendente" } });
  v("enviado -> pendente: recusado com 400", invalida.status() === 400, `HTTP ${invalida.status()}`);
  const aposInvalida = await json(await ctxMaria.request.get(api(`/pedidos/${codigo}`)));
  v("o status continua 'enviado' (nada foi registrado)", aposInvalida.status === "enviado", aposInvalida.status);

  seletor = await abrirPedidos();
  await seletor.waitFor({ timeout: 15000 });
  o = await opcoes(seletor);
  v("enviado: a tela oferece só entregue", emOrdem(o.filter(Boolean), ["entregue"]), o.join(","));
  v("enviado -> entregue: aceito (200)", (await avancar(seletor, "entregue")) === 200);
  v("o comprador vê 'entregue'", (await statusDoComprador()).includes(rotulo.entregue));

  seletor = await abrirPedidos();
  await page.locator("span.inline-block", { hasText: "Entregue" }).first().waitFor({ timeout: 10000 });
  v("entregue é estado final: a tela não oferece mais ação", (await seletor.count()) === 0);
}, { escreve: true });

await caso("CT-20", "comprador não abre /painel-artesao", async ({ marcar, v }) => {
  const { page } = await abrir();
  marcar(page);
  await entrarUi(page, "comprador@origem.com.br");
  await page.goto(`${BASE}/painel-artesao`);
  await page.getByText("Área exclusiva para artesãos").waitFor({ timeout: 10000 });
  v("comprador: /painel-artesao mostra o acesso negado", true);
  await dormir(800);
  v("nenhum dado de produtos, estoque ou pedidos do artesão", (await page.getByText("Painel do Artesão").count()) === 0 && (await page.getByText("Meu catálogo").count()) === 0 && (await page.getByText("Vendas Totais").count()) === 0);
  await page.goto(`${BASE}/pedidos`);
  v("a sessão do comprador segue válida na área dele", await page.getByText("Meus pedidos").first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
  const { page: visitante } = await abrir();
  await visitante.goto(`${BASE}/painel-artesao`);
  v("visitante sem login também é barrado", await visitante.getByText("Área exclusiva para artesãos").waitFor({ timeout: 10000 }).then(() => true).catch(() => false));
});

await caso("CT-33", "recomendações para comprador sem histórico (com a IA real)", async ({ v }) => {
  const { ctx } = await abrir();
  const novo = await registrarApi(ctx, "comprador");
  const login = await entrarApi(ctx, novo.email, novo.senha);
  const meuId = login?.usuario?.id ?? novo.corpo?.usuario?.id;
  const r = await ctx.request.get(api("/recomendacoes/eu"));
  const corpo = await json(r);
  v("autenticado, sem histórico: 200", r.status() === 200, `HTTP ${r.status()}`);
  v("estrutura válida (lista de recomendações)", Array.isArray(corpo?.recomendacoes), `${corpo?.recomendacoes?.length} itens`);
  v("a identidade usada é a do usuário logado", Number(corpo?.usuarioId) === Number(meuId));
  v(EXIGIR_IA ? "a fonte é a IA (não o fallback)" : "a fonte é informada (ia ou popularidade)", EXIGIR_IA ? corpo?.fonte === "ia" : ["ia", "popularidade"].includes(corpo?.fonte), `fonte=${corpo?.fonte}`);
  const forjado = await json(await ctx.request.get(api("/recomendacoes/eu"), { headers: { "X-Usuario-Id": "1" } }));
  v("X-Usuario-Id forjado é ignorado", Number(forjado?.usuarioId) === Number(meuId));
  const { ctx: ctxSemLogin } = await abrir();
  const semLogin = await ctxSemLogin.request.get(api("/recomendacoes/eu"));
  v("sem autenticação: 401", semLogin.status() === 401, `HTTP ${semLogin.status()}`);
}, { escreve: true });

// =============================================================================
if (ESCREVE) {
  try {
    const limpeza = await browser.newContext();
    await entrarApi(limpeza, "comprador@origem.com.br");
    await limparCarrinhoServidor(limpeza);
  } catch {}
}
await browser.close();
console.log(linhas.join("\n"));
const total = linhas.filter((l) => /^(OK|FALHA)/.test(l)).length;
console.log(`\n${total - falhas} de ${total} verificações aprovadas${falhas ? `, ${falhas} FALHA(S)` : ""}. Prints em ${SAIDA}`);
process.exit(falhas ? 1 : 0);
