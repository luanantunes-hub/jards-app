import { redirect } from "next/navigation";

// Os Espaços viraram uma tela da Programação (o chat leva até eles): o endereço antigo continua valendo.
export default function LocaisPage() {
  redirect("/ingressos/eventos?v=espacos");
}
