/**
 * Gráficos do Dossiê da Folha — SVG puro, sem biblioteca.
 *
 * A mesma escolha de `core/components/graficos/`: o Chromium que imprime o PDF
 * desenha SVG nativamente, e uma biblioteca de gráficos custaria memória de
 * build por meia dúzia de formas. Cada função devolve uma string `<svg>` com
 * `viewBox`, de modo que o gráfico escala com a largura da coluna.
 *
 * Duas regras de leitura:
 * - **Ausência não é zero.** Valor nulo não desenha barra; desenha um traço
 *   e, quando faz sentido, o rótulo "sem dado".
 * - **A barra escala pelo maior valor, não pela soma**, para que as fatias
 *   pequenas não sumam contra a margem.
 */

export const COR = {
  navy: "#183f48",
  teal: "#2f918a",
  mint: "#7cc9a8",
  gold: "#bc8c42",
  red: "#b0413e",
  amber: "#d39b3a",
  gray: "#a9b8b2",
  line: "#d4dfd4",
  muted: "#59736b",
  ink: "#183d43",
  wash: "#edf3e9",
};

const dec1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dec0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function brlCurto(v: number | null | undefined): string {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (a >= 1_000_000_000) return `R$ ${dec1.format(v / 1_000_000_000)} bi`;
  if (a >= 1_000_000) return `R$ ${dec1.format(v / 1_000_000)} mi`;
  if (a >= 1_000) return `R$ ${dec0.format(v / 1_000)} mil`;
  return `R$ ${dec0.format(v)}`;
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function mesCurto(competencia: string): string {
  const [ano, mes] = competencia.split("-");
  return `${MESES[Number(mes) - 1] ?? mes}/${ano?.slice(2)}`;
}

// ---------------------------------------------------------------------------
// Série anual: barras de despesa e linha do % da RCL com os limites da LRF
// ---------------------------------------------------------------------------

export function graficoSerieAnual(
  serie: Array<{ rotulo: string; bruta: number | null; dtpPercentual: number | null; fechado: boolean }>,
  limites: { alerta: number; prudencial: number; maximo: number },
): string {
  // Duas faixas: o percentual mora no terço de cima, as barras nos dois terços
  // de baixo. Numa escala só, a linha passava por cima dos rótulos das barras.
  const W = 660, H = 270, ml = 56, mr = 92, mt = 16, mb = 34;
  const iw = W - ml - mr, ih = H - mt - mb;
  if (serie.length === 0) return "";
  const faixaP = ih * 0.3;
  const topoBarras = mt + faixaP + 14;
  const ihB = mt + ih - topoBarras;
  const maxV = Math.max(...serie.map((s) => s.bruta ?? 0)) * 1.14 || 1;
  const pcts = serie.map((s) => s.dtpPercentual).filter((p): p is number => p != null);
  const minP = Math.floor(Math.min(limites.alerta - 3, ...pcts) / 2) * 2;
  const maxP = Math.ceil(Math.max(limites.maximo + 2, ...pcts) / 2) * 2;
  const passo = iw / serie.length;
  const bw = Math.min(58, passo * 0.56);
  const y = (v: number) => mt + ih - (v / maxV) * ihB;
  const yp = (p: number) => mt + faixaP - ((p - minP) / (maxP - minP)) * faixaP;

  const grade = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const v = maxV * f;
      return `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="${COR.line}" stroke-width="0.6"/>
      <text x="${ml - 6}" y="${y(v) + 3}" text-anchor="end" font-size="8.5" fill="${COR.muted}">${esc(brlCurto(v))}</text>`;
    })
    .join("");

  const faixas = [
    { p: limites.alerta, cor: COR.amber, nome: "alerta" },
    { p: limites.prudencial, cor: "#c9772f", nome: "prudencial" },
    { p: limites.maximo, cor: COR.red, nome: "máximo" },
  ]
    .map(
      (l) => `<line x1="${ml}" x2="${W - mr}" y1="${yp(l.p)}" y2="${yp(l.p)}" stroke="${l.cor}" stroke-width="1" stroke-dasharray="4 3"/>
      <text x="${W - mr + 4}" y="${yp(l.p) + 3}" font-size="8" fill="${l.cor}">${dec1.format(l.p)}% ${l.nome}</text>`,
    )
    .join("");

  const barras = serie
    .map((s, i) => {
      const cx = ml + passo * i + passo / 2;
      const b = s.bruta == null
        ? `<text x="${cx}" y="${mt + ih - 6}" text-anchor="middle" font-size="8" fill="${COR.muted}">sem dado</text>`
        : `<rect x="${cx - bw / 2}" y="${y(s.bruta)}" width="${bw}" height="${mt + ih - y(s.bruta)}" rx="3" fill="${s.fechado ? COR.navy : COR.teal}" opacity="${s.fechado ? 1 : 0.85}"/>
           <text x="${cx}" y="${y(s.bruta) - 5}" text-anchor="middle" font-size="9" font-weight="700" fill="${COR.ink}">${esc(brlCurto(s.bruta))}</text>`;
      return `${b}<text x="${cx}" y="${H - mb + 15}" text-anchor="middle" font-size="9.5" fill="${COR.ink}">${esc(s.rotulo)}</text>`;
    })
    .join("");

  const pontos = serie
    .map((s, i) => (s.dtpPercentual == null ? null : { x: ml + passo * i + passo / 2, y: yp(s.dtpPercentual), p: s.dtpPercentual }))
    .filter((p): p is { x: number; y: number; p: number } => p !== null);
  const linha = pontos.length > 1 ? `<polyline points="${pontos.map((p) => `${p.x},${p.y}`).join(" ")}" fill="none" stroke="${COR.gold}" stroke-width="2.2"/>` : "";
  const marcas = pontos
    .map((p) => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#fff" stroke="${COR.gold}" stroke-width="2"/>
      <text x="${p.x + 7}" y="${p.y - 6}" font-size="9" font-weight="700" fill="${COR.gold}">${dec1.format(p.p)}%</text>`)
    .join("");

  const rotuloFaixa = `<rect x="${ml}" y="${mt - 4}" width="${iw}" height="${faixaP + 8}" fill="${COR.wash}" opacity=".55" rx="4"/>
    <text x="${ml - 6}" y="${mt + faixaP / 2 + 3}" text-anchor="end" font-size="8" font-weight="700" fill="${COR.gold}">DTP/RCL</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img" aria-label="Despesa com pessoal por exercício e percentual da RCL">
    ${rotuloFaixa}${grade}${faixas}${barras}${linha}${marcas}
  </svg>`;
}

// ---------------------------------------------------------------------------
// Folha mês a mês
// ---------------------------------------------------------------------------

export function graficoMensal(meses: Array<{ competencia: string; bruta: number | null; ativo: number | null }>): string {
  const W = 660, H = 185, ml = 56, mr = 10, mt = 16, mb = 28;
  const iw = W - ml - mr, ih = H - mt - mb;
  if (meses.length === 0) return "";
  const maxV = Math.max(...meses.map((m) => m.bruta ?? 0)) * 1.12 || 1;
  const media = meses.filter((m) => m.bruta != null).reduce((s, m) => s + (m.bruta ?? 0), 0) / Math.max(1, meses.filter((m) => m.bruta != null).length);
  const passo = iw / meses.length;
  const bw = passo * 0.62;
  const y = (v: number) => mt + ih - (v / maxV) * ih;
  const barras = meses
    .map((m, i) => {
      const x = ml + passo * i + (passo - bw) / 2;
      if (m.bruta == null) return `<text x="${x + bw / 2}" y="${mt + ih - 4}" text-anchor="middle" font-size="8" fill="${COR.muted}">—</text>`;
      const ativo = Math.min(m.ativo ?? m.bruta, m.bruta);
      const alto = m.bruta > media * 1.35;
      return `<rect x="${x}" y="${y(m.bruta)}" width="${bw}" height="${y(ativo) - y(m.bruta)}" fill="${COR.gold}" rx="2"/>
        <rect x="${x}" y="${y(ativo)}" width="${bw}" height="${mt + ih - y(ativo)}" fill="${alto ? COR.teal : COR.navy}" rx="2"/>
        <text x="${x + bw / 2}" y="${y(m.bruta) - 4}" text-anchor="middle" font-size="8" fill="${COR.ink}">${esc(brlCurto(m.bruta).replace("R$ ", ""))}</text>`;
    })
    .join("");
  const rotulos = meses
    .map((m, i) => `<text x="${ml + passo * i + passo / 2}" y="${H - 10}" text-anchor="middle" font-size="8.5" fill="${COR.muted}">${esc(mesCurto(m.competencia))}</text>`)
    .join("");
  const yMedia = y(media);
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img" aria-label="Despesa bruta com pessoal mês a mês">
    <line x1="${ml}" x2="${W - mr}" y1="${mt + ih}" y2="${mt + ih}" stroke="${COR.line}"/>
    <line x1="${ml}" x2="${W - mr}" y1="${yMedia}" y2="${yMedia}" stroke="${COR.muted}" stroke-dasharray="3 3" stroke-width="0.8"/>
    <text x="${ml - 6}" y="${yMedia + 3}" text-anchor="end" font-size="8" fill="${COR.muted}">média</text>
    <text x="${ml - 6}" y="${yMedia + 13}" text-anchor="end" font-size="8" fill="${COR.muted}">${esc(brlCurto(media))}</text>
    ${barras}${rotulos}
  </svg>`;
}

// ---------------------------------------------------------------------------
// Medidor do % da RCL
// ---------------------------------------------------------------------------

export function medidorRcl(valor: number | null, limites: { alerta: number; prudencial: number; maximo: number }): string {
  const W = 300, H = 178, cx = 150, cy = 150, r = 112, esp = 22;
  const max = Math.max(60, Math.ceil(((valor ?? 0) + 4) / 5) * 5);
  const ang = (p: number) => Math.PI * (1 - Math.min(max, Math.max(0, p)) / max);
  const ponto = (p: number, raio: number) => ({ x: cx + raio * Math.cos(ang(p)), y: cy - raio * Math.sin(ang(p)) });
  const arco = (de: number, ate: number, cor: string) => {
    const a = ponto(de, r), b = ponto(ate, r);
    const large = ((ate - de) / max) * 180 > 180 ? 1 : 0;
    return `<path d="M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}" fill="none" stroke="${cor}" stroke-width="${esp}"/>`;
  };
  const faixas =
    arco(0, limites.alerta, "#cfe3d7") +
    arco(limites.alerta, limites.prudencial, "#f0d9a8") +
    arco(limites.prudencial, limites.maximo, "#eab48a") +
    arco(limites.maximo, max, "#e3a3a1");
  const marcas = [0, limites.alerta, limites.prudencial, limites.maximo, max]
    .map((p) => {
      const t = ponto(p, r + esp / 2 + 10);
      return `<text x="${t.x}" y="${t.y + 3}" text-anchor="middle" font-size="8.5" fill="${COR.muted}">${dec1.format(p).replace(",0", "")}%</text>`;
    })
    .join("");
  const agulha =
    valor == null
      ? `<text x="${cx}" y="${cy - 20}" text-anchor="middle" font-size="13" fill="${COR.muted}">sem dado</text>`
      : (() => {
          const p = ponto(valor, r - 6);
          const cor = valor >= limites.maximo ? COR.red : valor >= limites.prudencial ? "#c9772f" : valor >= limites.alerta ? COR.amber : COR.teal;
          return `<line x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" stroke="${COR.navy}" stroke-width="3.5" stroke-linecap="round"/>
            <circle cx="${cx}" cy="${cy}" r="8" fill="${COR.navy}"/>
            <text x="${cx}" y="${cy - 34}" text-anchor="middle" font-size="27" font-weight="700" fill="${cor}">${dec1.format(valor)}%</text>
            <text x="${cx}" y="${cy - 18}" text-anchor="middle" font-size="8.5" fill="${COR.muted}">da RCL ajustada</text>`;
        })();
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico medidor" role="img" aria-label="Despesa total com pessoal sobre a RCL">${faixas}${marcas}${agulha}</svg>`;
}

// ---------------------------------------------------------------------------
// Barras horizontais
// ---------------------------------------------------------------------------

export function barrasHorizontais(
  itens: Array<{ rotulo: string; valor: number | null; cor?: string; nota?: string }>,
  formato: (v: number) => string,
  opcoes: { largura?: number; alturaLinha?: number; larguraRotulo?: number } = {},
): string {
  if (itens.length === 0) return "";
  const W = opcoes.largura ?? 660, lh = opcoes.alturaLinha ?? 22, lr = opcoes.larguraRotulo ?? 230;
  const H = itens.length * lh + 6;
  const max = Math.max(...itens.map((i) => i.valor ?? 0)) || 1;
  const area = W - lr - 92;
  const linhas = itens
    .map((it, k) => {
      const y = k * lh + 4;
      const w = it.valor == null ? 0 : Math.max(2, (it.valor / max) * area);
      const rot = it.rotulo.length > 44 ? `${it.rotulo.slice(0, 42)}…` : it.rotulo;
      return `<text x="${lr - 8}" y="${y + lh / 2 + 3}" text-anchor="end" font-size="9" fill="${COR.ink}">${esc(rot)}</text>
        <rect x="${lr}" y="${y + 4}" width="${area}" height="${lh - 9}" rx="3" fill="${COR.wash}"/>
        ${it.valor == null ? "" : `<rect x="${lr}" y="${y + 4}" width="${w}" height="${lh - 9}" rx="3" fill="${it.cor ?? COR.teal}"/>`}
        <text x="${lr + area + 6}" y="${y + lh / 2 + 3}" font-size="9" font-weight="700" fill="${COR.ink}">${esc(it.valor == null ? "sem dado" : formato(it.valor))}</text>
        ${it.nota ? `<text x="${lr + area + 6}" y="${y + lh / 2 + 12}" font-size="7.5" fill="${COR.muted}">${esc(it.nota)}</text>` : ""}`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img">${linhas}</svg>`;
}

// ---------------------------------------------------------------------------
// Barra empilhada 100% com legenda
// ---------------------------------------------------------------------------

export function barraEmpilhada(partes: Array<{ rotulo: string; valor: number | null; cor: string }>, total?: number | null): string {
  const validas = partes.filter((p) => (p.valor ?? 0) > 0);
  const soma = total ?? validas.reduce((s, p) => s + (p.valor ?? 0), 0);
  if (!soma) return "";
  const W = 660, H = 40;
  let x = 0;
  const blocos = validas
    .map((p) => {
      const w = ((p.valor ?? 0) / soma) * W;
      const bloco = `<rect x="${x}" y="0" width="${w}" height="${H}" fill="${p.cor}"/>${w > 46 ? `<text x="${x + w / 2}" y="${H / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${dec0.format(((p.valor ?? 0) / soma) * 100)}%</text>` : ""}`;
      x += w;
      return bloco;
    })
    .join("");
  const legenda = validas
    .map(
      (p) => `<span class="leg"><i style="background:${p.cor}"></i>${esc(p.rotulo)} <b>${dec0.format(p.valor ?? 0)}</b></span>`,
    )
    .join("");
  return `<div class="empilhada"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="grafico barra100" role="img"><clipPath id="cp${W}${H}${validas.length}"><rect width="${W}" height="${H}" rx="8"/></clipPath><g clip-path="url(#cp${W}${H}${validas.length})">${blocos}</g></svg><div class="legenda">${legenda}</div></div>`;
}

// ---------------------------------------------------------------------------
// Rosca
// ---------------------------------------------------------------------------

export function rosca(parte: number | null, rotuloCentro: string, cor = COR.navy): string {
  const W = 170, cx = 85, cy = 85, r = 64, esp = 24;
  if (parte == null) return `<svg viewBox="0 0 ${W} ${W}" class="grafico rosca"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COR.wash}" stroke-width="${esp}"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" fill="${COR.muted}">sem dado</text></svg>`;
  const f = Math.max(0, Math.min(100, parte)) / 100;
  const c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 ${W} ${W}" class="grafico rosca" role="img">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COR.wash}" stroke-width="${esp}"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${cor}" stroke-width="${esp}" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${cx} ${cy})"/>
    <text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="24" font-weight="700" fill="${COR.navy}">${dec0.format(parte)}%</text>
    <text x="${cx}" y="${cy + 21}" text-anchor="middle" font-size="8.5" fill="${COR.muted}">${esc(rotuloCentro)}</text>
  </svg>`;
}

// ---------------------------------------------------------------------------
// CAGED: admissões para cima, desligamentos para baixo, saldo em linha
// ---------------------------------------------------------------------------

export function graficoCaged(meses: Array<{ competencia: string; admissoes: number; desligamentos: number; saldo: number }>): string {
  if (meses.length === 0) return "";
  const W = 660, H = 220, ml = 40, mr = 10, mt = 14, mb = 26;
  const iw = W - ml - mr, ih = H - mt - mb;
  const max = Math.max(...meses.map((m) => Math.max(m.admissoes, m.desligamentos))) * 1.1 || 1;
  const zero = mt + ih / 2;
  const esc1 = (v: number) => (v / max) * (ih / 2);
  const passo = iw / meses.length;
  const bw = passo * 0.36;
  const barras = meses
    .map((m, i) => {
      const x = ml + passo * i + passo / 2;
      return `<rect x="${x - bw}" y="${zero - esc1(m.admissoes)}" width="${bw}" height="${esc1(m.admissoes)}" fill="${COR.teal}" rx="1.5"/>
        <rect x="${x}" y="${zero}" width="${bw}" height="${esc1(m.desligamentos)}" fill="${COR.gold}" rx="1.5"/>
        ${i % 2 === 0 ? `<text x="${x}" y="${H - 8}" text-anchor="middle" font-size="7.5" fill="${COR.muted}">${esc(mesCurto(m.competencia))}</text>` : ""}`;
    })
    .join("");
  const pts = meses.map((m, i) => `${ml + passo * i + passo / 2},${zero - esc1(m.saldo)}`).join(" ");
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img" aria-label="Admissões e desligamentos mensais">
    <line x1="${ml}" x2="${W - mr}" y1="${zero}" y2="${zero}" stroke="${COR.muted}" stroke-width="0.8"/>
    <text x="${ml - 5}" y="${mt + 8}" text-anchor="end" font-size="8" fill="${COR.muted}">${dec0.format(max)}</text>
    <text x="${ml - 5}" y="${zero + 3}" text-anchor="end" font-size="8" fill="${COR.muted}">0</text>
    <text x="${ml - 5}" y="${mt + ih}" text-anchor="end" font-size="8" fill="${COR.muted}">${dec0.format(max)}</text>
    ${barras}
    <polyline points="${pts}" fill="none" stroke="${COR.navy}" stroke-width="1.8"/>
  </svg>`;
}

// ---------------------------------------------------------------------------
// Linha do tempo das contratações
// ---------------------------------------------------------------------------

export function linhaDoTempo(
  itens: Array<{ data: string; fim: string | null; faixa: string; cor: string; rotulo: string }>,
  faixas: string[],
  inicio: string,
  fim: string,
): string {
  if (itens.length === 0 || faixas.length === 0) return "";
  const W = 660, lr = 208, mt = 22, lh = 30, mr = 12;
  const H = mt + faixas.length * lh + 22;
  const t0 = new Date(`${inicio}T00:00:00Z`).getTime();
  const t1 = new Date(`${fim}T00:00:00Z`).getTime();
  const x = (iso: string) => lr + ((new Date(`${iso.slice(0, 10)}T00:00:00Z`).getTime() - t0) / (t1 - t0)) * (W - lr - mr);
  const anoI = Number(inicio.slice(0, 4)), anoF = Number(fim.slice(0, 4));
  const anos = Array.from({ length: anoF - anoI + 1 }, (_, i) => anoI + i);
  const grade = anos
    .map((a) => {
      const xi = x(`${a}-01-01`);
      return xi < lr ? "" : `<line x1="${xi}" x2="${xi}" y1="${mt - 6}" y2="${H - 18}" stroke="${COR.line}"/><text x="${xi + 3}" y="${mt - 9}" font-size="9" fill="${COR.muted}">${a}</text>`;
    })
    .join("");
  const hoje = `<line x1="${x(fim)}" x2="${x(fim)}" y1="${mt - 6}" y2="${H - 18}" stroke="${COR.red}" stroke-dasharray="3 2"/><text x="${x(fim) - 3}" y="${H - 6}" text-anchor="end" font-size="8" fill="${COR.red}">emissão</text>`;
  const rotulos = faixas
    .map((f, i) => `<rect x="0" y="${mt + i * lh}" width="${W}" height="${lh}" fill="${i % 2 ? "#fff" : COR.wash}" opacity=".6"/><text x="${lr - 8}" y="${mt + i * lh + lh / 2 + 3}" text-anchor="end" font-size="9" font-weight="700" fill="${COR.ink}">${esc(f)}</text>`)
    .join("");
  const marcas = itens
    .map((it) => {
      const i = faixas.indexOf(it.faixa);
      if (i < 0) return "";
      const cy = mt + i * lh + lh / 2;
      const x0 = Math.max(lr, x(it.data));
      const seg = it.fim ? `<line x1="${x0}" x2="${Math.min(W - mr, Math.max(x0, x(it.fim)))}" y1="${cy}" y2="${cy}" stroke="${it.cor}" stroke-width="5" stroke-linecap="round" opacity=".45"/>` : "";
      return `${seg}<circle cx="${x0}" cy="${cy}" r="5.5" fill="${it.cor}" stroke="#fff" stroke-width="1.5"><title>${esc(it.rotulo)}</title></circle>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img" aria-label="Linha do tempo das contratações">${rotulos}${grade}${marcas}${hoje}</svg>`;
}

// ---------------------------------------------------------------------------
// Mini barras verticais (contratações por ano)
// ---------------------------------------------------------------------------

export function miniBarras(itens: Array<{ rotulo: string; valor: number; destaque?: number }>, alturaPx = 110): string {
  if (itens.length === 0) return "";
  const W = 300, H = alturaPx, mb = 18, mt = 14;
  const max = Math.max(...itens.map((i) => i.valor)) || 1;
  const passo = W / itens.length;
  const bw = passo * 0.5;
  return `<svg viewBox="0 0 ${W} ${H}" class="grafico" role="img">${itens
    .map((it, i) => {
      const h = (it.valor / max) * (H - mb - mt);
      const hd = it.destaque != null ? (it.destaque / max) * (H - mb - mt) : 0;
      const x = passo * i + (passo - bw) / 2;
      return `<rect x="${x}" y="${H - mb - h}" width="${bw}" height="${h}" fill="${COR.mint}" rx="2"/>
        ${it.destaque != null ? `<rect x="${x}" y="${H - mb - hd}" width="${bw}" height="${hd}" fill="${COR.navy}" rx="2"/>` : ""}
        <text x="${x + bw / 2}" y="${H - mb - h - 4}" text-anchor="middle" font-size="9" font-weight="700" fill="${COR.ink}">${dec0.format(it.valor)}</text>
        <text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="9" fill="${COR.muted}">${esc(it.rotulo)}</text>`;
    })
    .join("")}</svg>`;
}
