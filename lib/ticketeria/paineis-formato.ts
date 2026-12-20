// Como os números dos painéis aparecem: moeda sem ",00", inteiros com ponto de milhar, porcentagens com "%".
// Usado pelo Início (components/ticketeria/PaineisView.tsx) e pelos blocos montados (components/ticketeria/GraficoDoPainel.tsx).

import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { formatarValorCurto } from "@/lib/valor";
import type { Formato } from "@/lib/ticketeria/paineis-calculo";

const COMPACTO = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export const formatar = (v: number, f: Formato) => (f === "moeda" ? formatarMoeda(v).replace(/,00$/, "") : f === "porcento" ? `${v.toLocaleString("pt-BR")}%` : v.toLocaleString("pt-BR"));

export const formatarCurto = (v: number, f: Formato) =>
  f === "moeda" ? formatarValorCurto(v / 100) : f === "porcento" ? `${v.toLocaleString("pt-BR")}%` : Math.abs(v) >= 1_000_000 ? COMPACTO.format(v) : v.toLocaleString("pt-BR");

// Os números grandes dos painéis: exatos enquanto cabem (até R$ 99.999,99 e 999.999 unidades), abreviados daí em diante ("R$ 1,5 mi"),
// com o valor exato no `title`.
export const formatarGrande = (v: number, f: Formato) => (f === "moeda" ? (Math.abs(v) >= 10_000_000 ? formatarValorCurto(v / 100) : formatar(v, f)) : formatarCurto(v, f));
