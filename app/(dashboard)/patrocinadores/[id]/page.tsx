"use client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft, ArrowLeftRight, Globe, Mail,
  Phone, ExternalLink, Coins,
  ChevronUp, ChevronDown, UserPlus, X, Pencil, ThumbsUp, ThumbsDown, Copy, Check,
  Upload, FileText, Trash2, Newspaper, RefreshCw,
  MoreHorizontal, Building2, BriefcaseBusiness, FilePenLine, ArrowUpRight, CircleHelp, TriangleAlert, Clock,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DetailNotFound } from "@/components/ui/DetailPagePrimitives";
import { useCreditos } from "@/contexts/CreditosContext";
import type { Empresa, Responsavel, Edital, Tipologia, InvestimentoTrimestre, StatusCaptacao, ContatoSugestao } from "@/lib/supabase/types";
import { CompanyLogo } from "@/components/CompanyLogo";
import { NovaCaptacaoModal } from "@/components/modals/NovaCaptacaoModal";
import { contatosSugeridosDoPatrocinador } from "@/lib/contatos-sugeridos";
import { NovaInscricaoModal } from "@/components/modals/NovaInscricaoModal";
import { NovoProspectModal } from "@/components/modals/NovoProspectModal";
import { ContatoExportadoModal } from "@/components/modals/ContatoExportadoModal";
import { AdicionarSiteProjetoModal } from "@/components/modals/AdicionarSiteProjetoModal";
import { SugerirContribuicaoModal } from "@/components/modals/SugerirContribuicaoModal";
import { ComentarioFeed } from "@/components/community/ComentarioFeed";
import { EditalVotoCard } from "@/components/community/EditalVotoCard";
import { AcessoContatosModal, type AcessoContatosModalVariant } from "@/components/modals/AcessoContatosModal";
import { useDeleteConfirm } from "@/contexts/DeleteConfirmContext";
import { useEtiquetas } from "@/contexts/EtiquetasContext";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import StatusBadge from "@/components/ui/StatusBadge";
import { formatarValorCompleto, formatarValorCurto } from "@/lib/valor";
import { ProjetoCategoriaIlustracao, categoriaDoProjeto } from "@/components/ui/ProjetoCategoriaIlustracao";

type RelatorioSustentabilidade = {
  id: string;
  empresa_id: string;
  nome: string;
  storage_path: string;
  url: string;
  tamanho_bytes: number | null;
  tipo_arquivo: string | null;
  uploaded_by: string;
  created_at: string;
  updated_at?: string;
};

type CaptacaoItem = {
  id: string;
  titulo: string | null;
  status: StatusCaptacao;
  valor_solicitado: number | null;
  lei: "rouanet" | "esporte" | "audiovisual" | "outros" | null;
  empresa_crm_id: string | null;
  projeto: { nome: string } | null;
};

type EditaiUserItem = {
  id: string;
  status: string;
  projeto: { nome: string } | null;
};

type NewsItem = {
  id: string;
  titulo: string;
  resumo: string | null;
  url_original: string;
  nome_veiculo: string | null;
  imagem_url: string | null;
  publicado_em: string | null;
  capturado_em: string;
  relevancia: number;
};

const LEI_LABEL: Record<string, string> = {
  rouanet: "Rouanet", esporte: "Esporte", audiovisual: "Audiovisual", outros: "Patrocínio direto",
};

function normalizeSector(value: string) {
  return value.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function sectorPlaceholder(setor: string | null | undefined) {
  const value = normalizeSector(setor ?? "");
  if (value.includes("agro")) return "/placeholders/setores/agro.png";
  if (value.includes("aliment") || value.includes("bebida")) return "/placeholders/setores/alimenticio.png";
  if (value.includes("automot")) return "/placeholders/setores/automotivo.jpeg";
  if (value.includes("aviacao") || value.includes("aereo") || value.includes("aeronaut")) return "/placeholders/setores/aviacao.jpeg";
  if (value.includes("educ")) return "/placeholders/setores/educacao.jpeg";
  if (value.includes("eletron") || value.includes("tecnologia")) return "/placeholders/setores/eletronicos.jpeg";
  if (value.includes("embalag")) return "/placeholders/setores/embalagens.png";
  if (value.includes("industria")) return "/placeholders/setores/industria.jpeg";
  if (value.includes("financ")) return "/placeholders/setores/financeiro.jpeg";
  if (value.includes("varejo")) return "/placeholders/setores/varejo.jpeg";
  if (value.includes("saude")) return "/placeholders/setores/saude.jpeg";
  if (value.includes("energia")) return "/placeholders/setores/energia.jpeg";
  if (value.includes("logist")) return "/placeholders/setores/logistica.jpeg";
  if (value.includes("engenharia")) return "/placeholders/setores/engenharia.jpeg";
  if (value.includes("servico")) return "/placeholders/setores/servicos.jpeg";
  if (value.includes("equipamento")) return "/placeholders/setores/equipamentos.jpeg";
  if (value.includes("mineracao")) return "/placeholders/setores/mineracao.jpeg";
  if (value.includes("seguro")) return "/placeholders/setores/seguros.jpeg";
  if (value.includes("petroleo")) return "/placeholders/setores/petroleo.jpeg";
  if (value.includes("maritimo")) return "/placeholders/setores/maritimo.jpeg";
  if (value.includes("textil")) return "/placeholders/setores/textil.jpeg";
  if (value.includes("juridico")) return "/placeholders/setores/juridico.jpeg";
  if (value === "gas") return "/placeholders/setores/gas.jpeg";
  if (value.includes("infraestrutura")) return "/placeholders/setores/infraestrutura.jpeg";
  if (value.includes("midia") || value.includes("entretenimento")) return "/placeholders/setores/midia.jpeg";
  if (value.includes("saneamento")) return "/placeholders/setores/saneamento.jpeg";
  if (value.includes("papel") || value.includes("celulose")) return "/placeholders/setores/papel-celulose.jpeg";
  return null;
}

const STATUS_CAP: Record<StatusCaptacao, { label: string; bg: string; text: string }> = {
  prospeccao:       { label: "Prospecção",  bg: "rgba(13,13,13,.07)", text: "rgba(13,13,13,.40)" },
  primeiro_contato: { label: "1º Contato",  bg: "#fff",          text: "#7259B5" },
  proposta_enviada: { label: "Proposta",    bg: "#fff",          text: "#2D72B0" },
  em_negociacao:    { label: "Negociação",  bg: "#fff",          text: "#B07A14" },
  aprovado:         { label: "Aprovado",    bg: "#fff",          text: "#2E8932" },
  recusado:         { label: "Recusado",    bg: "#fff",          text: "#D94E4E" },
  renovacao:        { label: "Renovação",   bg: "#fff",          text: "#2D72B0" },
};

const STATUS_EDITAL: Record<string, { label: string; bg: string; text: string }> = {
  interesse:  { label: "Interesse",   bg: "rgba(13,13,13,.07)", text: "rgba(13,13,13,.40)" },
  inscrito:   { label: "Inscrito",    bg: "#fff",          text: "#2D72B0" },
  em_analise: { label: "Em análise",  bg: "#fff",          text: "#B07A14" },
  aprovado:   { label: "Aprovado",    bg: "#fff",          text: "#2E8932" },
  reprovado:  { label: "Reprovado",   bg: "#fff",          text: "#D94E4E" },
};

const TIPO_LABELS: (keyof Tipologia)[] = [
  "musica", "audiovisual", "artes_cenicas", "artes_visuais",
  "artes_integradas", "humanidades", "patrimonio_cultural",
  "impacto", "visibilidade", "institucional",
];
const TIPO_PT: Record<string, string> = {
  musica: "Música", audiovisual: "Audiovisual", artes_cenicas: "Artes Cênicas",
  artes_visuais: "Artes Visuais", artes_integradas: "Artes Integradas",
  humanidades: "Humanidades", patrimonio_cultural: "Patrimônio Cultural",
  impacto: "Impacto", visibilidade: "Visibilidade", institucional: "Institucional",
};

const INV_LABELS = ["2020","2021","2022","2023","2024","2025"];

function colorFrom(nome: string) {
  const p = ["#2E8932","#7259B5","#D94E4E","#B07A14","#2D72B0","#1A8B7A","#2E8932","#7259B5","#D94E4E","#B07A14"];
  let h = 0;
  for (const c of nome) h = c.charCodeAt(0) + ((h << 5) - h);
  return p[Math.abs(h) % p.length];
}

function fmtDate(d: string | null) {
  if (!d) return "—";
  const [y, m, day] = d.split("T")[0].split("-");
  return `${day}/${m}/${y.slice(2)}`;
}

function maskName(nome: string) {
  return nome.split(" ").map((w, i) => {
    if (w.length <= 1) return w;
    const keep = i === 0 ? 2 : 1;
    return w.slice(0, keep) + "*".repeat(Math.min(w.length - keep, 5));
  }).join(" ");
}

function diasRestantes(d: string | null) {
  if (!d) return null;
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const dt   = new Date(d + "T00:00:00");
  return Math.ceil((dt.getTime() - hoje.getTime()) / 86_400_000);
}

// ─── Sub-components ────────────────────────────────────────────────────────────

const MESES = [
  { key: "janeiro",   label: "Jan", q: 1 },
  { key: "fevereiro", label: "Fev", q: 1 },
  { key: "marco",     label: "Mar", q: 1 },
  { key: "abril",     label: "Abr", q: 2 },
  { key: "maio",      label: "Mai", q: 2 },
  { key: "junho",     label: "Jun", q: 2 },
  { key: "julho",     label: "Jul", q: 3 },
  { key: "agosto",    label: "Ago", q: 3 },
  { key: "setembro",  label: "Set", q: 3 },
  { key: "outubro",   label: "Out", q: 4 },
  { key: "novembro",  label: "Nov", q: 4 },
  { key: "dezembro",  label: "Dez", q: 4 },
] as const;

const TRIM_TABS = ["trimestral", "sustentabilidade", "projetos"] as const;
const TRIM_LABELS: Record<string, string> = {
  trimestral: "Investimento Trimestral",
  sustentabilidade: "Relatório de Sustentabilidade",
  projetos: "Projetos Patrocinados",
};

const TRIM_NAMES = ["Primeiro Trimestre", "Segundo Trimestre", "Terceiro Trimestre", "Quarto Trimestre"];

function TrimestralChart({ data }: { data: InvestimentoTrimestre }) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const quarters  = [data.t1, data.t2, data.t3, data.t4];
  const total     = quarters.reduce((s, v) => s + (v || 0), 0);
  const avg       = total / 4;
  const monthVals = MESES.map((m) => (data[m.key] as number) || 0);
  const maxM      = Math.max(...monthVals, 1);
  const qData = quarters.map((v, i) => ({
    name: TRIM_NAMES[i],
    value: v || 0,
    pct: total > 0 ? Math.round(((v || 0) / total) * 100) : 0,
    positive: (v || 0) >= avg,
  }));

  const cells = [0, 1, 2].flatMap((row) =>
    [0, 1, 2, 3].map((col) => {
      const idx   = col * 3 + row;
      const m     = MESES[idx];
      const v     = monthVals[idx];
      const alpha = maxM > 0 ? v / maxM : 0;
      const bg    = alpha > 0
        ? "rgba(13,13,13," + (0.06 + alpha * 0.22).toFixed(2) + ")"
        : "rgba(13,13,13,.04)";
      return { key: String(row) + "-" + String(col), label: m.label, v, bg };
    })
  );

  return (
    <div className="space-y-6">
      {/* Quarter summary — name + big number + trend arrow */}
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        {qData.map((q, i) => (
          <div key={i}>
            <p className="text-[0.625rem] font-medium text-black/30 mb-2">{q.name}</p>
            <div className="flex items-center gap-1 mt-1">
              <span className="text-[1.25rem] font-light text-black/75 leading-none tracking-tight">
                {q.value > 0 ? `${q.pct}%` : "—"}
              </span>
              {q.value > 0 && (
                <span className="text-[0.875rem] leading-none font-light text-black/40">
                  {q.positive ? "↑" : "↓"}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Pure heatmap — no labels inside; hover reveals month + value */}
      <div className="grid grid-cols-4 gap-1">
        {cells.map((cell) => {
          const isHovered = hoveredKey === cell.key;
          const isDimmed  = hoveredKey !== null && !isHovered;
          return (
            <div
              key={cell.key}
              className="aspect-[4/3] rounded flex flex-col items-center justify-center cursor-default"
              style={{
                background: cell.bg,
                opacity: isDimmed ? 0.15 : 1,
                transition: "opacity 0.12s ease",
              }}
              onMouseEnter={() => setHoveredKey(cell.key)}
              onMouseLeave={() => setHoveredKey(null)}
            >
              {isHovered ? (
                <div className="text-center px-1">
                  <p className="text-[0.6875rem] font-medium text-black/40 leading-none mb-1">{cell.label}</p>
                  <p className="text-[0.875rem] font-semibold text-black/70 leading-none tabular-nums">
                    {cell.v > 0 ? formatarValorCurto(cell.v) : "—"}
                  </p>
                </div>
              ) : (
                <span className="text-[0.75rem] font-medium text-black/30 leading-none">{cell.label}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function LineChartLei({ rows }: { rows: { ano: number; valor: number }[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const totals  = INV_LABELS.map((lbl) => rows.find((r) => r.ano === Number(lbl))?.valor || 0);
  const labels  = INV_LABELS;
  const max     = Math.max(...totals, 1);
  const nonZero = totals.filter((v) => v > 0);
  const minVal  = nonZero.length > 0 ? Math.min(...nonZero) : 0;
  const total   = totals.reduce((s, v) => s + v, 0);
  const lastIdx = totals.length - 1;
  const valLast = totals[lastIdx] ?? 0;
  const valPrev = lastIdx > 0 ? totals[lastIdx - 1] : 0;
  const diffPct = lastIdx > 0 && valPrev > 0 ? ((valLast - valPrev) / valPrev) * 100 : 0;

  const W = 600, H = 200;
  const PAD = { top: 20, right: 25, bottom: 26, left: 25 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const yMin   = minVal > 0 ? minVal * 0.78 : 0;
  const yMax   = max * 1.08;
  const yRange = yMax - yMin || 1;
  const denom  = Math.max(totals.length - 1, 1);

  const pts = totals.map((v, i) => ({
    x: PAD.left + (i / denom) * plotW,
    y: PAD.top + plotH - ((Math.max(v, yMin) - yMin) / yRange) * plotH,
    v,
    lbl: labels[i],
  }));

  const pathD = pts.reduce((d, pt, i) => {
    if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    const prev = pts[i - 1];
    const cx   = ((prev.x + pt.x) / 2).toFixed(1);
    return d + ` C ${cx} ${prev.y.toFixed(1)} ${cx} ${pt.y.toFixed(1)} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }, "");

  const bottom = (PAD.top + plotH).toFixed(1);
  const areaD  = pts.length > 1 ? pathD + ` L ${pts[pts.length - 1].x.toFixed(1)} ${bottom} L ${pts[0].x.toFixed(1)} ${bottom} Z` : "";

  const TICKS  = 4;
  const yTicks = Array.from({ length: TICKS + 1 }, (_, i) => yMin + (i / TICKS) * yRange);

  const TW = 72, TH = 28, TR = 3;

  return (
    <div>
      <div className="flex items-center justify-between px-5 pt-5 pb-2">
        <p className="text-[0.625rem] font-medium uppercase tracking-[.08em] text-black/45">Investimento Anual</p>
        {total > 0 && diffPct !== 0 && (
          <span className="flex items-center gap-1 text-[0.625rem] font-medium tabular-nums text-black/55">
            <span aria-hidden="true" className="text-black/40">{diffPct >= 0 ? "↑" : "↓"}</span>
            {diffPct >= 0 ? "+" : ""}{diffPct.toFixed(2).replace(".", ",")}%
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full block" onMouseLeave={() => setHoveredIdx(null)}>
        <defs>
          <linearGradient id="lgAreaInvLei" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%"   stopColor="#282525" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#282525" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {yTicks.map((val, i) => {
          if (i === 0) return null;
          const y = PAD.top + plotH - ((val - yMin) / yRange) * plotH;
          return (
            <text
              key={i}
              x="10" y={(y - 3).toFixed(1)}
              textAnchor="start" fontSize="5" fill="rgba(13,13,13,0.25)"
              fontFamily="system-ui, sans-serif"
            >
              {formatarValorCurto(val)}
            </text>
          );
        })}
        <path d={areaD} fill="url(#lgAreaInvLei)" />
        <path d={pathD} fill="none" stroke="#282525" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((pt, i) => pt.v > 0 && (
          <circle
            key={i}
            cx={pt.x.toFixed(1)} cy={pt.y.toFixed(1)}
            r={hoveredIdx === i ? "4.5" : "3"}
            fill={hoveredIdx === i ? "#282525" : "white"}
            stroke="#282525" strokeWidth="1.8"
            style={{ cursor: "pointer", transition: "r 0.1s, fill 0.1s" }}
          />
        ))}
        {pts.map((pt, i) => (
          <rect
            key={`hit-${i}`}
            x={(pt.x - 14).toFixed(1)} y={(pt.y - 14).toFixed(1)}
            width="28" height="28"
            fill="transparent"
            style={{ cursor: "pointer" }}
            onMouseEnter={() => setHoveredIdx(i)}
          />
        ))}
        {pts.map((pt, i) => (
          <text
            key={i} x={pt.x.toFixed(1)} y={(H - 4).toFixed(1)}
            textAnchor="middle" fontSize="5.5" fill="rgba(13,13,13,0.3)"
            fontFamily="system-ui, sans-serif" fontWeight="600"
          >
            {pt.lbl}
          </text>
        ))}
        {hoveredIdx !== null && (() => {
          const pt = pts[hoveredIdx];
          const tx = Math.min(Math.max(pt.x - TW / 2, 2), W - TW - 2);
          const ty = Math.max(pt.y - TH - 10, 2);
          return (
            <g pointerEvents="none">
              <rect x={tx} y={ty} width={TW} height={TH} rx={TR} fill="white" stroke="rgba(13,13,13,0.1)" strokeWidth="0.6" />
              <text
                x={(tx + TW / 2).toFixed(1)} y={(ty + 10).toFixed(1)}
                textAnchor="middle" fontSize="6" fill="rgba(13,13,13,0.35)"
                fontFamily="system-ui, sans-serif" letterSpacing="0.3"
              >
                {pt.lbl}
              </text>
              <text
                x={(tx + TW / 2).toFixed(1)} y={(ty + 21).toFixed(1)}
                textAnchor="middle" fontSize="8.5" fill="#282525"
                fontFamily="system-ui, sans-serif" fontWeight="600"
              >
                {formatarValorCurto(pt.v)}
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}

function TipologiaChart({ t }: { t: Tipologia }) {
  const values = TIPO_LABELS.map((k) => ({ key: k, v: (t[k] as number) || 0 }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 7);
  const max = Math.max(...values.map((x) => x.v), 1);
  return (
    <div className="space-y-2">
      {values.map(({ key, v }) => (
        <div key={key} className="flex items-center gap-2">
          <span className="text-[0.6875rem] text-black/50 font-medium w-32 flex-shrink-0">{TIPO_PT[key]}</span>
          <div className="flex-1 h-2 rounded-full bg-black/6 overflow-hidden">
            <div className="h-full rounded-full bg-[#282525]/70 transition-all" style={{ width: `${(v / max) * 100}%` }} />
          </div>
          <span className="text-[0.625rem] font-medium tabular-nums text-black/40 w-5 text-right">{v}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function PatrocinadorPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const leiParam = searchParams.get("lei");
  const isLeiView = leiParam === "esporte" || leiParam === "ancine" || leiParam === "saude";
  // Qual lei buscar pro gráfico de investimento anual — inclui "cultura" como padrão (aba sem
  // ?lei=), diferente de isLeiView (que só controla os blocos que ainda usam os campos legados
  // empresa.aporte_estimado/descricao, não migrados nesta rodada).
  const leiParaGrafico: "cultura" | "esporte" | "ancine" | "saude" = leiParam === "esporte" || leiParam === "ancine" || leiParam === "saude" ? leiParam : "cultura";
  const supabase = createClient();
  const organizationId = useOrganizationId();
  const { creditos, assinatura, loading: creditosLoading, desbloquearEmpresa } = useCreditos();
  const { confirmDelete } = useDeleteConfirm();
  const { etiquetas, etiquetasInscricao } = useEtiquetas();
  const etiquetasCaptacao = Object.fromEntries(etiquetas.map(etiqueta => [etiqueta.key, etiqueta]));
  const etiquetasEdital = Object.fromEntries(etiquetasInscricao.map(etiqueta => [etiqueta.key, etiqueta]));

  const [empresa, setEmpresa]             = useState<Empresa | null>(null);
  const [responsaveis, setResponsaveis]   = useState<Responsavel[]>([]);
  const [sugestoes, setSugestoes]         = useState<ContatoSugestao[]>([]);
  const [meusVotos, setMeusVotos]         = useState<Record<string, number>>({});
  const [meusVotosAdm, setMeusVotosAdm]   = useState<Record<string, number>>({});
  const [editais, setEditais]             = useState<Edital[]>([]);
  const [captacoes, setCaptacoes]         = useState<CaptacaoItem[]>([]);
  const [editaisUser, setEditaisUser]     = useState<EditaiUserItem[]>([]);
  const [empresaCrmId, setEmpresaCrmId]   = useState<string | null>(null);
  const [tipologia, setTipologia]         = useState<Tipologia | null>(null);
  const [trimestral, setTrimestral]       = useState<InvestimentoTrimestre | null>(null);
  const [investimentosLei, setInvestimentosLei] = useState<{ ano: number; valor: number }[]>([]);
  const [carteiraLei, setCarteiraLei]     = useState<{ descricao: string | null } | null>(null);
  const [projetosIncentivo, setProjetosIncentivo] = useState<{ id: string; nome: string; lei: string; site_url: string | null; vinculoId: string; valor: number | null; dataCaptacao: string | null }[]>([]);
  const [sitesUsuario, setSitesUsuario] = useState<Record<string, string>>({});
  const [projetoSiteModal, setProjetoSiteModal] = useState<{ id: string; nome: string } | null>(null);
  const anoRecenteLei = investimentosLei.length > 0 ? Math.max(...investimentosLei.map((r) => r.ano)) : null;
  const valorRecenteLei = anoRecenteLei != null ? investimentosLei.find((r) => r.ano === anoRecenteLei)?.valor ?? null : null;
  const investimentosLeiRecentes = investimentosLei.filter((r) => r.ano >= 2020);
  // leiParaGrafico já resolve null (aba Cultura não passa ?lei=) pra "cultura" — usar leiParam
  // puro aqui fazia a aba nunca aparecer vindo da Cultura, o caminho mais comum.
  const temProjetosEstruturados = leiParaGrafico === "esporte" || leiParaGrafico === "ancine" || leiParaGrafico === "saude" || leiParaGrafico === "cultura";
  const [trimTab, setTrimTab] = useState<"trimestral" | "sustentabilidade" | "projetos">(() =>
    temProjetosEstruturados ? "projetos" : isLeiView ? "sustentabilidade" : "trimestral"
  );
  const effectiveTrimTab = trimTab;
  const [desbloqueado, setDesbloqueado]   = useState(false);
  const [loading, setLoading]             = useState(true);
  const [unlocking, setUnlocking]         = useState(false);
  const [showCaptacaoModal, setShowCaptacaoModal] = useState(false);
  const [showInscricaoModal, setShowInscricaoModal] = useState(false);
  const [showProspectModal, setShowProspectModal] = useState(false);
  const [inscricaoEdital, setInscricaoEdital] = useState<Edital | null>(null);
  const [menuAcoesAberto, setMenuAcoesAberto] = useState(false);
  const menuAcoesRef = useRef<HTMLDivElement>(null);
  const [showReportarErro, setShowReportarErro] = useState(false);
  const [showSugerirForm, setShowSugerirForm] = useState(false);
  const [exportandoContatoId, setExportandoContatoId] = useState<string | null>(null);
  const [contatoExportado, setContatoExportado] = useState<{ id: string; nome: string; empresaNome?: string } | null>(null);
  const [erroExportar, setErroExportar] = useState<string | null>(null);
  const [sugerirForm, setSugerirForm] = useState({ nome: "", cargo: "", email: "", linkedin: "" });
  const [sugerirSaving, setSugerirSaving] = useState(false);
  const [responsaveisTab, setResponsaveisTab] = useState<"responsaveis" | "experiencias">("responsaveis");
  const [showExperienciaModal, setShowExperienciaModal] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [relatorios, setRelatorios]   = useState<RelatorioSustentabilidade[]>([]);
  const [uploadingRel, setUploadingRel] = useState(false);
  const [replacingRelId, setReplacingRelId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [acessoContatosModal, setAcessoContatosModal] = useState<AcessoContatosModalVariant | null>(null);
  const [newsItems, setNewsItems] = useState<NewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsRefreshing, setNewsRefreshing] = useState(false);
  const [newsStatus, setNewsStatus] = useState<string>("never");
  const [newsLastSearch, setNewsLastSearch] = useState<string | null>(null);

  const loadNoticias = useCallback(async (refresh = false) => {
    if (refresh) setNewsRefreshing(true);
    else setNewsLoading(true);
    try {
      const response = await fetch(`/api/patrocinadores/${id}/noticias`, { cache: "no-store" });
      const data = await response.json();
      if (Array.isArray(data.items)) setNewsItems(data.items as NewsItem[]);
      setNewsStatus(data.status ?? "never");
      setNewsLastSearch(data.lastSearchAt ?? null);
      if (data.needsRefresh || refresh) {
        const refreshResponse = await fetch(`/api/patrocinadores/${id}/noticias`, { method: "POST" });
        const refreshed = await refreshResponse.json();
        if (Array.isArray(refreshed.items)) setNewsItems(refreshed.items as NewsItem[]);
        setNewsStatus(refreshed.status ?? data.status ?? "never");
        setNewsLastSearch(refreshed.lastSearchAt ?? data.lastSearchAt ?? null);
      }
    } finally {
      setNewsLoading(false);
      setNewsRefreshing(false);
    }
  }, [id]);

  async function handleUploadRelatorio(file: File, replacing?: RelatorioSustentabilidade) {
    if (file.size > 50 * 1024 * 1024) { setReportError("O arquivo deve ter no máximo 50 MB."); return; }
    setReportError(null);
    if (replacing) setReplacingRelId(replacing.id);
    else setUploadingRel(true);
    try {
      const form = new FormData();
      form.append("file", file);
      if (replacing) form.append("reportId", replacing.id);
      const response = await fetch(`/api/patrocinadores/${id}/relatorios`, { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Não foi possível salvar o relatório");
      setRelatorios((data.items ?? []) as RelatorioSustentabilidade[]);
    } catch (error) {
      setReportError(error instanceof Error ? error.message : "Não foi possível salvar o relatório");
    } finally {
      setUploadingRel(false);
      setReplacingRelId(null);
    }
  }

  function handleDeleteRelatorio(rel: RelatorioSustentabilidade) {
    confirmDelete({
      title: "Excluir relatório de sustentabilidade?",
      description: "O documento será removido permanentemente. Para manter o relatório, use Abrir ou Trocar.",
      onConfirm: async () => {
        setReportError(null);
        const response = await fetch(`/api/patrocinadores/${id}/relatorios?reportId=${encodeURIComponent(rel.id)}`, { method: "DELETE" });
        const data = await response.json();
        if (!response.ok) { setReportError(data.error ?? "Não foi possível remover o relatório"); return; }
        setRelatorios((data.items ?? []) as RelatorioSustentabilidade[]);
      },
    });
  }

  async function handleCopyEmail(email: string) {
    await navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    window.setTimeout(() => setCopiedEmail(current => current === email ? null : current), 1400);
  }

  const reloadActivity = useCallback(async () => {
    const { data: capData } = await (supabase as any)
      .from("captacoes")
      .select("id, titulo, status, valor_solicitado, lei, empresa_crm_id, projeto:projetos_crm!projeto_id(nome)")
      .eq("empresa_id", id)
      .order("created_at", { ascending: false });
    const caps = (capData ?? []) as unknown as CaptacaoItem[];
    setCaptacoes(caps);
    const newCrmId = caps.find((c: CaptacaoItem) => c.empresa_crm_id)?.empresa_crm_id ?? null;
    if (newCrmId) setEmpresaCrmId(newCrmId);
    const { data: euData } = await (supabase as any)
      .from("editais_user")
      .select("id, status, projeto:projetos_crm!projeto_id(nome)")
      .eq("empresa_id", id)
      .order("created_at", { ascending: false });
    setEditaisUser(euData ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchSugestoes = useCallback(async () => {
    const { data } = await (supabase as any)
      .from("contatos_sugestoes")
      .select("*")
      .eq("empresa_id", id)
      .in("status", ["pendente", "aprovado"])
      .order("votos_positivos", { ascending: false });
    setSugestoes((data as ContatoSugestao[]) ?? []);
    const ids = ((data as ContatoSugestao[]) ?? []).map(s => s.id);
    if (ids.length > 0) {
      const { data: votos } = await (supabase as any)
        .from("contato_sugestao_votos")
        .select("sugestao_id, valor")
        .in("sugestao_id", ids);
      const map: Record<string, number> = {};
      (votos ?? []).forEach((v: any) => { map[v.sugestao_id] = v.valor; });
      setMeusVotos(map);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    async function fetchAll() {
      setLoading(true);
      const [empRes, respRes, editRes, capRes, tipoRes, trimRes, desbRes, invLeiRes, carteiraLeiRes, projetosIncentivoRes] = await Promise.all([
        supabase.from("empresas").select("*").eq("id", id).single(),
        (supabase as any).rpc("fn_responsaveis_empresa", { p_empresa_id: id }),
        supabase.from("editais").select("*").eq("empresa_id", id).order("data_fechamento", { ascending: false }),
        supabase.from("captacoes").select("id, titulo, status, valor_solicitado, lei, empresa_crm_id, projeto:projetos_crm!projeto_id(nome)").eq("empresa_id", id).order("created_at", { ascending: false }),
        supabase.from("tipologias").select("*").eq("empresa_pub_id", id).maybeSingle(),
        supabase.from("investimentos_trimestres").select("*").eq("empresa_pub_id", id).maybeSingle(),
        supabase.from("desbloqueios").select("id").eq("empresa_pub_id", id).maybeSingle(),
        supabase.from("investimentos_por_lei").select("ano, valor").eq("empresa_id", id).eq("lei", leiParaGrafico),
        supabase.from("carteiras_por_lei").select("descricao").eq("empresa_id", id).eq("lei", leiParam ?? "__none__").maybeSingle(),
        (supabase as any).from("projeto_incentivo_patrocinios").select("id, valor, data_captacao, projeto:projetos_incentivo(id, nome, lei, codigo, site_url)").eq("empresa_id", id),
      ]);
      setEmpresa(empRes.data);
      const resp = respRes.data ?? [];
      setResponsaveis(resp);
      fetchVotosAdm(resp.map((r: Responsavel) => r.id));
      setEditais(editRes.data ?? []);
      const caps = (capRes.data ?? []) as unknown as CaptacaoItem[];
      setCaptacoes(caps);
      const crmId = caps.find(c => c.empresa_crm_id)?.empresa_crm_id ?? null;
      setEmpresaCrmId(crmId);
      const { data: euData } = await (supabase as any)
        .from("editais_user")
        .select("id, status, projeto:projetos_crm!projeto_id(nome)")
        .eq("empresa_id", id)
        .order("created_at", { ascending: false });
      setEditaisUser(euData ?? []);
      setTipologia(tipoRes.data);
      setTrimestral(trimRes.data);
      setInvestimentosLei((invLeiRes.data ?? []) as { ano: number; valor: number }[]);
      setCarteiraLei(carteiraLeiRes.data as { descricao: string | null } | null);
      const ANO_MINIMO_PROJETOS = 2022;
      type ProjetoRow = { id: string; nome: string; lei: string; codigo: string; site_url: string | null };
      const anoDoProjeto = (lei: string, codigo: string): number | null => {
        if (lei === "ancine") {
          const m = codigo.match(/SALIC (\d{2})/);
          if (!m) return null;
          const yy = Number(m[1]);
          return (yy > 50 ? 1900 : 2000) + yy;
        }
        if (lei === "saude") {
          const m = codigo.match(/\/(\d{4})/);
          if (m) return Number(m[1]);
          const digitos = codigo.replace(/\D/g, "");
          return digitos.length === 17 ? Number(digitos.slice(11, 15)) : null;
        }
        const yy = codigo.replace(/\D/g, "").slice(0, 2);
        return yy ? 2000 + Number(yy) : null;
      };
      const projetosData = ((projetosIncentivoRes.data ?? []) as unknown as { id: string; valor: number | null; data_captacao: string | null; projeto: ProjetoRow | null }[])
        .filter((r): r is { id: string; valor: number | null; data_captacao: string | null; projeto: ProjetoRow } => !!r.projeto && r.projeto.lei === leiParaGrafico)
        .filter((r) => { const ano = anoDoProjeto(r.projeto.lei, r.projeto.codigo); return ano === null || ano >= ANO_MINIMO_PROJETOS; })
        .map(r => ({ id: r.projeto.id, nome: r.projeto.nome, lei: r.projeto.lei, site_url: r.projeto.site_url, vinculoId: r.id, valor: r.valor, dataCaptacao: r.data_captacao }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      setProjetosIncentivo(projetosData);
      const idsSemSite = projetosData.filter((pr) => !pr.site_url).map((pr) => pr.id);
      if (idsSemSite.length > 0 && organizationId) {
        const { data: sitesData } = await (supabase as any)
          .from("projeto_incentivo_sites_usuario")
          .select("projeto_id, url")
          .eq("organization_id", organizationId)
          .in("projeto_id", idsSemSite);
        setSitesUsuario(Object.fromEntries(((sitesData ?? []) as { projeto_id: string; url: string }[]).map((r) => [r.projeto_id, r.url])));
      } else {
        setSitesUsuario({});
      }
      setDesbloqueado(!!desbRes.data);
      setLoading(false);
    }
    async function fetchRelatorios() {
      const response = await fetch(`/api/patrocinadores/${id}/relatorios`, { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      setRelatorios((data.items ?? []) as RelatorioSustentabilidade[]);
    }
    fetchAll();
    fetchRelatorios();
    fetchSugestoes();
    void loadNoticias();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, leiParam, loadNoticias]);

  useEffect(() => {
    if (!menuAcoesAberto) return;
    function onClickFora(ev: MouseEvent) {
      if (menuAcoesRef.current && !menuAcoesRef.current.contains(ev.target as Node)) setMenuAcoesAberto(false);
    }
    document.addEventListener("mousedown", onClickFora);
    return () => document.removeEventListener("mousedown", onClickFora);
  }, [menuAcoesAberto]);

  async function handleVoto(sugestaoId: string, valor: 1 | -1) {
    await (supabase as any).rpc("fn_votar_sugestao_contato", {
      p_sugestao_id: sugestaoId,
      p_valor: valor,
    });
    fetchSugestoes();
  }

  async function fetchVotosAdm(ids: string[]) {
    if (ids.length === 0) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data } = await (supabase as any)
      .from("responsavel_votos")
      .select("responsavel_id, valor")
      .in("responsavel_id", ids)
      .eq("user_id", user.id);
    const map: Record<string, number> = {};
    (data ?? []).forEach((v: any) => { map[v.responsavel_id] = v.valor; });
    setMeusVotosAdm(map);
  }

  async function handleVotoAdm(responsavelId: string, valor: 1 | -1) {
    await (supabase as any).rpc("fn_votar_responsavel", {
      p_responsavel_id: responsavelId,
      p_valor: valor,
    });
    // Atualiza contagem local otimisticamente
    setResponsaveis(prev => prev.map(r => {
      if (r.id !== responsavelId) return r;
      const meu = meusVotosAdm[responsavelId] ?? 0;
      if (meu === valor) {
        return { ...r, votos_positivos: valor === 1 ? Math.max(0, r.votos_positivos - 1) : r.votos_positivos, votos_negativos: valor === -1 ? Math.max(0, r.votos_negativos - 1) : r.votos_negativos };
      } else if (meu !== 0) {
        return { ...r, votos_positivos: valor === 1 ? r.votos_positivos + 1 : Math.max(0, r.votos_positivos - 1), votos_negativos: valor === -1 ? r.votos_negativos + 1 : Math.max(0, r.votos_negativos - 1) };
      } else {
        return { ...r, votos_positivos: valor === 1 ? r.votos_positivos + 1 : r.votos_positivos, votos_negativos: valor === -1 ? r.votos_negativos + 1 : r.votos_negativos };
      }
    }));
    setMeusVotosAdm(prev => {
      const atual = prev[responsavelId] ?? 0;
      if (atual === valor) { const next = { ...prev }; delete next[responsavelId]; return next; }
      return { ...prev, [responsavelId]: valor };
    });
  }

  async function handleExportarContato(row: { id: string; nome: string; email: string | null; linkedin_url: string | null; cargo: string | null }) {
    setErroExportar(null);
    setExportandoContatoId(row.id);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setErroExportar("Usuário não autenticado."); setExportandoContatoId(null); return; }

    const nomeEmpresa = empresa?.nome?.trim();
    let empresaCrmIdFinal = empresaCrmId;
    if (!empresaCrmIdFinal && nomeEmpresa) {
      const { data: existente } = await (supabase as any)
        .from("empresas_crm")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("empresa_pub_id", id)
        .limit(1)
        .maybeSingle();
      if (existente?.id) {
        empresaCrmIdFinal = existente.id;
      } else {
        const { data: novaEmpresa, error: erroEmpresa } = await (supabase as any)
          .from("empresas_crm")
          .insert({ nome: nomeEmpresa, account_id: user.id, organization_id: organizationId, empresa_pub_id: id })
          .select("id")
          .single();
        if (erroEmpresa) { setErroExportar(erroEmpresa.message); setExportandoContatoId(null); return; }
        empresaCrmIdFinal = novaEmpresa?.id ?? null;
      }
    }

    const { data: novoContato, error } = await (supabase as any)
      .from("contatos")
      .insert({
        account_id: user.id,
        organization_id: organizationId,
        nome: row.nome,
        cargo: row.cargo || null,
        email: row.email || null,
        linkedin_url: row.linkedin_url || null,
        empresa_crm_id: empresaCrmIdFinal,
        origem: "jards",
      })
      .select("id")
      .single();

    setExportandoContatoId(null);
    if (error || !novoContato) { setErroExportar(error?.message ?? "Não foi possível salvar o contato."); return; }
    if (empresaCrmIdFinal && !empresaCrmId) setEmpresaCrmId(empresaCrmIdFinal);
    setContatoExportado({ id: novoContato.id, nome: row.nome, empresaNome: nomeEmpresa });
  }

  async function handleSugerir() {
    if (!sugerirForm.nome.trim()) return;
    setSugerirSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSugerirSaving(false); return; }
    await (supabase as any).from("contatos_sugestoes").insert({
      empresa_id: id,
      autor_id: user.id,
      nome: sugerirForm.nome.trim(),
      cargo: sugerirForm.cargo.trim() || null,
      email: sugerirForm.email.trim() || null,
      linkedin_url: sugerirForm.linkedin.trim() || null,
    });
    setSugerirSaving(false);
    setSugerirForm({ nome: "", cargo: "", email: "", linkedin: "" });
    setShowSugerirForm(false);
    fetchSugestoes();
  }

  async function handleVerContatos() {
    if (!assinatura?.ativa) {
      setAcessoContatosModal("sem_plano");
      return;
    }

    if ((creditos?.creditos_disponiveis ?? 0) <= 0) {
      setAcessoContatosModal("sem_creditos");
      return;
    }

    setUnlocking(true);

    // O banco cria o desbloqueio persistente e só cobra se ele ainda não existir.
    const sucesso = await desbloquearEmpresa(id);

    if (sucesso) {
      setDesbloqueado(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: liberados } = await (supabase as any).rpc("fn_responsaveis_empresa", { p_empresa_id: id });
      if (liberados) setResponsaveis(liberados);
    }

    setUnlocking(false);
  }

  if (loading) return <PageSkeleton />;
  if (!empresa) return <DetailNotFound title="Patrocinador não encontrado" backHref="/patrocinadores" backLabel="Patrocinadores" />;

  const trimestres = [
    { label: "T1", active: empresa.trimestre_1 },
    { label: "T2", active: empresa.trimestre_2 },
    { label: "T3", active: empresa.trimestre_3 },
    { label: "T4", active: empresa.trimestre_4 },
  ];

  // Only contacts are locked — charts and tables are always visible
  const mostraContatos = desbloqueado || !empresa.tem_detalhe;
  const capsAtivas     = captacoes.filter((c) => c.status !== "recusado");
  const reportCover = sectorPlaceholder(empresa.setor);

  return (
    <div className="w-full">
      {showProspectModal && (
        <NovoProspectModal
          onClose={() => setShowProspectModal(false)}
          onSaved={() => { setShowProspectModal(false); reloadActivity(); }}
          nomePreEmpresa={empresa?.nome}
          setorPreEmpresa={empresa?.setor ?? undefined}
          dominioPreEmpresa={empresa?.site ?? undefined}
          cidadePreEmpresa={empresa?.cidade ?? undefined}
          ufPreEmpresa={empresa?.estado ?? undefined}
          empresaPubId={id}
          empresaCrmId={empresaCrmId ?? undefined}
        />
      )}
      {projetoSiteModal && organizationId && (
        <AdicionarSiteProjetoModal
          projetoId={projetoSiteModal.id}
          projetoNome={projetoSiteModal.nome}
          organizationId={organizationId}
          siteAtual={sitesUsuario[projetoSiteModal.id] ?? null}
          onClose={() => setProjetoSiteModal(null)}
          onSaved={(url) => setSitesUsuario((prev) => {
            const next = { ...prev };
            if (url) next[projetoSiteModal.id] = url; else delete next[projetoSiteModal.id];
            return next;
          })}
        />
      )}
      {showCaptacaoModal && (
        <NovaCaptacaoModal
          nomePreEmpresa={empresa?.nome}
          sitePreEmpresa={empresa?.site ?? undefined}
          empresaPreId={empresaCrmId ?? undefined}
          empresaPubId={id}
          contatosSugeridos={contatosSugeridosDoPatrocinador(responsaveis, sugestoes, mostraContatos)}
          onClose={() => setShowCaptacaoModal(false)}
          onSaved={() => { setShowCaptacaoModal(false); reloadActivity(); }}
        />
      )}
      {showInscricaoModal && (
        <NovaInscricaoModal
          nomePreEmpresa={empresa?.nome}
          sitePreEmpresa={empresa?.site ?? undefined}
          empresaPreId={empresaCrmId ?? undefined}
          empresaPubId={id}
          dataAberturaPre={inscricaoEdital?.data_abertura ?? ""}
          dataFechamentoPre={inscricaoEdital?.data_fechamento ?? ""}
          onClose={() => { setShowInscricaoModal(false); setInscricaoEdital(null); }}
          onSaved={() => { setShowInscricaoModal(false); setInscricaoEdital(null); reloadActivity(); }}
        />
      )}
      {contatoExportado && (
        <ContatoExportadoModal
          contatoId={contatoExportado.id}
          nome={contatoExportado.nome}
          empresaNome={contatoExportado.empresaNome}
          onClose={() => setContatoExportado(null)}
        />
      )}
      {erroExportar && (
        <div className="fixed bottom-5 right-5 z-50 flex max-w-[20rem] items-start gap-2 rounded border border-[#D94E4E]/20 bg-white px-4 py-3 text-[0.75rem] font-medium text-[#D94E4E] elevacao-sombra-1">
          <span className="min-w-0 flex-1">{erroExportar}</span>
          <button type="button" onClick={() => setErroExportar(null)} aria-label="Fechar aviso" className="text-[#D94E4E]/60 hover:text-[#D94E4E]"><X size={13} /></button>
        </div>
      )}
      {showReportarErro && empresa && (
        <SugerirContribuicaoModal
          tabelaAlvo="responsaveis"
          registroAlvoId={responsaveis[0]?.id ?? ""}
          registroNome={empresa.nome}
          onClose={() => setShowReportarErro(false)}
        />
      )}
      {acessoContatosModal && (
        <AcessoContatosModal
          variant={acessoContatosModal}
          onClose={() => setAcessoContatosModal(null)}
          onPrimary={() => {
            const action = acessoContatosModal === "sem_creditos" ? "creditos" : "assinar";
            setAcessoContatosModal(null);
            router.push(`/meu-plano?acao=${action}`);
          }}
        />
      )}

      {/* ── Painel flutuante: Sugerir contato ── */}
      <>
        {showSugerirForm && (
          <div
            className="fixed inset-0 z-40"
            style={{ background: "rgba(13,13,13,.18)" }}
            onClick={() => setShowSugerirForm(false)}
          />
        )}
        <div
          className="fixed top-0 right-0 h-full w-80 z-50 flex flex-col bg-white border-l elevacao-2-lado"
          style={{
            transform: showSugerirForm ? "translateX(0)" : "translateX(100%)",
            transition: "transform 0.22s cubic-bezier(0.4,0,0.2,1)",
            borderLeft: "1px solid rgba(13,13,13,.08)",
          }}
        >
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "rgba(13,13,13,.07)" }}>
            <div>
              <p className="text-[0.8125rem] font-semibold text-[#282525]">Sugerir contato</p>
              <p className="text-[0.6875rem] text-black/35 mt-0.5">Responsável pelo patrocínio</p>
            </div>
            <button
              onClick={() => setShowSugerirForm(false)}
              className="w-7 h-7 flex items-center justify-center rounded text-black/30 hover:text-black/60 hover:bg-black/[.05] transition"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-3">
            <div>
              <label className="block text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-1.5">Nome completo *</label>
              <input
                value={sugerirForm.nome}
                onChange={e => setSugerirForm(f => ({ ...f, nome: e.target.value }))}
                placeholder="Nome completo"
                className="w-full px-3 py-2 text-[0.8125rem] border rounded focus:outline-none focus:ring-1 focus:ring-[#7259B5]/25 placeholder:text-black/25"
                style={{ borderColor: "rgba(13,13,13,.10)" }}
              />
            </div>
            <div>
              <label className="block text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-1.5">Cargo</label>
              <input
                value={sugerirForm.cargo}
                onChange={e => setSugerirForm(f => ({ ...f, cargo: e.target.value }))}
                placeholder="Cargo"
                className="w-full px-3 py-2 text-[0.8125rem] border rounded focus:outline-none focus:ring-1 focus:ring-[#7259B5]/25 placeholder:text-black/25"
                style={{ borderColor: "rgba(13,13,13,.10)" }}
              />
            </div>
            <div>
              <label className="block text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-1.5">E-mail</label>
              <input
                value={sugerirForm.email}
                onChange={e => setSugerirForm(f => ({ ...f, email: e.target.value }))}
                placeholder="E-mail"
                className="w-full px-3 py-2 text-[0.8125rem] border rounded focus:outline-none focus:ring-1 focus:ring-[#7259B5]/25 placeholder:text-black/25"
                style={{ borderColor: "rgba(13,13,13,.10)" }}
              />
            </div>
            <div>
              <label className="block text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-1.5">LinkedIn</label>
              <input
                value={sugerirForm.linkedin}
                onChange={e => setSugerirForm(f => ({ ...f, linkedin: e.target.value }))}
                placeholder="LinkedIn"
                className="w-full px-3 py-2 text-[0.8125rem] border rounded focus:outline-none focus:ring-1 focus:ring-[#7259B5]/25 placeholder:text-black/25"
                style={{ borderColor: "rgba(13,13,13,.10)" }}
              />
            </div>
          </div>
          <div className="px-5 py-4 border-t flex items-center justify-end gap-3" style={{ borderColor: "rgba(13,13,13,.07)" }}>
            <button
              onClick={() => setShowSugerirForm(false)}
              className="text-[0.75rem] font-medium text-black/35 hover:text-black/55 transition"
            >
              Cancelar
            </button>
            <button
              onClick={handleSugerir}
              disabled={sugerirSaving || !sugerirForm.nome.trim()}
              className="flex items-center gap-1.5 px-5 py-2 text-[0.75rem] font-semibold rounded transition disabled:opacity-40 hover:bg-black/[.04]"
              style={{ color: "#7259B5", border: "1px solid rgba(114,89,181,.25)", background: "white" }}
            >
              {sugerirSaving && <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
              Sugerir
            </button>
          </div>
        </div>
      </>

      {/* ── Hero header ── */}
      <div className="px-4 pt-6 pb-0 border-b md:px-8" style={{ borderColor: "rgba(13,13,13,.08)" }}>
        <Link href="/patrocinadores" className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-black/30 hover:text-[#282525] transition mb-5">
          <ArrowLeft size={12} /> Patrocinadores
        </Link>
        <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <CompanyLogo
              nome={empresa.nome}
              site={empresa.site}
              logo_url={empresa.logo_url}
              size={60}
              className="rounded border border-black/8 p-1 flex-shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <h1 className="min-w-0 break-words text-[1.75rem] font-bold leading-tight tracking-[-.025em] text-[#282525]">{empresa.nome}</h1>
                {empresa.site && (
                  <a
                    href={empresa.site.startsWith("http") ? empresa.site : `https://${empresa.site}`}
                    target="_blank" rel="noopener noreferrer"
                    className="text-black/25 hover:text-[#7259B5] transition"
                    title={empresa.site}
                  >
                    <Globe size={14} />
                  </a>
                )}
              </div>
              {(isLeiView ? valorRecenteLei : empresa.aporte_estimado) && (
                <p className="text-xs text-black/40">
                  Total investido: <span className="font-semibold tabular-nums text-black/70" title={formatarValorCompleto(isLeiView ? valorRecenteLei : empresa.aporte_estimado)}>{formatarValorCurto(isLeiView ? valorRecenteLei : empresa.aporte_estimado)}</span>
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              href={`/comparativo?empresas=${empresa.id}`}
              className="flex h-9 items-center gap-1.5 rounded border bg-white px-3.5 text-[0.75rem] font-medium text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]"
              style={{ borderColor: "rgba(13,13,13,.12)" }}
            >
              <ArrowLeftRight size={12} aria-hidden="true" /> Comparar
            </Link>
            <div ref={menuAcoesRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuAcoesAberto((v) => !v)}
                aria-label="Mais ações"
                className="flex h-9 w-9 items-center justify-center bg-white border rounded hover:bg-black/[.04] transition"
                style={{ borderColor: "rgba(13,13,13,.12)" }}
              >
                <MoreHorizontal size={16} className="text-black/50" />
              </button>
              {menuAcoesAberto && (
                <div
                  className="absolute right-0 top-10 z-20 w-[11.875rem] rounded bg-white py-1 border elevacao-1"
                  style={{ borderColor: "rgba(13,13,13,.08)" }}
                >
                  <button
                    type="button"
                    onClick={() => { setMenuAcoesAberto(false); setShowProspectModal(true); }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[0.78125rem] font-medium text-black/70 transition hover:bg-black/[.04]"
                  >
                    <Building2 size={13} className="text-black/40" aria-hidden="true" /> Novo prospect
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuAcoesAberto(false); setShowCaptacaoModal(true); }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[0.78125rem] font-medium text-black/70 transition hover:bg-black/[.04]"
                  >
                    <BriefcaseBusiness size={13} className="text-black/40" aria-hidden="true" /> Nova negociação
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMenuAcoesAberto(false); setInscricaoEdital(null); setShowInscricaoModal(true); }}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[0.78125rem] font-medium text-black/70 transition hover:bg-black/[.04]"
                  >
                    <FilePenLine size={13} className="text-black/40" aria-hidden="true" /> Nova inscrição
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        {/* Tags row */}
        <div className="flex items-center gap-2 pb-4 flex-wrap">
          {empresa.setor && (
            <div className="flex items-center gap-1.5 text-[0.6875rem] bg-black/[0.04] px-3 py-1 rounded">
              <span className="text-[0.5625rem] font-bold uppercase tracking-wide text-black/30">Setor</span>
              <span className="font-semibold text-black/60">{empresa.setor}</span>
            </div>
          )}
          {empresa.cidade && empresa.estado && (
            <div className="flex items-center gap-1.5 text-[0.6875rem] bg-black/[0.04] px-3 py-1 rounded">
              <span className="text-[0.5625rem] font-bold uppercase tracking-wide text-black/30">Sede</span>
              <span className="font-semibold text-black/60">{empresa.cidade}, {empresa.estado}</span>
            </div>
          )}
          {!isLeiView && (
            <div className="flex items-center gap-1 ml-1">
              {trimestres.map(({ label, active }) => (
                <span
                  key={label}
                  className="text-[0.625rem] font-bold px-2 py-0.5 rounded"
                  style={active
                    ? { background: "#fff", border: "1px solid #2E893247", color: "#2E8932" }
                    : { background: "rgba(13,13,13,.06)", color: "rgba(13,13,13,.35)" }}
                >
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Body ── */}
      <div className="px-4 py-5 md:px-8 md:py-6">

        {/* 2-col grid: info+CRM | charts+contacts+editais */}
        <div className="grid grid-cols-1 gap-6 items-start xl:grid-cols-[17.5rem_minmax(0,1fr)]">

          {/* ── Col 1: Sobre · Contato geral · Negociações ativas ── */}
          <div className="space-y-4">
            {(isLeiView ? carteiraLei?.descricao : empresa.descricao) && (
              <div className="bg-white rounded border p-5" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                <p className="text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-2">Sobre</p>
                <p className="text-xs text-black/55 leading-relaxed">{isLeiView ? carteiraLei?.descricao : empresa.descricao}</p>
              </div>
            )}

            {(empresa.email_geral || empresa.telefone || empresa.site) && (
              <div className="bg-white rounded border p-5 space-y-2.5" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                <p className="text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-3">Contato geral</p>
                {empresa.email_geral && (
                  <a href={`mailto:${empresa.email_geral}`} className="flex items-start gap-2 text-xs text-black/50 hover:text-[#282525] transition">
                    <Mail size={12} className="shrink-0 mt-0.5" /> <span className="break-all">{empresa.email_geral}</span>
                  </a>
                )}
                {empresa.telefone && (
                  <a href={`tel:${empresa.telefone}`} className="flex items-center gap-2 text-xs text-black/50 hover:text-[#282525] transition">
                    <Phone size={12} /> {empresa.telefone}
                  </a>
                )}
                {empresa.site && (
                  <a
                    href={empresa.site.startsWith("http") ? empresa.site : `https://${empresa.site}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-2 text-xs text-black/50 hover:text-[#282525] transition"
                  >
                    <Globe size={12} /> {empresa.site.replace(/^https?:\/\//, "")}
                  </a>
                )}
              </div>
            )}

            {/* Notícias: cache semanal por patrocinador */}
            <div className="bg-white rounded border overflow-hidden" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: "rgba(13,13,13,.07)" }}>
                <div className="flex items-center gap-2">
                  <Newspaper size={13} className="text-black/40" />
                  <div>
                    <p className="text-[0.625rem] font-bold text-black/35 uppercase tracking-wide">Notícias</p>
                    <p className="text-[0.625rem] text-black/30 mt-0.5">Sobre {empresa.nome}</p>
                  </div>
                </div>
              </div>
              <div className="p-4">
                {newsLoading ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map(i => <div key={i} className="h-10 rounded bg-black/[.04] animate-pulse" />)}
                  </div>
                ) : newsItems.length === 0 ? (
                  <div className="py-4 text-center">
                    <p className="text-[0.6875rem] text-black/35">Nenhuma notícia encontrada.</p>
                    <p className="text-[0.625rem] text-black/25 mt-1">
                      {newsStatus === "quota_exceeded"
                        ? "A cota mensal de buscas foi atingida."
                        : newsStatus === "configuration_error"
                          ? "A integração ainda precisa ser configurada no banco de dados."
                          : "A busca será atualizada semanalmente."}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {newsItems.slice(0, 5).map(item => (
                      <a key={item.id} href={item.url_original} target="_blank" rel="noopener noreferrer" className="block group">
                        <p className="text-[0.6875rem] leading-snug font-semibold text-black/70 group-hover:text-[#7259B5] transition line-clamp-2">{item.titulo}</p>
                        <p className="text-[0.5625rem] text-black/30 mt-1">
                          {item.nome_veiculo ?? "Fonte não informada"}{item.publicado_em ? ` · ${fmtDate(item.publicado_em)}` : ""}
                        </p>
                      </a>
                    ))}
                    <div className="pt-1 flex items-center justify-between border-t" style={{ borderColor: "rgba(13,13,13,.06)" }}>
                      <span className="text-[0.5625rem] text-black/25">{newsLastSearch ? `Atualizado em ${fmtDate(newsLastSearch)}` : "Atualização semanal"}</span>
                      {newsStatus === "quota_exceeded" && <span className="inline-flex items-center gap-1 text-[0.5625rem] text-black/45"><TriangleAlert size={12} strokeWidth={1.75} className="shrink-0 text-[#B07A14]" aria-hidden="true" />Cota atingida</span>}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Negociações e inscrições */}
            {(() => {
              const totalItems = captacoes.length + editaisUser.length;
              return (
                <div className="bg-white rounded border overflow-hidden" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                  <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: "rgba(13,13,13,.07)" }}>
                    <p className="text-[0.625rem] font-bold text-black/35 uppercase tracking-wide">Negociações ativas</p>
                    {totalItems > 0 && (
                      <span className="text-[0.625rem] font-bold text-black/30">{totalItems}</span>
                    )}
                  </div>
                  {totalItems === 0 ? (
                    <div className="flex justify-center py-8 px-4">
                      <img src="/illustrations/negociacoes-empty.jpeg" alt="" className="w-full max-w-[11.25rem] opacity-90" />
                    </div>
                  ) : (
                    <div>
                      {captacoes.map((c, i) => {
                        const etiqueta = etiquetasCaptacao[c.status];
                        const sc = etiqueta ? { label: etiqueta.label, bg: etiqueta.cor, text: etiqueta.cor, iconName: etiqueta.icone } : { ...(STATUS_CAP[c.status] ?? STATUS_CAP.prospeccao), iconName: undefined };
                        const isLast = i === captacoes.length - 1 && editaisUser.length === 0;
                        return (
                          <button
                            type="button"
                            key={c.id}
                            onClick={() => router.push(`/captacoes/${c.id}`)}
                            className="flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-black/[.025] focus-visible:bg-black/[.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/15"
                            style={{ borderBottom: !isLast ? "1px solid rgba(13,13,13,.05)" : "none" }}
                          >
                            <span className="shrink-0 rounded border bg-white px-1.5 py-0.5 text-[0.5625rem] font-medium text-black/55" style={{ borderColor: "rgba(13,13,13,.12)" }}>Neg.</span>
                            <p className="text-[0.6875rem] font-medium text-black/70 truncate flex-1 min-w-0">
                              {c.projeto?.nome ?? c.titulo}
                            </p>
                            <StatusBadge status={c.status} label={sc.label} bg={sc.text} iconName={sc.iconName} size="sm" />
                          </button>
                        );
                      })}
                      {editaisUser.map((e, i) => {
                        const etiqueta = etiquetasEdital[e.status];
                        const se = etiqueta ? { label: etiqueta.label, bg: etiqueta.cor, text: etiqueta.cor, iconName: etiqueta.icone } : { ...(STATUS_EDITAL[e.status] ?? STATUS_EDITAL.interesse), iconName: undefined };
                        const isLast = i === editaisUser.length - 1;
                        return (
                          <button
                            type="button"
                            key={e.id}
                            onClick={() => router.push(`/editais-inscritos/${e.id}`)}
                            className="flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-black/[.025] focus-visible:bg-black/[.025] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/15"
                            style={{ borderBottom: !isLast ? "1px solid rgba(13,13,13,.05)" : "none" }}
                          >
                            <span className="shrink-0 rounded border bg-white px-1.5 py-0.5 text-[0.5625rem] font-medium text-black/55" style={{ borderColor: "rgba(13,13,13,.12)" }}>Edital</span>
                            <p className="text-[0.6875rem] font-medium text-black/70 truncate flex-1 min-w-0">
                              {e.projeto?.nome ?? "Sem projeto"}
                            </p>
                            <StatusBadge status={e.status} label={se.label} bg={se.text} iconName={se.iconName} size="sm" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* ── Col 2: Investimento anual · Contatos · Editais · Trimestral ── */}
          <div className="space-y-4">

            {/* 1. Investimento anual */}
            {investimentosLeiRecentes.length > 0 && (
              <div className="bg-white rounded border overflow-hidden" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                <LineChartLei rows={investimentosLeiRecentes} />
              </div>
            )}

            {/* 2. Responsáveis pelo Patrocínio */}
            <div className="bg-white rounded border overflow-hidden" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <div className="px-5 border-b flex items-center justify-between" style={{ borderColor: "rgba(13,13,13,.07)" }}>
                <div className="flex items-center gap-6">
                  {[
                    { id: "responsaveis" as const, label: "Responsáveis pelo patrocínio" },
                    { id: "experiencias" as const, label: "Experiências" },
                  ].map(tab => {
                    const selected = responsaveisTab === tab.id;
                    return <button key={tab.id} onClick={() => setResponsaveisTab(tab.id)} className="relative h-14 text-[0.8125rem] font-semibold transition" style={{ color: selected ? "#7259B5" : "rgba(13,13,13,.4)" }}>{tab.label}{selected && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#7259B5]"/>}</button>;
                  })}
                </div>
                {responsaveisTab === "responsaveis" ? <div className="flex items-center gap-2">
                  {empresa.tem_detalhe && !desbloqueado && (
                    <button
                      onClick={handleVerContatos}
                      disabled={unlocking || creditosLoading}
                      className="flex items-center gap-1.5 text-[0.6875rem] font-bold px-3 py-1.5 bg-white border rounded hover:bg-black/5 transition disabled:opacity-50"
                      style={{ borderColor: "rgba(13,13,13,.12)" }}
                      title="Ver contatos verificados"
                    >
                      <Coins size={11} />
                      {unlocking ? "Desbloqueando…" : "Ver contatos"}
                    </button>
                  )}
                  <button
                    onClick={() => setShowReportarErro(true)}
                    className="flex items-center gap-1.5 text-[0.6875rem] font-semibold px-3 py-1.5 border rounded transition hover:bg-black/[0.02]"
                    style={{ borderColor: "rgba(217,78,78,.25)", color: "#D94E4E" }}
                  >
                    Reportar Erro
                  </button>
                  <button
                    onClick={() => setShowSugerirForm(v => !v)}
                    className="flex items-center gap-1.5 text-[0.6875rem] font-medium px-3 py-1.5 bg-white border rounded hover:bg-black/[0.04] transition"
                    style={{ borderColor: "rgba(13,13,13,.15)", color: "rgba(13,13,13,.65)" }}
                  >
                    <UserPlus size={11} /> Sugerir
                  </button>
                </div> : (
                  <button
                    onClick={() => setShowExperienciaModal(true)}
                    className="flex items-center gap-1.5 text-[0.6875rem] font-bold px-3 py-1.5 bg-white border rounded hover:bg-black/5 transition"
                    style={{ borderColor: "rgba(13,13,13,.12)", color: "rgba(13,13,13,.65)" }}
                  >
                    <Pencil size={11} /> Experiência
                  </button>
                )}
              </div>

              {responsaveisTab === "responsaveis" ? <>
              {responsaveis.length === 0 && sugestoes.length === 0 ? (
                <p className="px-5 py-10 text-xs text-black/25 text-center">Nenhum contato cadastrado</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ background: "#F9F9F8", borderBottom: "1px solid rgba(13,13,13,.06)" }}>
                      {["Nome", "Cargo", "Fonte", "Rede", "Exportar", "Votos", "E-mail"].map((h) => (
                        <th key={h} className="px-5 py-3 text-left text-[0.625rem] font-medium text-black/30 uppercase tracking-[.08em]">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {responsaveis.map((r, i) => {
                      const isAdm = r.fonte === "proprietaria";
                      const nome  = mostraContatos ? r.nome : maskName(r.nome);
                      const email = mostraContatos ? r.email : r.email ? `***@${r.email.split("@")[1] ?? "***"}` : null;
                      const totalRows = responsaveis.length + sugestoes.length;
                      return (
                        <tr
                          key={r.id}
                          className="hover:bg-black/[0.015] transition"
                          style={{ borderBottom: i < totalRows - 1 ? "1px solid rgba(13,13,13,.05)" : "none" }}
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-7 h-7 rounded flex-shrink-0 flex items-center justify-center text-[0.6875rem] font-semibold"
                                style={{ background: "linear-gradient(145deg, #f8f8fb 0%, #d4d4dc 100%)", color: "#9e9ea8", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 2px rgba(0,0,0,0.06)" }}
                              >
                                {r.nome.charAt(0).toUpperCase()}
                              </div>
                              <span
                                className={`font-medium text-[#282525] text-[0.8125rem] ${!mostraContatos ? "select-none" : ""}`}
                                style={{ filter: !mostraContatos ? "blur(3px)" : "none" }}
                              >
                                {nome}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-black/40 text-xs">{r.cargo ?? "—"}</td>
                          <td className="px-5 py-3.5">
                            <span
                              className="text-[0.5625rem] font-bold px-1.5 py-0.5 rounded tracking-wide"
                              style={isAdm
                                ? { background: "rgba(13,13,13,.07)", color: "rgba(13,13,13,.50)" }
                                : { background: "#fff", border: "1px solid #2D72B047", color: "#2D72B0" }}
                            >
                              {isAdm ? "ADM" : "COMUNIDADE"}
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            {r.linkedin_url && mostraContatos ? (
                              <a
                                href={r.linkedin_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-7 h-7 flex items-center justify-center rounded border border-black/10 text-black/25 hover:text-black/60 hover:border-black/20 transition"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z"/>
                                </svg>
                              </a>
                            ) : (
                              <span className="text-black/15 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <button
                              onClick={() => mostraContatos && void handleExportarContato(r)}
                              disabled={!mostraContatos || exportandoContatoId === r.id}
                              className="w-7 h-7 flex items-center justify-center rounded border border-black/10 text-black/25 hover:text-[#7259B5] hover:border-[#7259B5]/30 hover:bg-black/[.04] transition disabled:opacity-30 disabled:pointer-events-none"
                              title={mostraContatos ? "Salvar nos contatos" : "Desbloqueie os contatos para exportar"}
                            >
                              {exportandoContatoId === r.id
                                ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-black/15 border-t-black/50" />
                                : <UserPlus size={11} />}
                            </button>
                          </td>
                          <td className="px-5 py-3.5">
                            {(() => {
                              const meuVoto = meusVotosAdm[r.id] ?? 0;
                              const saldo   = r.votos_positivos - r.votos_negativos;
                              return (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => handleVotoAdm(r.id, 1)}
                                    className="p-1 rounded transition hover:bg-black/5"
                                    title="Confirmar contato — esse contato é válido e relevante"
                                  >
                                    <ThumbsUp size={12} className={meuVoto === 1 ? "text-[#2E8932]" : "text-black/20"} />
                                  </button>
                                  <span className={`text-[0.6875rem] font-semibold tabular-nums w-4 text-center ${saldo === 0 ? "text-black/30" : "text-[#282525]"}`}>
                                    {saldo}
                                  </span>
                                  <button
                                    onClick={() => handleVotoAdm(r.id, -1)}
                                    className="p-1 rounded transition hover:bg-black/5"
                                    title="Contestar contato — esse contato está desatualizado ou incorreto"
                                  >
                                    <ThumbsDown size={12} className={meuVoto === -1 ? "text-[#D94E4E]" : "text-black/20"} />
                                  </button>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-5 py-3.5">
                            {email ? (
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[0.75rem] font-medium ${mostraContatos ? "text-black/70" : "text-black/20 select-none"}`}
                                  style={{ filter: !mostraContatos ? "blur(4px)" : "none" }}
                                >
                                  {email}
                                </span>
                                {mostraContatos && r.email && (
                                  <button onClick={() => void handleCopyEmail(r.email!)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-black/10 bg-white text-black/30 transition hover:bg-black/[.04] hover:text-black/60" title="Copiar e-mail" aria-label={`Copiar e-mail de ${r.nome}`}>
                                    {copiedEmail === r.email ? <Check size={11} className="text-[#2E8932]" /> : <Copy size={11} />}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-black/20 text-xs">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {sugestoes.map((s, i) => {
                      const meuVoto  = meusVotos[s.id] ?? 0;
                      const saldo    = s.votos_positivos - s.votos_negativos;
                      const sNome    = mostraContatos ? s.nome  : maskName(s.nome);
                      const sEmail   = mostraContatos ? s.email : s.email ? `***@${s.email.split("@")[1] ?? "***"}` : null;
                      return (
                        <tr
                          key={s.id}
                          className="hover:bg-black/[0.015] transition"
                          style={{ borderBottom: i < sugestoes.length - 1 ? "1px solid rgba(13,13,13,.05)" : "none" }}
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-7 h-7 rounded flex-shrink-0 flex items-center justify-center text-[0.6875rem] font-semibold"
                                style={{ background: "linear-gradient(145deg,#f8f8fb 0%,#d4d4dc 100%)", color: "#9e9ea8", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 2px rgba(0,0,0,0.06)" }}
                              >
                                {s.nome.charAt(0).toUpperCase()}
                              </div>
                              <span
                                className={`font-medium text-[#282525] text-[0.8125rem] ${!mostraContatos ? "select-none" : ""}`}
                                style={{ filter: !mostraContatos ? "blur(3px)" : "none" }}
                              >
                                {sNome}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-black/40 text-xs">{s.cargo ?? "—"}</td>
                          <td className="px-5 py-3.5">
                            <span
                              className="text-[0.5625rem] font-bold px-1.5 py-0.5 rounded tracking-wide"
                              style={{ background: "#fff", border: "1px solid #2D72B047", color: "#2D72B0" }}
                            >
                              COMUNIDADE
                            </span>
                          </td>
                          <td className="px-5 py-3.5">
                            {s.linkedin_url && mostraContatos ? (
                              <a
                                href={s.linkedin_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-7 h-7 flex items-center justify-center rounded border border-black/10 text-black/25 hover:text-black/60 hover:border-black/20 transition"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
                                  <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452z"/>
                                </svg>
                              </a>
                            ) : (
                              <span className="text-black/15 text-xs">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5">
                            <button
                              onClick={() => mostraContatos && void handleExportarContato(s)}
                              disabled={!mostraContatos || exportandoContatoId === s.id}
                              className="w-7 h-7 flex items-center justify-center rounded border border-black/10 text-black/25 hover:text-[#7259B5] hover:border-[#7259B5]/30 hover:bg-black/[.04] transition disabled:opacity-30 disabled:pointer-events-none"
                              title="Salvar nos contatos"
                            >
                              {exportandoContatoId === s.id
                                ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-black/15 border-t-black/50" />
                                : <UserPlus size={11} />}
                            </button>
                          </td>
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleVoto(s.id, 1)}
                                className="p-1 rounded transition hover:bg-black/5"
                                title="Confirmar contato — esse contato é válido e relevante"
                              >
                                <ThumbsUp size={12} className={meuVoto === 1 ? "text-[#2E8932]" : "text-black/20"} />
                              </button>
                              <span className={`text-[0.6875rem] font-semibold tabular-nums w-4 text-center ${saldo === 0 ? "text-black/30" : "text-[#282525]"}`}>
                                {saldo}
                              </span>
                              <button
                                onClick={() => handleVoto(s.id, -1)}
                                className="p-1 rounded transition hover:bg-black/5"
                                title="Contestar contato — esse contato está desatualizado ou incorreto"
                              >
                                <ThumbsDown size={12} className={meuVoto === -1 ? "text-[#D94E4E]" : "text-black/20"} />
                              </button>
                            </div>
                          </td>
                          <td className="px-5 py-3.5">
                            {sEmail ? (
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[0.75rem] font-medium ${mostraContatos ? "text-black/70" : "text-black/20 select-none"}`}
                                  style={{ filter: !mostraContatos ? "blur(4px)" : "none" }}
                                >
                                  {sEmail}
                                </span>
                                {mostraContatos && s.email && (
                                  <button onClick={() => void handleCopyEmail(s.email!)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-black/10 bg-white text-black/30 transition hover:bg-black/[.04] hover:text-black/60" title="Copiar e-mail" aria-label={`Copiar e-mail de ${s.nome}`}>
                                    {copiedEmail === s.email ? <Check size={11} className="text-[#2E8932]" /> : <Copy size={11} />}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-black/20 text-xs">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              </> : <ComentarioFeed empresaId={id} embedded composerOpen={showExperienciaModal} onComposerOpenChange={setShowExperienciaModal} />}
            </div>

            {/* 3. Editais + Votos */}
            <div className="bg-white rounded border overflow-hidden" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: "rgba(13,13,13,.07)" }}>
                <p className="text-sm font-semibold text-[#282525]">Editais e chamamentos</p>
                <button
                  onClick={() => { setInscricaoEdital(null); setShowInscricaoModal(true); }}
                  className="text-[0.6875rem] font-medium text-black/35 hover:text-[#282525] transition"
                >
                  Exportar
                </button>
              </div>
              {editais.length === 0 ? (
                <p className="px-5 py-8 text-xs text-black/30 text-center">Nenhum edital cadastrado</p>
              ) : (
                <>
                  <table className="w-full text-sm">
                    <thead>
                      <tr style={{ background: "#F9F9F8", borderBottom: "1px solid rgba(13,13,13,.06)" }}>
                        {["Edital", "Abertura", "Fechamento", "Prazo", "Exportar", ""].map((h) => (
                          <th key={h} className="px-5 py-3 text-left text-[0.625rem] font-medium text-black/30 uppercase tracking-[.08em]">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {editais.map((e, i) => {
                        const dias   = diasRestantes(e.data_fechamento);
                        const aberto = e.ativo && (dias === null || dias >= 0);
                        return (
                          <tr
                            key={e.id}
                            className="hover:bg-black/[0.015] transition"
                            style={{ borderBottom: i < editais.length - 1 ? "1px solid rgba(13,13,13,.05)" : "none" }}
                          >
                            <td className="px-5 py-3.5 font-medium text-[#282525] text-[0.8125rem] max-w-[12.5rem]">
                              <span className="break-words">{e.titulo ?? "Sem título"}</span>
                            </td>
                            <td className="px-5 py-3.5 text-black/40 text-xs whitespace-nowrap">{fmtDate(e.data_abertura)}</td>
                            <td className="px-5 py-3.5 text-black/40 text-xs whitespace-nowrap">{fmtDate(e.data_fechamento)}</td>
                            <td className="px-5 py-3.5">
                              {dias !== null ? (
                                dias < 0 ? (
                                  <span className="whitespace-nowrap text-[0.6875rem] font-medium text-black/35">Encerrado</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-[0.6875rem] font-medium tabular-nums text-black/60">
                                    {dias <= 14 ? (
                                      <Clock size={12} strokeWidth={1.75} role="img" aria-label="Fecha em até 14 dias" className="shrink-0 text-[#D94A4A]" />
                                    ) : dias <= 30 ? (
                                      <Clock size={12} strokeWidth={1.75} role="img" aria-label="Fecha em até 30 dias" className="shrink-0 text-[#B07A14]" />
                                    ) : null}
                                    {`${dias}d`}
                                  </span>
                                )
                              ) : (
                                <span className={`whitespace-nowrap text-[0.6875rem] font-medium ${aberto ? "text-black/55" : "text-black/35"}`}>
                                  {aberto ? "Aberto" : "Encerrado"}
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <button
                                onClick={() => { setInscricaoEdital(e); setShowInscricaoModal(true); }}
                                className="text-[0.6875rem] font-medium text-black/35 hover:text-[#282525] transition"
                              >
                                Exportar
                              </button>
                            </td>
                            <td className="px-5 py-3.5">
                              {e.url_acesso && (
                                <a href={e.url_acesso} target="_blank" rel="noopener noreferrer" className="text-black/25 hover:text-[#282525] transition">
                                  <ExternalLink size={13} />
                                </a>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="border-t px-5 py-4" style={{ borderColor: "rgba(13,13,13,.07)" }}>
                    <div className="space-y-4">
                      {editais.map(e => (
                        <EditalVotoCard
                          key={e.id}
                          editalId={e.id}
                          votosFunciona={(e as any).votos_funciona ?? 0}
                          votosNaoFunciona={(e as any).votos_nao_funciona ?? 0}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* 5. Investimento trimestral (não se aplica à visão Esporte/Audiovisual) */}
            {(isLeiView || trimestral || projetosIncentivo.length > 0) && (
              <div className="bg-white rounded border overflow-hidden" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                <div className="flex border-b" style={{ borderColor: "rgba(13,13,13,.07)" }}>
                  {TRIM_TABS.filter((tab) => (tab !== "trimestral" || (!isLeiView && !!trimestral)) && (tab !== "projetos" || temProjetosEstruturados)).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setTrimTab(tab)}
                      className="px-5 py-3.5 text-[0.75rem] font-semibold transition border-b-2"
                      style={{
                        borderColor: effectiveTrimTab === tab ? "#7259B5" : "transparent",
                        color:       effectiveTrimTab === tab ? "#7259B5" : "rgba(13,13,13,.35)",
                      }}
                    >
                      {TRIM_LABELS[tab]}
                    </button>
                  ))}
                </div>
                <div className="p-5">
                  {effectiveTrimTab === "trimestral" && trimestral ? (
                    <TrimestralChart data={trimestral} />
                  ) : effectiveTrimTab === "projetos" ? (
                    projetosIncentivo.length > 0 ? (
                      <div className="max-h-[25rem] overflow-y-auto grid sm:grid-cols-3 gap-2.5 pr-1">
                        {projetosIncentivo.map((p) => {
                          const categoria = categoriaDoProjeto(p.nome, p.lei, p.id);
                          const tamanhoNome = p.nome.length > 90 ? "text-[0.5rem] line-clamp-4" : p.nome.length > 60 ? "text-[0.5625rem] line-clamp-3" : p.nome.length > 40 ? "text-[0.625rem] line-clamp-3" : "text-[0.6875rem] line-clamp-2";
                          const conteudo = (
                            <>
                              <ProjetoCategoriaIlustracao categoria={categoria} projetoId={p.id} size={44} />
                              <div className="min-w-0 flex-1">
                                <span className={`block font-semibold leading-snug transition text-[#282525] ${tamanhoNome}`}>{p.nome}</span>
                                {p.valor ? (
                                  <span className="mt-1 block text-[0.625rem] font-semibold tabular-nums text-black/35" title={formatarValorCompleto(p.valor)}>
                                    {formatarValorCurto(p.valor)}
                                    {p.dataCaptacao ? ` · ${new Date(`${p.dataCaptacao}T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "numeric" }).replace(". de ", "/").replace(" de ", "/").replace(".", "")}` : ""}
                                  </span>
                                ) : null}
                              </div>
                            </>
                          );
                          const siteEfetivo = p.site_url ?? sitesUsuario[p.id] ?? null;
                          const href = siteEfetivo ? (/^https?:\/\//i.test(siteEfetivo) ? siteEfetivo : `https://${siteEfetivo}`) : undefined;
                          if (siteEfetivo) {
                            return (
                              <div key={p.id} className="group/card relative">
                                <a href={href} target="_blank" rel="noopener noreferrer" className="group relative rounded border p-2.5 flex items-center gap-3 transition hover:bg-black/[.03]" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                                  {conteudo}
                                  <ArrowUpRight size={14} aria-label="Abre o site" className="absolute bottom-2 right-2 hidden text-[#2E8932] group-hover:block" />
                                </a>
                                {!p.site_url && (
                                  <button
                                    type="button"
                                    onClick={() => setProjetoSiteModal({ id: p.id, nome: p.nome })}
                                    className="absolute right-1.5 top-1.5 hidden rounded px-1.5 py-0.5 text-[0.625rem] font-medium text-black/35 transition hover:bg-black/[.06] hover:text-black/55 group-hover/card:block"
                                  >
                                    Editar
                                  </button>
                                )}
                              </div>
                            );
                          }
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setProjetoSiteModal({ id: p.id, nome: p.nome })}
                              className="group relative rounded border p-2.5 flex items-center gap-3 text-left transition hover:bg-black/[.03]"
                              style={{ borderColor: "rgba(13,13,13,.08)" }}
                            >
                              {conteudo}
                              <CircleHelp size={14} aria-label="Sem site: clique para adicionar" className="absolute bottom-2 right-2 hidden text-[#D94A4A] group-hover:block" />
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-black/35 text-center py-6">Nenhum projeto identificado para esta lei.</p>
                    )
                  ) : (
                    <div>
                      {/* Upload area */}
                      {relatorios.length === 0 && <label
                        className={`flex flex-col items-center justify-center gap-2 w-full border-2 border-dashed rounded cursor-pointer transition mb-4 py-6 ${uploadingRel ? "opacity-50 pointer-events-none" : "hover:border-[#7259B5]/40 hover:bg-black/[.04]"}`}
                        style={{ borderColor: "rgba(13,13,13,.12)" }}
                      >
                        <input
                          type="file"
                          accept=".pdf,.doc,.docx"
                          className="hidden"
                          disabled={uploadingRel}
                          onChange={e => { const f = e.target.files?.[0]; if (f) handleUploadRelatorio(f); e.target.value = ""; }}
                        />
                        {uploadingRel ? (
                          <span className="w-5 h-5 border-2 border-[#7259B5]/30 border-t-[#7259B5] rounded-full animate-spin" />
                        ) : (
                          <Upload size={18} className="text-black/25" />
                        )}
                        <span className="text-[0.75rem] font-medium text-black/40">
                          {uploadingRel ? "Enviando…" : "Enviar relatório de sustentabilidade"}
                        </span>
                        <span className="text-[0.625rem] text-black/25">PDF, DOC ou DOCX · máx. 50 MB</span>
                      </label>}

                      {reportError && <div role="alert" className="mb-4 rounded border border-[#D94E4E]/20 bg-white px-3 py-2.5 text-[0.6875rem] text-[#D94E4E]">{reportError}</div>}

                      {/* Lista de relatórios */}
                      {relatorios.length > 0 ? (
                        <div className="space-y-4">
                          {relatorios.map(rel => {
                            const kb = rel.tamanho_bytes ? Math.round(rel.tamanho_bytes / 1024) : null;
                            const mb = kb && kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : kb ? `${kb} KB` : null;
                            const data = new Date(rel.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
                            const replacing = replacingRelId === rel.id;
                            return (
                              <article
                                key={rel.id}
                                className="group relative aspect-[4/3] min-h-[18.75rem] overflow-hidden rounded-md border bg-[#EDEDE9] sm:aspect-video sm:min-h-[22.5rem]"
                                style={{ borderColor: "rgba(13,13,13,.08)" }}
                              >
                                <a
                                  href={rel.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Abrir relatório ${rel.nome}`}
                                  className="absolute inset-0 bg-cover bg-center transition-transform duration-500 ease-out group-hover:scale-[1.015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                                  style={reportCover ? { backgroundImage: `url(${reportCover})` } : undefined}
                                />
                                {!reportCover && (
                                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-black/10">
                                    <FileText size={84} strokeWidth={1} />
                                  </div>
                                )}
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-black/5" />

                                <div className="absolute left-4 top-4 flex items-center gap-1.5 rounded bg-white/95 px-2.5 py-1.5 text-[0.5625rem] font-bold uppercase tracking-[.12em] text-black/65 shadow-sm backdrop-blur-sm">
                                  <FileText size={11} /> Relatório de sustentabilidade
                                </div>

                                <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:p-5">
                                  <p className="max-w-[70%] truncate text-[1.125rem] font-semibold leading-tight tracking-[-.01em] text-white sm:text-[1.25rem]">{rel.nome}</p>
                                  <p className="mt-1 text-[0.625rem] font-medium text-white/65">{data}{mb ? ` · ${mb}` : ""}</p>
                                </div>

                                <div className="absolute bottom-4 right-4 flex items-center gap-1 rounded bg-white/95 p-1 shadow-sm backdrop-blur-sm sm:bottom-5 sm:right-5">
                                <a
                                  href={rel.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-1 rounded px-2 py-1.5 text-[0.625rem] font-semibold text-black/55 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                                >
                                  <ExternalLink size={11} /> Abrir
                                </a>
                                <label className={`flex cursor-pointer items-center gap-1 rounded px-2 py-1.5 text-[0.625rem] font-semibold text-black/55 transition hover:bg-black/[.05] hover:text-[#282525] ${replacing ? "pointer-events-none opacity-50" : ""}`} title="Trocar arquivo deste relatório">
                                  <input type="file" accept=".pdf,.doc,.docx" className="hidden" disabled={replacing} onChange={event => { const file = event.target.files?.[0]; if (file) void handleUploadRelatorio(file, rel); event.target.value = ""; }}/>
                                  {replacing ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-black/15 border-t-black/50"/> : <RefreshCw size={11}/>} {replacing ? "Trocando…" : "Trocar"}
                                </label>
                                <button
                                  onClick={() => handleDeleteRelatorio(rel)}
                                  className="rounded p-1.5 text-black/30 transition hover:bg-black/[.04] hover:text-[#D94E4E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E4E]/25"
                                  title="Remover relatório"
                                >
                                  <Trash2 size={12} />
                                </button>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-center text-[0.6875rem] text-black/25 py-2">Nenhum relatório enviado ainda.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tipologia */}
            {tipologia && (
              <div className="bg-white rounded border p-5" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                <p className="text-[0.625rem] font-bold text-black/35 uppercase tracking-wide mb-1">Perfil</p>
                <p className="text-sm font-semibold text-[#282525] mb-4">Tipologia de projetos apoiados</p>
                <TipologiaChart t={tipologia} />
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}

function PageSkeleton() {
  // Mesma estrutura da página final: cabeçalho e grade 280px | conteúdo.
  return (
    <div className="w-full animate-pulse" aria-busy="true" aria-label="Carregando patrocinador">
      <div className="border-b px-4 pb-5 pt-6 md:px-8" style={{ borderColor: "rgba(13,13,13,.08)" }}>
        <div className="mb-5 h-3.5 w-28 rounded bg-black/[.06]" />
        <div className="flex gap-4">
          <div className="h-14 w-14 rounded bg-black/[.06]" />
          <div className="space-y-2">
            <div className="h-6 w-52 max-w-full rounded bg-black/[.06]" />
            <div className="h-3 w-36 rounded bg-black/[.05]" />
            <div className="flex gap-1.5">{[0, 1, 2, 3].map(i => <div key={i} className="h-4 w-8 rounded bg-black/[.05]" />)}</div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 px-4 py-5 md:px-8 md:py-6 xl:grid-cols-[17.5rem_minmax(0,1fr)]">
        <div className="space-y-4">{[0, 1, 2].map(i => <div key={i} className="h-40 rounded bg-black/[.04]" />)}</div>
        <div className="space-y-4">{[0, 1].map(i => <div key={i} className="h-64 rounded bg-black/[.04]" />)}</div>
      </div>
    </div>
  );
}
