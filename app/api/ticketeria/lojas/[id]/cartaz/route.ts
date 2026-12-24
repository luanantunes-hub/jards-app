// POST /api/ticketeria/lojas/{id}/cartaz (formulário com `pagina`, de 1 a 4 imagens) → { lido }: os eventos escritos no cartaz (lib/ticketeria/cartaz-ia.ts).
// Devolve também { nada: true }, { teto: true } ou { aviso }. Não grava nada nem guarda a imagem. Quem pede precisa EDITAR a Ticketeria.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { lerCartazPorIA, type PaginaDoCartaz } from "@/lib/ticketeria/cartaz-ia";
import { MAX_PAGINAS, tipoDaImagem } from "@/lib/ticketeria/cartaz";
import { MAX_BYTES_GUARDADO } from "@/lib/ticketeria/imagens";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "cartaz", max: 10 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos cartazes seguidos. Espere um minuto." }) : a.erro;
  const form = await req.formData().catch(() => null);
  const arquivos = (form?.getAll("pagina") ?? []).filter((f): f is File => typeof f !== "string");
  if (!arquivos.length || arquivos.length > MAX_PAGINAS || arquivos.some(f => f.size === 0 || f.size > MAX_BYTES_GUARDADO)) return resposta({ error: "arquivo_invalido" }, 400);
  const paginas: PaginaDoCartaz[] = [];
  for (const f of arquivos) {
    const bytes = Buffer.from(await f.arrayBuffer()), tipo = tipoDaImagem(bytes);
    if (!tipo) return resposta({ error: "arquivo_invalido" }, 400);
    paginas.push({ tipo, base64: bytes.toString("base64") });
  }
  const r = await lerCartazPorIA(a.loja.organization_id, paginas);
  if (r.tipo === "lido") return resposta({ lido: r.lido });
  if (r.tipo === "nada") return resposta({ nada: true });
  return resposta(r.motivo === "teto" ? { teto: true } : { aviso: r.motivo === "desligada" ? "A leitura de cartazes está desligada." : "Não deu para ler agora. Tente de novo." });
}
