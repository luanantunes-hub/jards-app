import type { Metadata } from "next";
import { tituloDaPagina } from "@/lib/navigation/rotas";
import { exigirModulo } from "@/lib/modulos-servidor";
import { CLASSE_FONTE_TICKETERIA } from "@/lib/ticketeria/fonte";
import { PermissoesDoAparelho } from "@/components/ticketeria/PermissoesDoAparelho";
import { SubmenuDaTicketeria } from "@/components/ticketeria/SubmenuDaTicketeria";

// As páginas desta seção são client components; o título da aba vem daqui.
export const metadata: Metadata = { title: tituloDaPagina("/ingressos") };

// Bloqueio no servidor, como o da produção: só entra quem usa a ticketeria em
// alguma organização (ou é super admin). O módulo está escondido dos clientes
// (MODULOS_EM_CONSTRUCAO em lib/modulos.ts) e nenhuma organização o tem: na
// prática só o super admin chega aqui. Quem não usa a ticketeria vai para a
// página inicial do módulo que usa. A rota é /ingressos, não /ticketeria:
// jards.com.br/ticketeria é a página pública do produto.
// h-full: a altura da área do painel chega às páginas (a Programação prende o chat ao pé com min-h-full); o que passa dela
// transborda e a área rola como antes.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("ticketeria");
  return <div data-ticketeria="" className={`${CLASSE_FONTE_TICKETERIA} h-full`}><PermissoesDoAparelho /><SubmenuDaTicketeria />{children}</div>;
}
