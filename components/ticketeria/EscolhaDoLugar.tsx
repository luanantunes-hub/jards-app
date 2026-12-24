"use client";

import { useState } from "react";
import { Grupo, SOLTO } from "@/components/ticketeria/PecasDoToque";

/** Quantos lugares aparecem de uma vez. */
const A_VISTA = 6;
/** Onde vai ser: os lugares da casa nos botões e, no fim da mesma linha, o novo. O escolhido está sempre à vista. */
export function EscolhaDoLugar({ lugares, valor, desabilitado, aoEscolher, aoNovo }: { lugares: readonly { id: string; nome: string }[]; valor: string | undefined; desabilitado?: boolean; aoEscolher: (id: string) => void; aoNovo: () => void }) {
  const [todos, setTodos] = useState(false), vista = todos || lugares.length <= A_VISTA + 1 ? lugares : lugares.filter((l, i) => i < A_VISTA || l.id === valor), escondidos = lugares.length - vista.length;
  return (
    <Grupo rotulo="Lugar" opcoes={vista.map(l => ({ v: l.id, r: l.nome }))} valor={valor} desabilitado={desabilitado} aoEscolher={aoEscolher}>
      {escondidos > 0 && <button type="button" onClick={() => setTodos(true)} className={SOLTO}>Ver mais {escondidos}</button>}
      <button type="button" disabled={desabilitado} onClick={aoNovo} className={SOLTO}>Novo lugar</button>
    </Grupo>
  );
}
