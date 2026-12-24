// O sitemap.xml do site no domínio da pessoa: as páginas publicadas (com a data da última publicação) as páginas dos eventos publicados e as dos conteúdos da casa no ar.

import { createAdminClient } from "@/lib/supabase/admin";
import { conteudosPublicadosDoDominio, eventosPublicadosDoDominio, paginasPublicadasDoDominio } from "@/lib/ticketeria/site-publico";
import { hostDoPedido, sitemapDoSite } from "@/lib/ticketeria/site";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, rota: { params: Promise<{ host: string }> }) {
  const host = hostDoPedido(decodeURIComponent((await rota.params).host));
  let paginas: Awaited<ReturnType<typeof paginasPublicadasDoDominio>> = null;
  let eventos: Awaited<ReturnType<typeof eventosPublicadosDoDominio>> = null;
  let conteudos: Awaited<ReturnType<typeof conteudosPublicadosDoDominio>> = [];
  try {
    const admin = createAdminClient();
    paginas = await paginasPublicadasDoDominio(admin, host);
    eventos = await eventosPublicadosDoDominio(admin, host);
    conteudos = await conteudosPublicadosDoDominio(admin, host);
  } catch {
    paginas = null;
  }
  if (!paginas) return new Response("Não encontrado", { status: 404 });
  return new Response(sitemapDoSite(host, paginas, eventos ?? [], conteudos), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
