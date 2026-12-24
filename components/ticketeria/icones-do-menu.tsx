import { createElement } from "react";
import { Armchair, ClipboardCheck, DoorOpen, Home, Hourglass, LayoutPanelTop, Megaphone, Newspaper, PanelsTopLeft, Receipt, Settings, ShoppingBag, Store, Ticket, TicketPercent, Users, Wallet, type LucideIcon } from "lucide-react";

/** O ícone de cada página que pode ir ao menu da Ticketeria (lib/ticketeria/menu.ts); as telas criadas pela pessoa levam todas o mesmo. */
const ICONES: Record<string, LucideIcon> = {
  "/ingressos": Home, "/ingressos/eventos": Ticket, "/ingressos/vender": Receipt, "/ingressos/recebimentos": Wallet, "/ingressos/divulgacao": Megaphone, "/ingressos/integracoes": Settings,
  "/ingressos/vendas": ShoppingBag, "/ingressos/porta": DoorOpen, "/ingressos/bilheteria": Store, "/ingressos/site": PanelsTopLeft, "/ingressos/cupons": TicketPercent, "/ingressos/espera": Hourglass,
  "/ingressos/publico": Users, "/ingressos/locais": Armchair, "/ingressos/conteudos": Newspaper,
};
export const iconeDoMenu = (href: string): LucideIcon => ICONES[href] ?? (href.startsWith("/ingressos/minhas/") ? LayoutPanelTop : ClipboardCheck);
export const IconeDoMenu = ({ href, className }: { href: string; className?: string }) => createElement(iconeDoMenu(href), { size: 16, className, "aria-hidden": true });
