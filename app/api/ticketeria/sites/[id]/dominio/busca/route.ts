// GET /api/ticketeria/sites/{id}/dominio/busca?nome=casalumiar: os endereços .com que o Jards pode comprar para o site.
//   → 200 { nome, resultados: [{ dominio, livre, preco_centavos }] }   o nome pedido primeiro (livre ou não) e até 4 variações livres
//   → 422 nome_invalido | 503 nao_configurado | 502 busca_falhou
// Só oferece .com de preço comum (abaixo do teto): os "premium" que a Vercel revende mais caro ficam de fora.

import type { NextRequest } from "next/server";
import { autorizarSite } from "@/lib/ticketeria/autorizar-site";
import { enderecosParaBuscar, listaDaBusca, nomeDoEndereco, PRECO_DO_COM_CENTAVOS, precoComum } from "@/lib/ticketeria/dominio-compra";
import { resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { compraConfigurada, ofertasDaVercel } from "@/lib/ticketeria/vercel-registrar";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizarSite(rota, { chave: "dominio-busca", max: 40 });
  if ("erro" in auth) return auth.erro;
  const nome = nomeDoEndereco(req.nextUrl.searchParams.get("nome") ?? "");
  if (!nome) return resposta({ error: "nome_invalido", mensagem: "Escreva o nome do site com pelo menos 2 letras." }, 422);
  const config = compraConfigurada();
  if (!config) return resposta({ error: "nao_configurado", mensagem: "A compra de domínio ainda não foi ligada no servidor do Jards. Use “Já tenho um domínio” ou fale com o suporte." }, 503);
  try {
    const ofertas = await ofertasDaVercel(config.vercel, enderecosParaBuscar(nome));
    const { data: vivas } = await auth.admin.from("ticketeria_dominio_compras").select("dominio").in("dominio", ofertas.map(o => o.dominio)).in("situacao", ["cobrando", "registrando", "ativo"]);
    const tomados = new Set((vivas ?? []).map(v => v.dominio));
    const lista = listaDaBusca(nome, ofertas.map(o => ({ dominio: o.dominio, livre: o.livre && !tomados.has(o.dominio) && precoComum(o.compra, o.renovacao) })));
    return resposta({ nome, resultados: lista.map(r => ({ ...r, preco_centavos: PRECO_DO_COM_CENTAVOS })) });
  } catch (erro) {
    console.error("[dominio] busca", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "busca_falhou", mensagem: "Não foi possível procurar agora. Tente de novo em instantes." }, 502);
  }
}
