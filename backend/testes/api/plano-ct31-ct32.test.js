// ============================================================================
// Casos do Plano de Testes v2.10 que o log 149/149 de 23/11 cobria só em parte
// (seção 8.1, tabela "Rastreabilidade da automação existente"):
//
//   CT-31  HU08  carrinho persiste entre sessões: login, item, GET, sair,
//                novo login, GET de novo, mesmo carrinho e sem duplicação.
//   CT-32  HU03  cache da vitrine: MISS, HIT, alteração de PREÇO por PUT,
//                MISS com o preço novo (e não a versão antiga).
//
// (O CT-33 precisa da IA de verdade no ar: ele roda no job "e2e" do workflow,
// em evidencias-u2/casos-de-tela.mjs.)
//
// Usa usuários próprios ("@ct3132.teste.origem.invalid") e apaga só o que criou,
// como os outros arquivos desta pasta (os arquivos rodam em paralelo).
// O seed não é alterado: os produtos dele só são LIDOS.
// ============================================================================

import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app } from "../../src/app.js";
import { pool } from "../../src/config/database.js";

const DOMINIO_TESTE = "@ct3132.teste.origem.invalid";
const rodada = Date.now();
const SENHA = "segredo1";
const t = {};

const auth = (req, token) => req.set("Authorization", `Bearer ${token}`);

async function criarUsuario(apelido, perfil) {
  const email = `${apelido}${rodada}${DOMINIO_TESTE}`;
  const r = await request(app)
    .post("/auth/registrar")
    .send({ nome: `Teste ${apelido}`, email, senha: SENHA, perfil, regiao: "Sertão" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // Artesão nasce pendente; para aparecer na vitrine precisa estar aprovado.
  if (perfil === "artesao") await pool.query("UPDATE artesao SET aprovado = TRUE WHERE usuario_id = $1", [r.body.usuario.id]);
  return { id: r.body.usuario.id, email, token: r.body.token };
}

before(async () => {
  t.comprador = await criarUsuario("comprador", "comprador");
  t.artesao = await criarUsuario("artesao", "artesao");
});

after(async () => {
  const usuarios = `SELECT id FROM usuario WHERE email LIKE '%${DOMINIO_TESTE}'`;
  await pool.query(`DELETE FROM carrinho WHERE usuario_id IN (${usuarios})`);
  await pool.query(`DELETE FROM produto WHERE artesao_id IN (${usuarios})`);
  await pool.query(`DELETE FROM usuario WHERE email LIKE '%${DOMINIO_TESTE}'`);
  await pool.end();
});

// ----------------------------------------------------------------------------
describe("CT-31 · carrinho persiste entre sessões (HU08)", () => {
  const ITENS = [
    { produtoId: 3, quantidade: 2 },
    { produtoId: 1, quantidade: 1 },
  ];
  const resumo = (corpo) => corpo.map((i) => [i.produto.id, i.quantidade]);

  test("login, item, GET, sair, novo login e GET: o mesmo carrinho, sem duplicar", async () => {
    // "Navegador" 1: o agent guarda o cookie de sessão, como um navegador de verdade.
    const navegador1 = request.agent(app);

    // 1) entrar
    const login1 = await navegador1.post("/auth/login").send({ email: t.comprador.email, senha: SENHA });
    assert.equal(login1.status, 200, JSON.stringify(login1.body));

    // 2) adicionar produtos (PUT substitui o carrinho inteiro)
    const gravado = await navegador1.put("/carrinho").send({ itens: ITENS });
    assert.equal(gravado.status, 200, JSON.stringify(gravado.body));

    // 3) consultar e registrar produto e quantidade
    const antes = await navegador1.get("/carrinho");
    assert.equal(antes.status, 200);
    assert.deepEqual(resumo(antes.body), [[3, 2], [1, 1]]);

    // 4) sair: o cookie é apagado e a sessão deixa de valer
    const saida = await navegador1.post("/auth/sair");
    assert.equal(saida.status, 204);
    assert.equal((await navegador1.get("/carrinho")).status, 401, "depois de sair, o carrinho não pode abrir");

    // 5) entrar de novo, com a mesma conta
    const login2 = await navegador1.post("/auth/login").send({ email: t.comprador.email, senha: SENHA });
    assert.equal(login2.status, 200);

    // 6) o carrinho continua igual, sem duplicação
    const depois = await navegador1.get("/carrinho");
    assert.equal(depois.status, 200);
    assert.deepEqual(resumo(depois.body), resumo(antes.body), "mesmos produtos e quantidades");
    assert.equal(depois.body.length, 2, "nenhum item duplicado");
    assert.deepEqual(depois.body, antes.body, "a resposta inteira é a mesma");
  });

  test("o carrinho é da conta, não do navegador: outro navegador, depois de logar, vê o mesmo", async () => {
    const navegador2 = request.agent(app); // sem cookie nenhum no começo
    assert.equal((await navegador2.get("/carrinho")).status, 401);
    await navegador2.post("/auth/login").send({ email: t.comprador.email, senha: SENHA }).expect(200);
    const r = await navegador2.get("/carrinho");
    assert.deepEqual(resumo(r.body), [[3, 2], [1, 1]]);
  });

  test("a conta de outro comprador não enxerga esse carrinho", async () => {
    const outro = await criarUsuario("comprador2", "comprador");
    const r = await auth(request(app).get("/carrinho"), outro.token);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, []);
  });
});

// ----------------------------------------------------------------------------
describe("CT-32 · cache da vitrine é invalidado quando o preço muda (HU03)", () => {
  const TTL = Number(process.env.CACHE_TTL_MS ?? 30_000);
  const NOME = `Ct32Cache${rodada}`;
  const CORPO = {
    nome: NOME,
    descricao: "Peça criada pelo CT-32 para conferir o cache da vitrine.",
    preco: 100,
    estoque: 3,
    categoria: "cerâmica",
    tecnica: "Barro Cozido",
    regiao: "SERTÃO",
    imagem: "https://exemplo.org/ct32.jpg",
  };
  // Uma busca só deste teste: a chave de cache não se mistura com a dos outros arquivos.
  const vitrine = () => request(app).get(`/produtos?busca=${NOME}`);

  test(
    "MISS, HIT, PUT de preço, MISS com o preço novo",
    { skip: TTL === 0 ? "CACHE_TTL_MS=0 desliga o cache: nada a conferir" : false },
    async () => {
      // Pré-condição: produto ativo na vitrine, de artesão aprovado.
      const criado = await auth(request(app).post("/produtos"), t.artesao.token).send(CORPO);
      assert.equal(criado.status, 201, JSON.stringify(criado.body));
      const id = criado.body.id;

      // 1) primeira consulta: sem entrada no cache
      const primeira = await vitrine();
      assert.equal(primeira.headers["x-cache"], "MISS");
      assert.equal(primeira.body.length, 1);
      assert.equal(primeira.body[0].preco, 100);

      // 2) repetição dentro do TTL: vem da memória
      const segunda = await vitrine();
      assert.equal(segunda.headers["x-cache"], "HIT");
      assert.equal(segunda.body[0].preco, 100);

      // 3) alterar o PREÇO pela API, com a conta dona do produto
      const editado = await auth(request(app).put(`/produtos/${id}`), t.artesao.token).send({ ...CORPO, preco: 150 });
      assert.equal(editado.status, 200, JSON.stringify(editado.body));

      // 4) e 5) o cache foi invalidado: MISS, e com o preço novo (não o antigo)
      const depois = await vitrine();
      assert.equal(depois.headers["x-cache"], "MISS", "alterar o preço tem de limpar o cache da vitrine");
      assert.equal(depois.body[0].preco, 150, "a vitrine não pode servir o preço antigo");

      // o cache volta a funcionar com o dado novo
      const terceira = await vitrine();
      assert.equal(terceira.headers["x-cache"], "HIT");
      assert.equal(terceira.body[0].preco, 150);
    },
  );
});
