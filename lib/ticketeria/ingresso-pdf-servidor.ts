import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { diaEHoraDoEvento, type IngressosDoPedido } from "@/lib/ticketeria/pagamento/ingressos";
import { montarPdfDosIngressos, nomeDoArquivo, type DadosDoPdf } from "@/lib/ticketeria/ingresso-pdf";
import type { IngressoRecebido } from "@/lib/ticketeria/transferencia";
import { siteDaLoja } from "@/lib/ticketeria/vitrine-servidor";

// Os dados do PDF lidos do banco com a chave de serviço: o id do pedido (ou o acesso do ingresso passado), um UUID sorteado, é a prova, como nas páginas.

const quandoDe = (inicio: string, fuso: string) => { const q = diaEHoraDoEvento(inicio, fuso); return q.charAt(0).toUpperCase() + q.slice(1); };
const ondeDe = (r: { local: string; cidade: string | null; uf: string | null }) => [r.local, [r.cidade, r.uf].filter(Boolean).join("/")].filter(Boolean).join(", ");

export type ArquivoPdf = { bytes: Uint8Array; nome: string };

/** O PDF dos ingressos de um pedido pago. Nulo se o pedido não existe, não está pago ou não tem ingresso que valha. */
export async function pdfDoPedido(pedido: string): Promise<ArquivoPdf | null> {
  const admin = createAdminClient();
  const t = clienteDaTicketeria(admin);
  const { data: p } = await t.from("ticketeria_pedidos").select("loja_id, situacao").eq("id", pedido).maybeSingle();
  if (!p || p.situacao !== "pago") return null;
  const { data } = await t.rpc("fn_ticketeria_ingressos_do_pedido", { p_pedido: pedido });
  const d = data as IngressosDoPedido | null;
  if (!d || d.sessao_cancelada) return null;
  const dados: DadosDoPdf = {
    site: await siteDaLoja(admin, p.loja_id),
    evento: { titulo: d.evento, quando: quandoDe(d.inicio, d.fuso), local: ondeDe(d) },
    pessoa: d.comprador_nome, pedido: d.codigo,
    ingressos: d.ingressos.map(i => ({ codigo: i.codigo, nome: i.nome, assento: i.assento ?? null, usado: i.usado, cancelado: i.cancelado, transferidoPara: i.transferido_para ?? null })),
  };
  const bytes = await montarPdfDosIngressos(dados);
  return bytes ? { bytes, nome: nomeDoArquivo(d.evento) } : null;
}

/** O PDF do ingresso que alguém passou para outra pessoa (/ingresso/{acesso}). */
export async function pdfDoIngressoRecebido(acesso: string): Promise<ArquivoPdf | null> {
  const admin = createAdminClient();
  const { data } = await clienteDaTicketeria(admin).rpc("fn_ticketeria_ingresso_do_titular", { p_acesso: acesso });
  const r = data as IngressoRecebido | null;
  if (!r || r.sessao_cancelada) return null;
  const bytes = await montarPdfDosIngressos({
    site: await siteDaLoja(admin, r.loja_id),
    evento: { titulo: r.evento, quando: quandoDe(r.inicio, r.fuso), local: ondeDe(r) },
    pessoa: r.titular_nome,
    ingressos: [{ codigo: r.ingresso.codigo, nome: r.ingresso.nome, assento: r.ingresso.assento, usado: r.ingresso.usado, cancelado: r.ingresso.cancelado }],
  });
  return bytes ? { bytes, nome: nomeDoArquivo(r.evento, "ingresso") } : null;
}

/** A resposta com o arquivo: baixa com o nome certo, sem cache (o ingresso pode ser passado ou cancelado depois). */
export function respostaDoPdf(arquivo: ArquivoPdf | null): Response {
  if (!arquivo) return new Response("Ingresso não encontrado.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  return new Response(arquivo.bytes as unknown as BodyInit, {
    headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${arquivo.nome}"`, "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
