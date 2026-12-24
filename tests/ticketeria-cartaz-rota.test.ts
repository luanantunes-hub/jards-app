import assert from "node:assert/strict";
import test from "node:test";
import Module from "node:module";

// A porta do cartaz: o que não é imagem não chega à IA, e cada resposta dela vira a frase certa. A autorização e a IA são de mentira.
type Carregar = (pedido: string, ...resto: unknown[]) => unknown;
const modulo = Module as unknown as { _load: Carregar };
const original = modulo._load;
let leituras: { tipo: string; base64: string }[][] = [];
let ia: unknown = { tipo: "nada" };
let recusa: Response | null = null;
modulo._load = function (pedido, ...resto) {
  if (pedido === "server-only") return {};
  if (pedido.endsWith("pagamento/autorizar-loja")) return { autorizarLoja: async () => (recusa ? { erro: recusa } : { loja: { organization_id: "org1" } }), resposta: (corpo: unknown, status = 200) => Response.json(corpo, { status }) };
  if (pedido.endsWith("ticketeria/cartaz-ia")) return { lerCartazPorIA: async (_: string, paginas: { tipo: string; base64: string }[]) => { leituras.push(paginas); return ia; } };
  return original.call(this, pedido, ...resto);
};

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
async function mandar(arquivos: Uint8Array<ArrayBuffer>[]) {
  const { POST } = await import("@/app/api/ticketeria/lojas/[id]/cartaz/route");
  const corpo = new FormData();
  for (const a of arquivos) corpo.append("pagina", new Blob([a], { type: "image/jpeg" }), "p.jpg");
  leituras = [];
  const r = await POST(new Request("http://x/api", { method: "POST", body: corpo }) as never, { params: Promise.resolve({ id: "loja1" }) });
  return { status: r.status, corpo: await r.json() as Record<string, unknown> };
}

test("só imagem de verdade, de 1 a 4 páginas, chega à IA", async () => {
  recusa = null; ia = { tipo: "lido", lido: { eventos: [] } };
  assert.equal((await mandar([])).status, 400);
  assert.equal((await mandar([JPG, JPG, JPG, JPG, JPG])).status, 400);
  assert.equal((await mandar([new TextEncoder().encode("<svg onload=alert(1)>")])).status, 400);
  assert.equal((await mandar([JPG, new Uint8Array(0)])).status, 400);
  assert.equal((await mandar([new Uint8Array(4 * 1024 * 1024)])).status, 400);
  assert.equal(leituras.length, 0);
  const certo = await mandar([JPG, JPG]);
  assert.deepEqual([certo.status, certo.corpo, leituras[0].map(p => p.tipo)], [200, { lido: { eventos: [] } }, ["image/jpeg", "image/jpeg"]]);
  assert.equal(leituras[0][0].base64, Buffer.from(JPG).toString("base64"));
});

test("cada fim da leitura tem a sua resposta", async () => {
  recusa = null;
  ia = { tipo: "nada" }; assert.deepEqual((await mandar([JPG])).corpo, { nada: true });
  ia = { tipo: "erro", motivo: "teto" }; assert.deepEqual((await mandar([JPG])).corpo, { teto: true });
  ia = { tipo: "erro", motivo: "desligada" }; assert.match(String((await mandar([JPG])).corpo.aviso), /desligada/);
  ia = { tipo: "erro", motivo: "falha" }; assert.match(String((await mandar([JPG])).corpo.aviso), /Tente de novo/);
});

test("quem não pode editar é barrado antes de qualquer leitura", async () => {
  recusa = Response.json({ error: "sem_permissao" }, { status: 403 });
  assert.equal((await mandar([JPG])).status, 403);
  assert.equal(leituras.length, 0);
  recusa = Response.json({}, { status: 429 });
  assert.match(String((await mandar([JPG])).corpo.aviso), /Espere um minuto/);
});
