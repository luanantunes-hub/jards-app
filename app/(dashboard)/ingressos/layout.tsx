import type { Metadata } from "next";
import { tituloDaPagina } from "@/lib/navigation/rotas";
import { exigirModulo } from "@/lib/modulos-servidor";
import { CLASSE_FONTE_TICKETERIA } from "@/lib/ticketeria/fonte";
import { SubmenuDaTicketeria } from "@/components/ticketeria/SubmenuDaTicketeria";

// As páginas desta seção são client components; o título da aba vem daqui.
export const metadata: Metadata = { title: tituloDaPagina("/ingressos") };

// Bloqueio no servidor, como o da produção: só entra quem usa a ticketeria em
// alguma organização (ou é super admin): quem assinou, está no teste ou tem
// cortesia. Desde 15/12/2026 todo cliente vê o módulo e começa o teste em Meu
// plano. Quem não usa a ticketeria vai para a
// página inicial do módulo que usa. A rota é /ingressos, não /ticketeria:
// jards.com.br/ticketeria é a página pública do produto.
export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModulo("ticketeria");
  return <div className={CLASSE_FONTE_TICKETERIA}><SubmenuDaTicketeria />{children}</div>;
}
