import type { Argumento, DossieFolha, Prestador } from "./dossie-folha";
import {
  COR,
  barraEmpilhada,
  barrasHorizontais,
  brlCurto,
  esc,
  graficoCaged,
  graficoMensal,
  graficoSerieAnual,
  linhaDoTempo,
  medidorRcl,
  miniBarras,
  rosca,
} from "./dossie-folha-graficos";
import { ROTULO_CATEGORIA, ROTULO_ORGAO, type AchadoFolha, type CategoriaFolha, type TipoOrgao } from "./pncp-folha";

/**
 * Dossiê da Folha — HTML de impressão.
 *
 * Arquitetura das duas velocidades, como nos outros dossiês: `section.page`
 * de altura fixa para a capa e o sumário, `section.flow` para o que cresce com
 * o município (contratações achadas, séries). A completude é conferida no PDF:
 * cada achado do PNCP vira uma `tr.contratacao`, e o gerador confere que todas
 * chegaram ao papel.
 *
 * A regra editorial deste documento: **ele é peça de prospecção, não de
 * auditoria**. Diz o que a fonte sustenta, com a fonte ao lado, e para no
 * ponto em que a afirmação depende de documento que só a prefeitura tem — aí
 * vira pergunta da lista final.
 */

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dec2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const n0 = (v: number | null | undefined) => (v == null ? "—" : inteiro.format(v));
const pc = (v: number | null | undefined, casas = 1) => (v == null ? "—" : `${casas === 2 ? dec2.format(v) : dec1.format(v)}%`);
const brl = (v: number | null | undefined) => (v == null ? "—" : `R$ ${dec2.format(v)}`);
const brl0 = (v: number | null | undefined) => (v == null ? "—" : `R$ ${inteiro.format(v)}`);

function data(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return d && m && a ? `${d}/${m}/${a}` : "—";
}

const COR_CATEGORIA: Record<CategoriaFolha, string> = {
  terceirizacao: COR.red,
  assessoria: "#c9772f",
  mao_de_obra: "#8a5a12",
  sistema: COR.navy,
  erp: COR.teal,
  previdencia: COR.gold,
  consignado: "#7a6bb0",
  banco: COR.gray,
};

const COR_ORGAO: Record<TipoOrgao, string> = {
  prefeitura: COR.navy,
  camara: COR.gold,
  fundo: COR.teal,
  previdencia: "#7a6bb0",
  consorcio: COR.red,
  autarquia: COR.mint,
  outro: COR.gray,
};

export type Publico = "prefeitura" | "equipe";

/** O papel do fornecedor, dito para quem lê. O gestor não lê "concorrente". */
const ROTULO_PAPEL: Record<Publico, Record<string, { texto: string; classe: string }>> = {
  equipe: {
    concorrente: { texto: "concorrente direto", classe: "t-ruim" },
    tecnologia: { texto: "fornecedor de tecnologia", classe: "t-neutro" },
    adjacente: { texto: "serviço adjacente", classe: "t-calmo" },
  },
  prefeitura: {
    concorrente: { texto: "serviço administrativo", classe: "t-neutro" },
    tecnologia: { texto: "sistema", classe: "t-neutro" },
    adjacente: { texto: "serviço relacionado", classe: "t-calmo" },
  },
};

// Variável de módulo, e não parâmetro em cada função: as partes do documento
// são muitas e todas leem o mesmo público. É ajustada no início de cada geração.
let PUBLICO: Publico = "prefeitura";
const paraEquipe = () => PUBLICO === "equipe";
const veredito = (d: DossieFolha) => (paraEquipe() ? d.veredito : d.vereditoPrefeitura);

const SELO_SITUACAO: Record<DossieFolha["situacao"], string> = {
  ocupado: "s-ocupado",
  tecnologia: "s-tecnologia",
  aberto: "s-aberto",
  indeterminado: "s-indeterminado",
};

export interface DossieFolhaInput {
  dossie: DossieFolha;
  /** "prefeitura" (padrão) vai à mesa do gestor; "equipe" leva o anexo comercial. */
  publico?: Publico;
  geradoEm?: Date;
  logoDataUri?: string | null;
  responsavel?: string;
}

function kpi(valor: string, rotulo: string, nota = ""): string {
  return `<div class="kpi"><b>${esc(valor)}</b><span>${esc(rotulo)}</span>${nota ? `<em>${esc(nota)}</em>` : ""}</div>`;
}

function parte(numero: string, titulo: string, sub: string): string {
  return `<header class="parte"><span class="num">Parte ${numero}</span><h2 class="secao">${esc(titulo)}</h2><p class="secao-sub">${sub}</p></header>`;
}

function fonte(t: string): string {
  return `<p class="fonte">Fonte: ${esc(t)}</p>`;
}

// ---------------------------------------------------------------------------
// Parte I — quem já faz
// ---------------------------------------------------------------------------

function linhaAchado(a: AchadoFolha): string {
  const valor = a.fornecedores.reduce((s, f) => s + f.valor, 0) || a.valorHomologado || a.valorEstimado;
  const status =
    a.vigente === true
      ? `<span class="tag t-ruim">em vigor até ${data(a.vigenciaFim)}</span>`
      : a.vigente === false
        ? `<span class="tag t-calmo">encerrado em ${data(a.vigenciaFim)}</span>`
        : `<span class="tag t-neutro">sem contrato publicado</span>`;
  const objeto = a.objeto.length > 230 ? `${a.objeto.slice(0, 228)}…` : a.objeto;
  return `<tr class="contratacao">
    <td class="dt">${data(a.publicadaEm)}<span class="micro">${esc(a.modalidade)}</span></td>
    <td><span class="dot" style="background:${COR_ORGAO[a.tipoOrgao]}"></span><b>${esc(ROTULO_ORGAO[a.tipoOrgao])}</b><span class="micro">${esc(a.unidade || a.orgao)}</span></td>
    <td class="obj">${esc(objeto)}<span class="micro">${esc(a.amparo ?? "")}${a.amparo ? " · " : ""}<a href="${esc(a.link)}">${esc(a.controle || "PNCP")}</a></span></td>
    <td>${a.fornecedores.length ? a.fornecedores.map((f) => `<b>${esc(f.nome)}</b><span class="micro">${esc(f.documento)}${f.perfil?.municipio ? ` · ${esc(f.perfil.municipio)}/${esc(f.perfil.uf ?? "")}` : ""}</span>${paraEquipe() && f.perfil?.segmento ? `<span class="tag t-ruim">CNAE do segmento</span>` : ""}`).join("") : `<span class="sub">não publicado no PNCP</span>`}</td>
    <td class="num"><b>${brlCurto(valor)}</b></td>
    <td class="num">${status}</td>
  </tr>`;
}

function blocoCategoria(g: DossieFolha["porCategoria"][number]): string {
  const papel = ROTULO_PAPEL[PUBLICO][g.papel];
  return `<div class="cat-bloco">
    <h3 class="cat-titulo"><span class="sw" style="background:${COR_CATEGORIA[g.categoria]}"></span>${esc(g.rotulo)}
      <span class="tag ${papel.classe}">${papel.texto}</span><span class="conta">${g.achados.length} contratação(ões)</span></h3>
    <table class="lista">
      <thead><tr><th>Publicação</th><th>Órgão</th><th>Objeto</th><th>Fornecedor</th><th class="num">Valor</th><th class="num">Contrato</th></tr></thead>
      <tbody>${g.achados.map(linhaAchado).join("")}</tbody>
    </table>
  </div>`;
}

function linhaPrestador(p: Prestador): string {
  const papel = ROTULO_PAPEL[PUBLICO][p.papel];
  return `<tr>
    <td><b>${esc(p.nome)}</b><span class="micro">${esc(p.documento)}</span></td>
    <td><span class="tag ${papel.classe}">${papel.texto}</span><span class="micro">${esc(p.categorias.join(" · "))}</span></td>
    <td>${esc(p.orgaos.join(", "))}</td>
    <td class="num">${n0(p.contratacoes)}</td>
    <td class="num"><b>${brlCurto(p.valor || null)}</b></td>
    <td class="num">${data(p.ultima)}</td>
  </tr>`;
}

function cartaoPrestador(f: AchadoFolha["fornecedores"][number], informado: boolean): string {
  const p = f.perfil;
  return `<div class="prestador">
    <div class="prestador-topo">
      <div><span class="selo-mini">${informado ? (paraEquipe() ? "informado pela equipe" : "prestador atual") : "contrato publicado"}</span>
      <h3>${esc(p?.razaoSocial || f.nome)}</h3>
      <p class="micro">CNPJ ${esc(f.documento.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5"))}${p?.nomeFantasia ? ` · ${esc(p.nomeFantasia)}` : ""}${p?.municipio ? ` · sede em ${esc(p.municipio)}/${esc(p.uf ?? "")}` : ""}${p?.abertura ? ` · aberta em ${data(p.abertura)}` : ""}</p></div>
      ${paraEquipe() && p?.segmento ? `<span class="tag t-ruim">CNAE do segmento (${p.segmento})</span>` : ""}
    </div>
    ${
      p
        ? `<table><tbody>
      <tr><td>Atividade principal</td><td><b>${esc(p.cnaePrincipal ?? "")}</b> — ${esc(p.cnaePrincipalDescricao ?? "")}</td></tr>
      ${p.cnaesDoSegmento.length ? `<tr><td>Atividades ligadas a folha e gestão</td><td>${p.cnaesDoSegmento.map((c) => `${esc(c.codigo)} — ${esc(c.descricao)}`).join("<br>")}</td></tr>` : ""}
      <tr><td>Situação na Receita</td><td>${esc(p.situacao ?? "—")}</td></tr>
    </tbody></table>`
        : `<p class="micro">Perfil na Receita não disponível nesta emissão.</p>`
    }
  </div>`;
}

function parteQuemFaz(d: DossieFolha): string {
  const v = d.pncp?.varredura;
  const achados = d.pncp?.achados ?? [];
  const publicados = achados.filter((a) => a.origem !== "informado");
  const informados = achados.filter((a) => a.origem === "informado");
  const ver = veredito(d);
  const inicio = `${v?.anoInicial ?? 2023}-01-01`;
  const fim = d.geradoEm.slice(0, 10);
  const faixas = [...new Set(publicados.map((a) => ROTULO_CATEGORIA[a.categoria]))];
  const tempo = linhaDoTempo(
    publicados.map((a) => ({
      data: a.vigenciaInicio ?? a.publicadaEm,
      fim: a.vigenciaFim,
      faixa: ROTULO_CATEGORIA[a.categoria],
      cor: COR_ORGAO[a.tipoOrgao],
      rotulo: `${ROTULO_ORGAO[a.tipoOrgao]} · ${a.objeto.slice(0, 80)}`,
    })),
    faixas,
    inicio,
    fim,
  );
  const orgaosNaLegenda = [...new Set(publicados.map((a) => a.tipoOrgao))];

  const cobertura = !v
    ? `<div class="ausencias"><h3>A busca não pôde ser feita</h3><p class="micro">O Portal Nacional de Contratações Públicas não respondeu nesta emissão.</p></div>`
    : paraEquipe()
      ? `<div class="duas c-cobertura">
      <div class="card">
        <h3>O tamanho da busca</h3>
        <table><tbody>
          <tr><td>Contratações da prefeitura varridas (${v.anoInicial}–${v.anoFinal})</td><td class="num"><b>${n0(v.contratacoes)}</b></td></tr>
          <tr><td>Delas, da administração direta</td><td class="num">${n0(v.contratacoesPrefeitura)}</td></tr>
          <tr><td>Inexigibilidades da prefeitura</td><td class="num ${v.inexigibilidadesPrefeitura === 0 ? "alerta" : ""}">${n0(v.inexigibilidadesPrefeitura)}</td></tr>
          <tr><td>A prefeitura publica contratos?</td><td class="num ${v.prefeituraPublicaContratos === false ? "alerta" : ""}">${v.prefeituraPublicaContratos == null ? "—" : v.prefeituraPublicaContratos ? "sim" : "não"}</td></tr>
          <tr><td>Contratos lidos · CNPJs conferidos na Receita</td><td class="num">${n0(v.contratosConsultados)} · ${n0(v.perfisConsultados)}</td></tr>
          <tr><td>Contratações que tocam a folha</td><td class="num"><b>${n0(publicados.length)}</b></td></tr>
        </tbody></table>
        <p class="micro" style="margin-top:.06in">Avisos da prefeitura por modalidade: ${v.prefeituraPorModalidade.map((m) => `${esc(m.modalidade)} (${n0(m.total)})`).join(" · ") || "nenhum"}.</p>
      </div>
      <div class="card">
        <h3>Publicações por ano <span class="leg-in"><i style="background:${COR.navy}"></i>administração direta <i style="background:${COR.mint}"></i>com fundos</span></h3>
        ${miniBarras(v.porAno.map((a) => ({ rotulo: String(a.ano), valor: a.total, destaque: a.prefeitura })), 130)}
      </div>
    </div>`
      : `<p class="txt">Pesquisamos as ${n0(v.contratacoes)} contratações que a prefeitura e seus fundos publicaram no Portal Nacional de Contratações Públicas (PNCP) desde ${v.anoInicial}, uma a uma, procurando qualquer serviço ligado à folha: processamento, assessoria de pessoal, sistema de RH, fornecimento de mão de obra, banco da folha e consignado.</p>`;

  const lacuna =
    paraEquipe() && d.lacunasPncp.length
      ? `<div class="lacuna">
    <h3>Por que a empresa da folha pode não aparecer no PNCP</h3>
    <p class="txt">${esc(d.lacunasPncp.map((m, i) => (i === 0 ? m[0].toUpperCase() + m.slice(1) : m)).join("; "))}. A empresa que cuida da folha costuma entrar por <b>inexigibilidade</b> (Art. 74, III — serviço técnico especializado), com objeto que não diz "folha": "serviços técnicos especializados", "assessoria administrativa", "fornecimento de mão de obra". Em Serra do Ramalho/BA foi assim que a Rocha Prime passou despercebida. O que a identifica é o <b>CNAE</b>: 78.20-5, 78.30-2, 70.20-4, 69.20-6, 82.11-3 ou 82.19-9.</p>
    <h4>Como confirmar em poucos minutos</h4>
    <ol class="lista-num">${d.comoConfirmar.map((c) => `<li><b>${esc(c.onde)}</b> — ${esc(c.como)}${c.link ? ` <a href="${esc(c.link)}">${esc(c.link.replace(/^https?:\/\//, ""))}</a>` : ""}</li>`).join("")}</ol>
  </div>`
      : "";

  const resumoCategorias = d.porCategoria.length
    ? `<div class="chips">${d.porCategoria
        .map((g) => `<div class="chip"><span class="sw" style="background:${COR_CATEGORIA[g.categoria]}"></span><b>${g.achados.length}</b>${esc(g.rotulo)}</div>`)
        .join("")}</div>`
    : "";

  return `<section class="flow">
  ${parte("I", paraEquipe() ? "Quem já cuida da folha" : "Quem presta serviço na folha hoje", paraEquipe() ? `Toda contratação publicada no PNCP pela prefeitura de ${esc(d.municipio)}, seus fundos e seu instituto de previdência desde ${v?.anoInicial ?? 2023}, lida objeto a objeto, e o CNAE de cada fornecedor de serviço conferido na Receita. O que toca a folha aparece abaixo com fornecedor e vigência.` : `As empresas contratadas pela prefeitura e seus fundos para serviços ligados à folha de pagamento, com o período de cada contrato.`)}

  <div class="veredito ${SELO_SITUACAO[d.situacao]}">
    <span class="selo">${esc(ver.selo)}</span>
    <h3>${esc(ver.titulo)}</h3>
    <p>${esc(ver.texto)}</p>
  </div>

  ${informados.flatMap((a) => a.fornecedores.map((f) => cartaoPrestador(f, true))).join("")}
  ${lacuna}
  ${cobertura}
  ${resumoCategorias}

  ${
    publicados.length
      ? `<div class="bloco">
    <h3 class="sub-h">Linha do tempo dos contratos</h3>
    <p class="txt">Cada ponto é uma contratação, na data em que começa. O traço mostra até quando vale o contrato, quando ele foi publicado. A cor indica o órgão.</p>
    ${tempo}
    <div class="legenda">${orgaosNaLegenda.map((o) => `<span class="leg"><i style="background:${COR_ORGAO[o]}"></i>${esc(ROTULO_ORGAO[o])}</span>`).join("")}</div>
  </div>`
      : `<div class="vazio"><h3>Nenhuma contratação ligada à folha publicada</h3><p>Em ${n0(v?.contratacoes)} contratações da prefeitura publicadas desde ${v?.anoInicial ?? 2023}, nenhuma trata de folha de pagamento, pessoal, sistema de RH, mão de obra, banco da folha, consignado ou eSocial.</p></div>`
  }

  ${
    d.prestadores.length
      ? `<div class="bloco">
    <h3 class="sub-h">${paraEquipe() ? "Os prestadores, um a um" : "As empresas, uma a uma"}</h3>
    <table class="lista">
      <thead><tr><th>Empresa</th><th>Serviço</th><th>Para quem</th><th class="num">Contratos</th><th class="num">Valor somado</th><th class="num">Último</th></tr></thead>
      <tbody>${d.prestadores.map(linhaPrestador).join("")}</tbody>
    </table>
    <p class="micro">Valor somado é o valor dos contratos publicados no período. Contrato de 12 meses renovado aparece uma vez por ano.</p>
  </div>`
      : ""
  }

  ${d.porCategoria.map((g) => ({ ...g, achados: g.achados.filter((a) => a.origem !== "informado") })).filter((g) => g.achados.length).map(blocoCategoria).join("")}

  ${
    paraEquipe() && d.amparos.length
      ? `<div class="card estreito">
    <h3>Como os órgãos daqui contrataram folha e sistema</h3>
    <table><tbody>${d.amparos.map((a) => `<tr><td>${esc(a.amparo)}</td><td class="num"><b>${n0(a.quantidade)}</b></td></tr>`).join("")}</tbody></table>
    <p class="micro">É o caminho que o setor de compras já conhece.</p>
  </div>`
      : ""
  }
  ${fonte("Portal Nacional de Contratações Públicas (PNCP) — contratações e contratos; Receita Federal (CNPJ), via BrasilAPI. Cada linha tem o link para conferência.")}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte II — o tamanho da folha
// ---------------------------------------------------------------------------

function parteTamanho(d: DossieFolha): string {
  const f = d.folha;
  const a = d.fiscal.atual;
  if (!a) {
    return `<section class="flow">${parte("II", "O tamanho da folha", "")}<div class="vazio"><h3>O SICONFI não devolveu o RGF</h3><p>Sem o Anexo 1 do Relatório de Gestão Fiscal não há como medir a folha por esta fonte. O número vai para a lista de documentos a pedir.</p></div></section>`;
  }
  const limites = { alerta: f.limiteAlerta, prudencial: f.limitePrudencial, maximo: f.limiteMaximo };
  const composicao = [
    { rotulo: "Pessoal ativo", valor: a.pessoalAtivo },
    { rotulo: "  Vencimentos, vantagens e variáveis", valor: a.vencimentos },
    { rotulo: "  Obrigações patronais", valor: a.obrigacoesPatronais },
    { rotulo: "Pessoal inativo e pensionistas", valor: a.inativosPensionistas },
    { rotulo: "Terceirização ou contratação indireta (art. 18, §1º)", valor: a.terceirizacaoSubstitutiva },
  ];
  return `<section class="flow">
  ${parte("II", paraEquipe() ? "O tamanho da folha" : "Quanto custa a folha", `Quanto ${esc(d.municipio)} gastou com pessoal nos 12 meses encerrados no ${esc(f.periodoAtual ?? "")}, mês a mês, e quanto isso pesa na receita do município, comparado aos limites da Lei de Responsabilidade Fiscal. Os números são os que a própria prefeitura informa ao Tesouro Nacional.`)}

  <div class="como-ler">
    <b>Como ler esta parte</b>
    <span><i>Receita corrente líquida (RCL)</i> — o que o município arrecada para o dia a dia, já descontadas as transferências obrigatórias.</span>
    <span><i>Despesa total com pessoal (DTP)</i> — salários, encargos, aposentadorias e terceirização de mão de obra, como a lei manda contar.</span>
    <span><i>Limites da LRF</i> — a DTP pode chegar a ${pc(f.limiteMaximo, 0)} da RCL. A ${pc(f.limiteAlerta)} o Tribunal de Contas alerta; a ${pc(f.limitePrudencial)} começam as proibições.</span>
  </div>

  <div class="kpis">
    ${kpi(brlCurto(f.despesaAnual), "despesa bruta com pessoal em 12 meses")}
    ${kpi(brlCurto(f.mediaMensal), "por mês, em média")}
    ${kpi(pc(f.percentualRcl, 2), "da receita vai para pessoal", f.percentualRcl != null ? `R$ ${dec2.format(f.percentualRcl)} de cada R$ 100 · ${f.situacaoLrf.toLowerCase()}` : "")}
    ${kpi(f.folgaPrudencial == null ? "—" : brlCurto(Math.abs(f.folgaPrudencial)), f.folgaPrudencial != null && f.folgaPrudencial < 0 ? "por ano acima do limite prudencial" : "de folga até o limite prudencial")}
  </div>

  <div class="duas" style="grid-template-columns:1fr 1.25fr">
    <div class="card centro">
      <h3>Onde a folha está na régua da LRF</h3>
      ${medidorRcl(f.percentualRcl, limites)}
      <div class="legenda"><span class="leg"><i style="background:#cfe3d7"></i>regular</span><span class="leg"><i style="background:#f0d9a8"></i>alerta</span><span class="leg"><i style="background:#eab48a"></i>prudencial</span><span class="leg"><i style="background:#e3a3a1"></i>acima do máximo</span></div>
    </div>
    <div class="card">
      <h3>${paraEquipe() ? "A conta do Anexo 1" : "A conta, linha a linha"}</h3>
      <table><tbody>
        ${composicao.map((c) => `<tr><td>${c.rotulo.startsWith("  ") ? `<span class="ind">${esc(c.rotulo.trim())}</span>` : esc(c.rotulo)}</td><td class="num">${brl0(c.valor)}</td></tr>`).join("")}
        <tr class="destaque"><td><b>Despesa bruta com pessoal</b></td><td class="num"><b>${brl0(a.despesaBruta)}</b></td></tr>
        <tr><td>(−) Despesas não computadas (art. 19, §1º)</td><td class="num">${brl0(a.naoComputadas)}</td></tr>
        <tr><td><b>Despesa total com pessoal (DTP)</b></td><td class="num"><b>${brl0(a.dtp)}</b></td></tr>
        <tr><td>Receita corrente líquida ajustada</td><td class="num">${brl0(a.rclAjustada)}</td></tr>
        <tr><td>Limite prudencial (${pc(f.limitePrudencial)})</td><td class="num">${brl0(a.limitePrudencial)}</td></tr>
        <tr><td>Limite máximo (${pc(f.limiteMaximo)})</td><td class="num">${brl0(a.limiteMaximo)}</td></tr>
      </tbody></table>
      <p class="micro" style="margin-top:.06in">${esc(a.instituicao)} · ${esc(a.rotuloPeriodo)}${a.simplificado ? " · RGF simplificado" : ""}.</p>
    </div>
  </div>

  <div class="bloco">
    <h3 class="sub-h">A folha ano a ano</h3>
    <p class="txt">Barras: despesa bruta com pessoal nos 12 meses de cada exercício (azul-escuro, exercício fechado; verde, período em curso — marcado com *). Linha dourada: a despesa total com pessoal sobre a RCL ajustada, contra os três limites.${f.crescimentoFolha != null ? ` No último ano fechado a folha variou <b>${pc(f.crescimentoFolha)}</b>; a receita, <b>${pc(f.crescimentoRcl)}</b>.` : ""}</p>
    ${graficoSerieAnual(f.serie, limites)}
    <table class="lista compacta">
      <thead><tr><th>Exercício</th><th>Período</th><th class="num">Despesa bruta</th><th class="num">RCL ajustada</th><th class="num">DTP / RCL</th></tr></thead>
      <tbody>${d.fiscal.serie.map((s) => `<tr><td><b>${s.exercicio}</b></td><td>${esc(s.rotuloPeriodo)}</td><td class="num">${brl0(s.despesaBruta)}</td><td class="num">${brl0(s.rclAjustada)}</td><td class="num"><b>${pc(s.dtpPercentual, 2)}</b></td></tr>`).join("")}</tbody>
    </table>
  </div>

  <div class="bloco">
    <h3 class="sub-h">Mês a mês, nos últimos 12 meses</h3>
    <p class="txt">Azul: pessoal ativo. Dourado: o restante da despesa bruta — inativos, pensionistas e terceirização ou contratação indireta. A barra verde é o mês que passa de 35% acima da média: em geral o décimo terceiro e o terço de férias, que dobram a folha num mês só. É a semana em que um processamento sem conferência mais erra.</p>
    ${graficoMensal(f.mesesAtual)}
  </div>

  ${fonte(`SICONFI/Tesouro Nacional — RGF Anexo 1 (Poder Executivo), ${d.fiscal.serie.map((s) => s.rotuloPeriodo).join("; ")}`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte III — composição
// ---------------------------------------------------------------------------

function parteComposicao(d: DossieFolha): string {
  const dca = d.fiscal.dca;
  const ant = d.fiscal.dcaAnterior;
  if (!dca) return "";
  const variacao = (atual: number | null, anterior: number | null | undefined) =>
    atual != null && anterior ? `${atual >= anterior ? "+" : ""}${dec1.format((atual / anterior - 1) * 100)}%` : "—";
  const elementos = dca.elementosPessoal.slice(0, 12);
  const linhasTerceiros: Array<[string, number | null, number | null | undefined, string]> = [
    ["Terceirização que substitui servidor (34)", dca.terceirizacaoElemento34, ant?.terceirizacaoElemento34, "entra no limite de pessoal"],
    ["Contratação por tempo determinado (04)", dca.contratacaoTemporaria, ant?.contratacaoTemporaria, "vínculo temporário"],
    ["Outros serviços de terceiros — pessoa jurídica (39)", dca.servicosTerceirosPJ, ant?.servicosTerceirosPJ, "onde mora um contrato de folha"],
    ["Outros serviços de terceiros — pessoa física (36)", dca.servicosTerceirosPF, ant?.servicosTerceirosPF, "prestador autônomo"],
    ["Serviços de consultoria (35)", dca.consultoria, ant?.consultoria, ""],
    ["Serviços de tecnologia da informação (40)", dca.tic, ant?.tic, "sistemas, inclusive de folha"],
  ];
  return `<section class="flow">
  ${parte("III", "Para onde vai o dinheiro da folha", `A despesa de ${dca.exercicio} detalhada, do balanço anual que o município entrega ao Tesouro: quanto foi salário, encargo, contrato temporário, sentença judicial — e quanto a prefeitura paga a empresas por serviços.`)}
  <div class="kpis">
    ${kpi(brlCurto(dca.pessoalEncargos), `pessoal e encargos sociais liquidados em ${dca.exercicio}`)}
    ${kpi(pc(dca.pessoalEncargos && dca.despesaTotal ? (dca.pessoalEncargos / dca.despesaTotal) * 100 : null), "da despesa total do município")}
    ${kpi(brlCurto(dca.contratacaoTemporaria), "em contratação por tempo determinado")}
    ${kpi(brlCurto(dca.servicosTerceirosPJ), "em serviços de terceiros, pessoa jurídica")}
  </div>
  <div class="bloco">
    <h3 class="sub-h">Pessoal e encargos, elemento a elemento</h3>
    ${barrasHorizontais(
      elementos.map((e) => ({
        rotulo: e.rotulo,
        valor: e.valor,
        cor: ["91", "92", "94"].includes(e.codigo) ? COR.red : e.codigo === "04" ? COR.gold : e.codigo === "34" ? "#c9772f" : COR.navy,
        nota: dca.pessoalEncargos ? `${dec1.format((e.valor / dca.pessoalEncargos) * 100)}% do grupo` : undefined,
      })),
      (v) => brlCurto(v),
      { alturaLinha: 26 },
    )}
    <div class="legenda"><span class="leg"><i style="background:${COR.navy}"></i>remuneração e encargos</span><span class="leg"><i style="background:${COR.gold}"></i>contrato temporário</span><span class="leg"><i style="background:#c9772f"></i>terceirização substitutiva</span><span class="leg"><i style="background:${COR.red}"></i>sentenças, indenizações e exercícios anteriores</span></div>
  </div>
  <div class="bloco">
    <h3 class="sub-h">Serviços que a prefeitura contrata de empresas e pessoas</h3>
    <table class="lista">
      <thead><tr><th>Elemento</th><th class="num">${dca.exercicio}</th><th class="num">${ant?.exercicio ?? "—"}</th><th class="num">Variação</th><th>Leitura</th></tr></thead>
      <tbody>${linhasTerceiros.map(([r, v, va, l]) => `<tr><td>${esc(r)}</td><td class="num"><b>${brl0(v)}</b></td><td class="num">${brl0(va ?? null)}</td><td class="num">${variacao(v, va)}</td><td class="sub">${esc(l)}</td></tr>`).join("")}</tbody>
    </table>
    <p class="micro">Serviço de processamento ou assessoria de folha não substitui servidor em cargo e se classifica como serviço de terceiros (39), fora do limite de pessoal. Terceirização de mão de obra que faz o trabalho de um cargo efetivo vai para o elemento 34 e conta no limite (LRF, art. 18, §1º).</p>
  </div>
  ${fonte(`SICONFI/Tesouro Nacional — DCA, Anexo I-D, despesas liquidadas, ${[dca.exercicio, ant?.exercicio].filter(Boolean).join(" e ")}`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte IV — quem está na folha
// ---------------------------------------------------------------------------

function parteVinculos(d: DossieFolha): string {
  const v = d.vinculos;
  const c = d.mercado.censo;
  const mg = d.magisterio;
  return `<section class="flow">
  ${parte("IV", "Quem está na folha", "Quantas pessoas a folha paga e com que tipo de vínculo. Não existe base pública com a folha nome a nome; este diagnóstico cruza três fontes oficiais — o cadastro de empresas do IBGE, o Censo e as informações da educação enviadas ao MEC.")}
  <div class="kpis">
    ${kpi(n0(v.holeriteEstimado), "contracheques por mês, estimados", v.fonteHolerite)}
    ${kpi(v.custoMedioMensal == null ? "—" : brlCurto(v.custoMedioMensal), "custo médio mensal por vínculo", "pessoal ativo ÷ vínculos ÷ 13")}
    ${kpi(n0(v.magisterio), "vínculos do magistério no SIOPE", mg ? `remuneração de ${mg.ano}` : "")}
    ${kpi(n0(v.estatutariosCenso), "moradores servidores estatutários", "Censo 2022")}
  </div>
  ${
    c?.setorPublico
      ? `<div class="bloco">
    <h3 class="sub-h">Os moradores que trabalham no setor público, por vínculo</h3>
    <p class="txt">O Censo 2022 conta quem mora no município e trabalha no setor público — prefeitura, estado ou União —, pela natureza do vínculo. O contratado sem carteira nem estatuto é a contratação direta típica da prefeitura: o vínculo mais frágil da folha e o que mais gera passivo.</p>
    ${barraEmpilhada(
      [
        { rotulo: "Estatutário", valor: c.estatutarios, cor: COR.navy },
        { rotulo: "Com carteira assinada", valor: c.publicoComCarteira, cor: COR.teal },
        { rotulo: "Sem carteira nem estatuto", valor: c.publicoSemCarteira, cor: COR.gold },
        { rotulo: "Militar", valor: c.militares, cor: COR.gray },
      ],
      null,
    )}
  </div>`
      : ""
  }
  ${
    mg
      ? `<div class="duas">
    <div class="card">
      <h3>O magistério na folha (SIOPE ${mg.ano})</h3>
      ${barraEmpilhada(
        [
          { rotulo: "Efetivos", valor: mg.efetivos, cor: COR.navy },
          { rotulo: "Temporários", valor: mg.temporarios, cor: COR.gold },
          { rotulo: "Outro vínculo", valor: Math.max(0, mg.magisterioDeclarado - mg.efetivos - mg.temporarios), cor: COR.gray },
        ],
        null,
      )}
      <table style="margin-top:.08in"><tbody>
        <tr><td>Profissionais do magistério declarados</td><td class="num"><b>${n0(mg.magisterioDeclarado)}</b></td></tr>
        <tr><td>Demais profissionais da educação</td><td class="num">${n0(mg.outros)}</td></tr>
        <tr><td>Mediana da remuneração (proporcional a 40h)</td><td class="num">${mg.confiavel ? brl(mg.medianaMagisterio) : "não confiável"}</td></tr>
        <tr><td>Piso nacional do exercício</td><td class="num">${brl(mg.piso)}</td></tr>
        <tr class="${mg.abaixoDoPiso > 0 ? "destaque" : ""}"><td><b>Abaixo do piso</b></td><td class="num"><b>${n0(mg.abaixoDoPiso)} (${pc(mg.abaixoDoPisoPct)})</b></td></tr>
      </tbody></table>
    </div>
    <div class="card">
      <h3>Por que a educação pesa nesta conversa</h3>
      <p class="txt">A folha da educação é a maior fatia da folha municipal e a mais regulada: piso nacional com reajuste anual, hora-atividade de um terço da jornada, e no mínimo 70% do FUNDEB obrigatoriamente em remuneração. Cada uma dessas regras é um cálculo de folha que, errado, vira ação judicial ou glosa no tribunal de contas.</p>
      ${
        d.fundeb
          ? `<table style="margin-top:.08in"><tbody>
        <tr><td>Receita do FUNDEB em ${d.fundeb.exercicio}</td><td class="num"><b>${brlCurto(d.fundeb.total)}</b></td></tr>
        <tr><td>Mínimo de 70% para remuneração</td><td class="num"><b>${brlCurto(d.fundeb.minimoRemuneracao)}</b></td></tr>
        <tr><td>Equivale a, da despesa bruta com pessoal</td><td class="num">${pc(d.folha.despesaAnual ? (d.fundeb.minimoRemuneracao / d.folha.despesaAnual) * 100 : null)}</td></tr>
      </tbody></table>`
          : ""
      }
    </div>
  </div>`
      : ""
  }
  <p class="micro">Como ler os três números. O CEMPRE conta vínculos assalariados das unidades da administração pública instaladas no município (pode incluir órgão estadual com sede ali). O Censo conta pessoas residentes, onde quer que trabalhem. O SIOPE conta vínculos declarados pela própria rede de ensino — um professor com dois contratos são dois vínculos. Nenhum substitui a folha analítica, que está na lista de documentos a pedir.</p>
  ${fonte("IBGE — CEMPRE (SIDRA 9528) e Censo 2022 (SIDRA 10261); FNDE — SIOPE, remuneração do magistério; FNDE — receitas do FUNDEB")}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte V — a economia em volta
// ---------------------------------------------------------------------------

function parteEconomia(d: DossieFolha): string {
  const c = d.mercado.censo;
  const cempre = d.mercado.cempre;
  const e = d.economia;
  const secoes = (cempre?.secoes ?? []).filter((s) => (s.assalariados ?? 0) > 0).slice(0, 10);
  return `<section class="flow">
  ${parte("V", "O trabalho na cidade", `Quem trabalha em ${esc(d.municipio)}, em que tipo de vínculo, quanto ganha e quem emprega — e o peso da prefeitura nessa economia.`)}
  ${
    c
      ? `<div class="kpis">
    ${kpi(n0(c.ocupados), "pessoas ocupadas (14 anos ou mais)", "Censo 2022")}
    ${kpi(pc(c.taxaDesocupacao), "taxa de desocupação")}
    ${kpi(pc(c.informalidade, 0), "dos ocupados na informalidade")}
    ${kpi(brl0(c.rendimentoMedio), "rendimento médio do trabalho", c.rendimentoMediano ? `mediana ${brl0(c.rendimentoMediano)}` : "")}
  </div>
  <div class="bloco">
    <h3 class="sub-h">Como os ocupados trabalham</h3>
    ${barraEmpilhada(
      [
        { rotulo: "Setor público", valor: c.setorPublico, cor: COR.navy },
        { rotulo: "Privado com carteira", valor: c.privadoComCarteira, cor: COR.teal },
        { rotulo: "Privado sem carteira", valor: c.privadoSemCarteira, cor: COR.gold },
        { rotulo: "Conta própria", valor: c.contaPropria, cor: COR.mint },
        { rotulo: "Doméstico", valor: c.domesticos, cor: "#7a6bb0" },
        { rotulo: "Empregador", valor: c.empregadores, cor: COR.red },
        { rotulo: "Auxiliar familiar", valor: c.familiarAuxiliar, cor: COR.gray },
      ],
      c.ocupados,
    )}
    <p class="micro">Massa de rendimento do trabalho dos moradores: ${brlCurto(c.massaRendimentoMensal)} por mês (Censo 2022). Comparada à folha média mensal da prefeitura (${brlCurto(d.folha.mediaMensal)}), dá a medida de quanto o dia do pagamento municipal move a economia local.</p>
  </div>`
      : ""
  }
  ${
    cempre
      ? `<div class="duas" style="grid-template-columns:1.6fr 1fr">
    <div class="card">
      <h3>Quem emprega com carteira ou estatuto (CEMPRE ${cempre.ano})</h3>
      ${barrasHorizontais(
        secoes.map((s) => ({ rotulo: s.nome, valor: s.assalariados, cor: s.letra === "O" ? COR.navy : COR.mint })),
        (v) => inteiro.format(v),
        { largura: 430, larguraRotulo: 190, alturaLinha: 20 },
      )}
      <p class="micro">${n0(cempre.assalariados)} pessoas assalariadas em ${n0(cempre.unidades)} unidades locais; massa salarial de ${brlCurto(cempre.salariosMil != null ? cempre.salariosMil * 1000 : null)} no ano.</p>
    </div>
    <div class="card centro">
      <h3>Peso da administração pública</h3>
      ${rosca(e.participacaoPublicaMassa, "da massa salarial formal")}
      <p class="micro">e ${pc(e.participacaoPublicaEmprego, 0)} dos vínculos assalariados do município.</p>
    </div>
  </div>`
      : ""
  }
  ${
    d.mercado.caged.length
      ? `<div class="bloco">
    <h3 class="sub-h">O emprego formal mês a mês (Novo CAGED)</h3>
    <p class="txt">Verde: admissões. Dourado: desligamentos. Linha: saldo. Nos últimos 12 meses (${esc(e.janelaCaged ?? "")}): ${n0(e.admissoes12m)} admissões, ${n0(e.desligamentos12m)} desligamentos, saldo de <b>${e.saldo12m != null && e.saldo12m > 0 ? "+" : ""}${n0(e.saldo12m)}</b>. O CAGED só registra vínculo CLT — servidor estatutário não aparece aqui.</p>
    ${graficoCaged(d.mercado.caged)}
  </div>`
      : ""
  }
  ${
    cempre && paraEquipe()
      ? `<div class="bloco">
    <h3 class="sub-h">Quem do ramo está instalado na cidade</h3>
    <table class="lista">
      <thead><tr><th>Classe CNAE</th><th>Atividade</th><th class="num">Unidades locais</th><th class="num">Assalariados</th></tr></thead>
      <tbody>${cempre.classesDoRamo.map((k) => `<tr><td>${esc(k.codigo)}</td><td>${esc(k.nome)}</td><td class="num"><b>${n0(k.unidades)}</b></td><td class="num">${k.assalariados == null ? "sigilo" : n0(k.assalariados)}</td></tr>`).join("")}</tbody>
    </table>
    <p class="micro">"Sigilo" é a regra do IBGE para não identificar empresa: com uma ou duas unidades, o número de empregados não é divulgado.</p>
  </div>`
      : ""
  }
  ${fonte("IBGE — Censo 2022 (SIDRA 10261, 9517, 10289) e CEMPRE (SIDRA 9528); Novo CAGED via IPEADATA")}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte VI — a oportunidade (equipe) / pontos de atenção (prefeitura)
// ---------------------------------------------------------------------------

const ROTULO_TOM: Record<Publico, Record<Argumento["tom"], string>> = {
  equipe: { risco: "risco que a folha carrega", oportunidade: "oportunidade", contexto: "contexto" },
  prefeitura: { risco: "pede atenção", oportunidade: "a favor do município", contexto: "para saber" },
};

function argumentosDoPublico(d: DossieFolha): Argumento[] {
  return paraEquipe() ? d.argumentos : d.argumentos.filter((a) => !a.interno);
}

function cartaoArgumento(a: Argumento): string {
  return `<article class="arg a-${a.tom}">
    <div class="arg-topo"><span class="tom">${ROTULO_TOM[PUBLICO][a.tom]}</span>${a.destaque ? `<b>${esc(a.destaque)}</b>` : ""}</div>
    <h4>${esc(a.titulo)}</h4>
    <p>${esc(a.texto)}</p>
    <span class="micro">${esc(a.fonte)}</span>
  </article>`;
}

const ENTREGAS = [
  "Folha mensal, 13º e férias calculados e conferidos antes do pagamento",
  "eSocial, DCTFWeb e EFD-Reinf enviados no prazo, sem multa",
  "Piso do magistério e progressões aplicados conforme o plano de carreira",
  "Contratos temporários admitidos e encerrados com os registros certos",
  "Relatório mensal da despesa com pessoal contra os limites da LRF",
  "Margem consignável e convênios conferidos todo mês",
];

function parteOportunidade(d: DossieFolha): string {
  const s = d.simulacao;
  const args = argumentosDoPublico(d);
  if (!paraEquipe()) {
    return `<section class="flow">
  ${parte("VI", "Pontos de atenção", "O que os números das partes anteriores indicam para a gestão da folha: o que pede cuidado agora e o que joga a favor do município.")}
  <div class="args">${args.map(cartaoArgumento).join("")}</div>
  <div class="card" style="margin-top:.18in">
    <h3>O que uma gestão especializada da folha entrega</h3>
    <ul class="lista-simples duas-colunas">${ENTREGAS.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
  </div>
</section>`;
  }
  return `<section class="flow">
  ${parte("VI", "A oportunidade", "O que os números dizem para a conversa com o gestor: os riscos que a folha já carrega, o que joga a favor, e o tamanho de uma proposta.")}
  <div class="args">${args.map(cartaoArgumento).join("")}</div>
  ${
    s
      ? `<div class="bloco">
    <h3 class="sub-h">O tamanho de uma proposta</h3>
    <p class="txt">Base: <b>${n0(s.holerites)}</b> contracheques por mês (${esc(d.vinculos.fonteHolerite)}), em 13 folhas por ano. O valor por contracheque é <b>parâmetro de proposta, não preço de mercado apurado</b>.</p>
    <table class="lista">
      <thead><tr><th class="num">Por contracheque</th><th class="num">Por mês</th><th class="num">Por ano (13 folhas)</th><th class="num">Sobre a folha</th><th>Via de contratação provável</th></tr></thead>
      <tbody>${s.faixas.map((f) => `<tr><td class="num"><b>${brl(f.ticket)}</b></td><td class="num">${brl0(f.mensal)}</td><td class="num"><b>${brl0(f.anual)}</b></td><td class="num">${pc(f.percentualDaFolha, 2)}</td><td>${f.cabeNaDispensa ? "cabe na dispensa por valor (Art. 75, II)" : "acima da dispensa: inexigibilidade (Art. 74, III) ou licitação"}</td></tr>`).join("")}</tbody>
    </table>
    <p class="micro">Teto da dispensa por valor usado na comparação: ${brl(s.limiteDispensa)} (Decreto 11.871/2023, atualizado todo ano — conferir o vigente). Serviço contínuo: 12 meses, prorrogável até 10 anos (Lei 14.133/2021, arts. 106 e 107).</p>
  </div>`
      : ""
  }
  <div class="duas">
    <div class="card">
      <h3>Caminhos de contratação</h3>
      <table><tbody>
        <tr><td><b>Inexigibilidade</b> (Art. 74, III)</td><td class="sub">serviço técnico especializado, com notória especialização comprovada — a via mais usada pelo segmento</td></tr>
        <tr><td><b>Dispensa por valor</b> (Art. 75, II)</td><td class="sub">até o teto anual; pesquisa de preços e justificativa</td></tr>
        <tr><td><b>Pregão eletrônico</b></td><td class="sub">quando o objeto é tratado como serviço comum</td></tr>
      </tbody></table>
    </div>
    <div class="card">
      <h3>O que a proposta resolve</h3>
      <ul class="lista-simples">${ENTREGAS.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    </div>
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Parte VII — próximos passos
// ---------------------------------------------------------------------------

const DOCUMENTOS_A_PEDIR = [
  "Folha analítica do último mês fechado (todas as entidades)",
  "Resumo da folha dos últimos 12 meses, por tipo de vínculo",
  "Contrato vigente do sistema de folha e de qualquer assessoria de pessoal",
  "Recibos de envio do eSocial (S-1200, S-1299) e da DCTFWeb",
  "Estatuto dos servidores, plano de cargos e lei do magistério",
  "Lei de reajuste do piso e tabela salarial vigente",
  "Relação de contratados temporários, com início e fim",
  "Convênio bancário da folha e convênios de consignação",
  "Se houver previdência própria: DRAA, CRP e relatório de compensação",
];

function parteProximos(d: DossieFolha): string {
  if (!paraEquipe()) {
    return `<section class="flow">
  ${parte("VII", "Próximos passos sugeridos", "Este diagnóstico foi feito só com dados públicos. Com os documentos abaixo, a folha pode ser conferida mês a mês, vínculo a vínculo.")}
  <div class="roteiro tres">
    <div><span>1</span><b>Apresentação do diagnóstico</b><p>Uma conversa com a gestão para passar pelos números deste documento e tirar dúvidas.</p></div>
    <div><span>2</span><b>Conferência de três folhas</b><p>Recálculo de três meses da folha em paralelo, com relatório de diferenças encontradas — sem mexer na rotina atual.</p></div>
    <div><span>3</span><b>Plano de ajuste</b><p>${d.folha.percentualRcl != null && d.folha.percentualRcl >= d.folha.limiteAlerta ? "Medidas para trazer a despesa com pessoal de volta aos limites da lei, com prazo e valor." : "Medidas para manter a folha dentro dos limites, com prazos de eSocial e piso em dia."}</p></div>
  </div>
  <div class="card" style="margin-top:.18in">
    <h3>Documentos para aprofundar o diagnóstico</h3>
    <ul class="checklist duas-colunas">${DOCUMENTOS_A_PEDIR.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
  </div>
</section>`;
  }
  const perguntas = [
    d.situacao === "ocupado" ? "Quando vence o contrato atual da folha, e a administração pretende prorrogá-lo?" : "Quem processa a folha hoje — equipe própria, empresa contratada ou o fornecedor do sistema?",
    "Qual sistema de folha está em uso, desde quando, e o contrato inclui suporte ao eSocial?",
    "Houve multa ou notificação da Receita por atraso no eSocial, DCTFWeb ou EFD-Reinf nos últimos dois anos?",
    "Quantos vínculos a folha tem hoje, por regime (estatutário, comissionado, temporário, CLT)?",
    "O município tem previdência própria (RPPS)? Quem calcula as contribuições e a compensação previdenciária?",
    "O piso do magistério do ano já foi aplicado? Há ação de diferença de piso em curso?",
    "Qual banco processa a folha, e o contrato prevê contrapartida financeira?",
  ];
  return `<section class="flow">
  ${parte("VII", "Próximos passos", "O que levar para a reunião: as perguntas que as bases públicas não respondem, e os documentos que transformam este levantamento numa proposta com número fechado.")}
  <div class="duas">
    <div class="card">
      <h3>Perguntas para o gestor</h3>
      <ol class="lista-num">${perguntas.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
    </div>
    <div class="card">
      <h3>Documentos a pedir</h3>
      <ul class="checklist">${DOCUMENTOS_A_PEDIR.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    </div>
  </div>
  <div class="roteiro">
    <div><span>1</span><b>Abrir pela folha da cidade</b><p>${d.economia.participacaoPublicaMassa != null ? `${pc(d.economia.participacaoPublicaMassa, 0)} do salário formal da cidade sai da administração pública.` : "O peso da folha municipal na economia da cidade."}</p></div>
    <div><span>2</span><b>Mostrar a régua da LRF</b><p>${d.folha.percentualRcl != null ? `${pc(d.folha.percentualRcl, 2)} da RCL hoje, ${d.folha.situacaoLrf.toLowerCase()}.` : "Onde a folha está contra os limites."}</p></div>
    <div><span>3</span><b>Nomear o risco</b><p>${esc(d.argumentos.find((a) => a.tom === "risco")?.titulo ?? "Os erros de folha que viram passivo.")}</p></div>
    <div><span>4</span><b>Propor o piloto</b><p>Três folhas conferidas em paralelo, com relatório de divergências — antes de assumir a folha.</p></div>
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Anexo — método
// ---------------------------------------------------------------------------

function parteMetodo(d: DossieFolha): string {
  if (!paraEquipe()) {
    return `<section class="flow">
  <header class="parte"><span class="num">Anexo</span><h2 class="secao">Como este diagnóstico foi feito</h2><p class="secao-sub">Todos os números vêm de bases públicas oficiais, e cada um pode ser conferido na fonte.</p></header>
  <div class="card">
    <h3>Fontes</h3>
    <ul class="lista-simples">${d.fontes.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
  </div>
  <div class="card" style="margin-top:.14in">
    <h3>O que este documento não substitui</h3>
    <ul class="lista-simples">
      <li>O número de pessoas na folha é estimado por fontes do IBGE; a folha analítica do município é a medida exata.</li>
      <li>Os valores do Relatório de Gestão Fiscal são os informados pela prefeitura ao Tesouro Nacional.</li>
      <li>Contrato publicado só no diário oficial ou no portal do município pode não aparecer na Parte I.</li>
    </ul>
  </div>
  ${d.ausencias.length ? `<div class="ausencias"><h3>Fontes que não responderam nesta emissão</h3><ul>${d.ausencias.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : ""}
</section>`;
  }
  return `<section class="flow">
  <header class="parte"><span class="num">Anexo</span><h2 class="secao">Método, fontes e limites</h2><p class="secao-sub">Como cada número foi obtido, para quem quiser conferir.</p></header>
  <div class="duas">
    <div class="card">
      <h3>Como o PNCP foi lido</h3>
      <p class="txt">A API de consultas do PNCP foi varrida pelo código IBGE do município em nove modalidades, de ${d.pncp?.varredura.anoInicial ?? 2023} até a emissão. Os contratos foram lidos em janelas curtas — em volta de cada aviso achado e no primeiro trimestre de cada ano —, e o CNPJ de cada fornecedor de serviço foi conferido na Receita.</p>
      <table><tbody>
        <tr><td><b>Assessoria e processamento de folha</b></td><td class="sub">objeto cita folha ou RH</td></tr>
        <tr><td><b>Assessoria administrativa e contábil</b></td><td class="sub">objeto vago de serviço técnico, ou fornecedor com CNAE do segmento</td></tr>
        <tr><td><b>Fornecimento de mão de obra</b></td><td class="sub">locação ou cessão de pessoal</td></tr>
        <tr><td><b>Sistema de folha / de gestão</b></td><td class="sub">software que nomeia folha, RH, ponto ou gestão pública</td></tr>
        <tr><td><b>Previdência, eSocial, consignado, banco</b></td><td class="sub">serviços em volta da folha</td></tr>
      </tbody></table>
      <p class="txt" style="margin-top:.06in"><b>CNAE do segmento</b>: principal em 78.10-8, 78.20-5, 78.30-2, 69.20-6, 70.20-4, 82.11-3 ou 82.19-9 (forte), ou duas secundárias nessa lista (médio). A régua saiu da Rocha Prime, que cuida da folha de Serra do Ramalho/BA sem nenhum contrato no PNCP com a palavra folha.</p>
    </div>
    <div class="card">
      <h3>Limites que o leitor deve conhecer</h3>
      <ul class="lista-simples">
        <li>Prefeitura que não publica inexigibilidade nem contrato no PNCP esconde justamente a empresa da folha. O dossiê detecta isso e manda conferir no TCM e no portal da transparência.</li>
        <li>A classificação lê o texto do objeto e o CNAE do fornecedor. Cada linha tem o link para conferência.</li>
        <li>Os vínculos são estimados por fontes externas; a folha analítica é a única medida exata.</li>
        <li>O RGF é declaratório.</li>
        <li>Os valores por contracheque da simulação são parâmetro, não preço de mercado.</li>
      </ul>
    </div>
  </div>
  ${d.ausencias.length ? `<div class="ausencias"><h3>O que não veio nesta emissão</h3><ul>${d.ausencias.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : ""}
  <div class="card">
    <h3>Fontes</h3>
    <ul class="lista-simples">${d.fontes.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
    ${d.pncp && d.pncp.varredura.duracaoMs > 5000 ? `<p class="micro">Varredura do PNCP concluída em ${inteiro.format(Math.round(d.pncp.varredura.duracaoMs / 1000))} s.</p>` : ""}
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Documento
// ---------------------------------------------------------------------------

function numeroExplicado(valor: string, rotulo: string, explicacao: string): string {
  return `<div class="nx"><b>${esc(valor)}</b><span>${esc(rotulo)}</span><p>${explicacao}</p></div>`;
}

export function generateDossieFolhaHtml(input: DossieFolhaInput): string {
  PUBLICO = input.publico ?? "prefeitura";
  const d = input.dossie;
  const geradoEm = input.geradoEm ?? new Date(d.geradoEm);
  const responsavel = input.responsavel ?? "Adriel Tavares";
  const dataEmissao = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(geradoEm);
  const marca = input.logoDataUri ? `<img src="${input.logoDataUri}" alt="" style="width:.42in;height:.42in;border-radius:8px">` : "";
  const f = d.folha;
  const ver = veredito(d);
  const atencao = argumentosDoPublico(d).filter((a) => a.tom === "risco").slice(0, 4);
  // Primeiro o que de fato favorece o município; depois o contexto que ajuda a ler.
  const aFavor = [
    ...argumentosDoPublico(d).filter((a) => a.tom === "oportunidade"),
    ...argumentosDoPublico(d).filter((a) => a.tom === "contexto"),
  ].slice(0, 3);

  const nxRcl =
    f.percentualRcl != null
      ? `De cada <b>R$ 100</b> que o município arrecada para o dia a dia, <b>R$ ${dec2.format(f.percentualRcl)}</b> vão para salários e encargos. A lei permite até R$ ${inteiro.format(f.limiteMaximo)}.`
      : "O Tesouro não devolveu o percentual nesta emissão.";
  const nxFolha = f.despesaAnual != null ? `Em 12 meses, até o ${esc(f.periodoAtual ?? "")}. É <b>${brlCurto(f.mediaMensal)}</b> por mês, em média.` : "O Tesouro não devolveu a despesa nesta emissão.";
  const nxPessoas =
    d.vinculos.holeriteEstimado != null
      ? `Pessoas que recebem pela folha da administração pública todo mês (estimativa pelo cadastro de empresas do IBGE).`
      : "Sem estimativa nesta emissão.";
  const nxEconomia =
    d.economia.participacaoPublicaMassa != null
      ? `De todo o salário formal pago na cidade, essa parte sai da administração pública. Atraso ou erro na folha chega ao comércio no mesmo mês.`
      : "Sem dado do IBGE nesta emissão.";

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>${paraEquipe() ? "Dossiê da Folha" : "Diagnóstico da Folha"} — ${esc(d.municipio)}/${esc(d.uf)}</title>
<style>${CSS.replace("__RODAPE__", `${paraEquipe() ? "Dossiê da Folha · uso interno" : "Diagnóstico da folha de pagamento"} · ${d.municipio.replace(/"/g, "")} — ${d.uf}`)}</style></head><body>

<section class="page cover">
  <div class="cover-top">
    <div style="display:flex;align-items:center;gap:.13in">${marca}<div><div class="marca">Global Sync</div><div class="marca-sub">Global Company Consultorias</div></div></div>
    <span class="conf">${paraEquipe() ? "Uso interno da equipe · confidencial" : "Diagnóstico municipal"}</span>
  </div>
  <div class="cover-mid">
    <span class="cover-tag">${paraEquipe() ? "Terceirização da folha · levantamento" : "Gestão da folha de pagamento"}</span>
    <h1>Diagnóstico da folha\nde pagamento</h1>
    <p class="cover-sub">${paraEquipe() ? "Quem já processa a folha, quanto ela custa e pesa na receita, quem está nela e que mercado de trabalho a cerca — o levantamento que antecede a proposta." : "Quanto a folha custa, como ela pesa nas contas do município e na economia da cidade, e os pontos que pedem atenção — com dados oficiais."}</p>
    <div class="cover-muni"><em>Município</em><b>${esc(d.municipio)} — ${esc(d.uf)}</b></div>
    <div class="cover-hero" data-capa-destaque>
      <em>Gasto com pessoal em 12 meses</em>
      <div class="val"><b>${brlCurto(f.despesaAnual)}</b><i>${esc(f.periodoAtual ? `até o ${f.periodoAtual}` : "últimos 12 meses")}</i></div>
      <p>${esc(ver.titulo)}.</p>
    </div>
    <div class="cover-stats">
      <div class="cover-stat"><b>${pc(f.percentualRcl)}</b><span>da receita vai para pessoal (limite: ${pc(f.limiteMaximo, 0)})</span></div>
      <div class="cover-stat"><b>${n0(d.vinculos.holeriteEstimado)}</b><span>pessoas na folha por mês, estimadas</span></div>
    </div>
  </div>
  <div class="cover-bot">
    <div><b>${esc(responsavel)} · Responsável Técnico</b>Global Company Consultorias</div>
    <div style="text-align:right"><b>Emitido em ${esc(dataEmissao)}</b>Tesouro Nacional · IBGE · PNCP · MEC · Ministério do Trabalho</div>
  </div>
</section>

<section class="page content">
  <div class="page-header"><strong>${paraEquipe() ? "Dossiê da Folha" : "Diagnóstico da folha"}</strong><span>${esc(d.municipio)} — ${esc(d.uf)}</span></div>
  <div class="body">
    <div class="kicker">Em um minuto</div>
    <h2>${esc(ver.titulo)}</h2>
    <div class="veredito curto ${SELO_SITUACAO[d.situacao]}"><span class="selo">${esc(ver.selo)}</span><p>${esc(ver.texto)}</p></div>
    <div class="nxs">
      ${numeroExplicado(brlCurto(f.despesaAnual), "é o custo da folha", nxFolha)}
      ${numeroExplicado(pc(f.percentualRcl, 2), "da receita vai para pessoal", nxRcl)}
      ${numeroExplicado(n0(d.vinculos.holeriteEstimado), "pessoas na folha", nxPessoas)}
      ${numeroExplicado(pc(d.economia.participacaoPublicaMassa, 0), "do salário da cidade", nxEconomia)}
    </div>
    <div class="duas sumario">
      <div>
        <h3 class="sub-h">O que pede atenção</h3>
        <ul class="achados">${atencao.map((a) => `<li class="a-risco"><b>${esc(a.destaque ?? "")}</b><span>${esc(a.titulo)}</span></li>`).join("") || `<li><span>Nenhum ponto crítico nas bases públicas.</span></li>`}</ul>
      </div>
      <div>
        <h3 class="sub-h">${paraEquipe() ? "Contexto e oportunidade" : "Também é importante saber"}</h3>
        <ul class="achados">${aFavor.map((a) => `<li class="a-${a.tom}"><b>${esc(a.destaque ?? "")}</b><span>${esc(a.titulo)}</span></li>`).join("")}</ul>
      </div>
    </div>
    <h3 class="sub-h" style="margin-top:.16in">O que vem nas próximas páginas</h3>
    <ol class="mapa">
      <li><b>${paraEquipe() ? "Quem já cuida da folha" : "Quem presta serviço na folha hoje"}</b> — contratos ligados à folha e empresas contratadas</li>
      <li><b>${paraEquipe() ? "O tamanho da folha" : "Quanto custa a folha"}</b> — 12 meses, mês a mês, contra os limites da lei</li>
      <li><b>Para onde vai o dinheiro da folha</b> — salários, encargos, temporários, sentenças</li>
      <li><b>Quem está na folha</b> — vínculos, magistério e FUNDEB</li>
      <li><b>O trabalho na cidade</b> — emprego, renda e o peso da prefeitura</li>
      <li><b>${paraEquipe() ? "A oportunidade" : "Pontos de atenção"}</b> — o que pede cuidado e o que favorece o município</li>
      <li><b>${paraEquipe() ? "Próximos passos" : "Próximos passos sugeridos"}</b> — e os documentos para aprofundar</li>
    </ol>
  </div>
  <div class="page-footer"><span>Tesouro Nacional · IBGE · PNCP · MEC</span><span>2</span></div>
</section>

${parteQuemFaz(d)}
${parteTamanho(d)}
${parteComposicao(d)}
${parteVinculos(d)}
${parteEconomia(d)}
${parteOportunidade(d)}
${parteProximos(d)}
${parteMetodo(d)}

</body></html>`;
}

const CSS = `
:root{--navy:#183f48;--teal:#2f918a;--ink:#183d43;--muted:#59736b;--line:#d4dfd4;--wash:#f3f7f1;--red:#b0413e;--gold:#bc8c42;--good:#257467}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:Inter,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:var(--ink);font-size:9pt;line-height:1.42;-webkit-print-color-adjust:exact;print-color-adjust:exact}
a{color:var(--teal);text-decoration:none}
@page{size:letter;margin:.6in .6in .62in;
  @bottom-left{content:"__RODAPE__";font:7pt Arial;color:#7d9189}
  @bottom-right{content:counter(page);font:7pt Arial;color:#7d9189}}
@page:first{margin:0}

section.page{width:8.5in;height:11in;overflow:hidden;position:relative;page-break-after:always;break-after:page}
.page-header{position:absolute;top:.42in;left:.62in;right:.62in;display:flex;justify-content:space-between;align-items:baseline;padding-bottom:.07in;border-bottom:1px solid var(--line);font-size:7.4pt;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.page-header strong{color:var(--navy);font-weight:800}
.page-footer{position:absolute;bottom:.4in;left:.62in;right:.62in;display:flex;justify-content:space-between;font-size:7pt;color:var(--muted);border-top:1px solid var(--line);padding-top:.06in}
section.page.content .body{position:absolute;top:.82in;left:.62in;right:.62in;bottom:.68in;overflow:hidden}

section.flow{page-break-before:always;break-before:page}
header.parte{margin-bottom:.16in;break-after:avoid;page-break-after:avoid}
header.parte .num{display:inline-block;background:var(--navy);color:#fff;font-size:7.2pt;font-weight:800;letter-spacing:.14em;text-transform:uppercase;border-radius:999px;padding:.035in .13in}
.secao{font-size:21pt;color:var(--navy);letter-spacing:-.02em;margin:.08in 0 .05in;line-height:1.1}
.secao-sub{font-size:8.6pt;color:var(--muted);line-height:1.5;max-width:6.6in;padding-bottom:.12in;border-bottom:2px solid var(--teal)}

/* capa */
.cover{background:#fff;display:grid;grid-template-rows:auto 1fr auto;border-top:.09in solid var(--teal)}
.cover-top{padding:.5in .7in 0;display:flex;justify-content:space-between;align-items:center}
.marca{font-size:15pt;font-weight:700;color:var(--navy)}.marca-sub{font-size:7.2pt;color:var(--muted)}
.conf{border:1px solid #e2c084;color:#a66a10;background:#fdf9ee;border-radius:4px;padding:.03in .09in;font-size:6.8pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.cover-mid{padding:0 .7in;display:flex;flex-direction:column;justify-content:center}
.cover-tag{display:inline-block;color:#1d7d72;font-size:7.6pt;font-weight:800;letter-spacing:.14em;text-transform:uppercase;margin-bottom:.2in}
.cover h1{font-size:33pt;line-height:1.05;color:var(--navy);white-space:pre-line}
.cover-sub{margin-top:.18in;color:#44545f;font-size:10.5pt;max-width:5.7in}
.cover-muni{margin-top:.3in}.cover-muni em{font-style:normal;display:block;font-size:7.4pt;color:var(--muted);text-transform:uppercase;letter-spacing:.13em}.cover-muni b{font-size:19pt;color:var(--navy)}
.cover-hero{margin-top:.25in}.cover-hero em{font-style:normal;font-size:7.2pt;text-transform:uppercase;color:#1d7d72;font-weight:800}
.cover-hero .val b{font-size:38pt;color:var(--teal)}.cover-hero .val i{font-style:normal;font-size:9pt;color:var(--muted);margin-left:.1in}
.cover-stats{display:flex;gap:.3in;margin-top:.15in}.cover-stat b{display:block;font-size:16pt;color:var(--navy)}.cover-stat span{font-size:8pt;color:var(--muted)}
.cover-bot{padding:0 .7in .5in;display:flex;justify-content:space-between;font-size:7.6pt;color:var(--muted)}.cover-bot b{display:block;color:var(--navy)}

/* sumário */
.kicker{color:var(--teal);font-size:7.6pt;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
h2{font-size:19pt;color:var(--navy);letter-spacing:-.02em;line-height:1.14;margin-top:.05in}
.sumario{margin-top:.2in}
ul.achados{list-style:none}
ul.achados li{display:grid;grid-template-columns:1.05in 1fr;gap:.1in;align-items:center;padding:.075in .1in;border-radius:7px;margin-bottom:.05in;background:var(--wash);border-left:.04in solid var(--teal)}
ul.achados li.a-risco{border-left-color:var(--red);background:#fbf2f1}
ul.achados li.a-oportunidade{border-left-color:var(--good);background:#eef6f1}
ul.achados li b{font-size:12.5pt;color:var(--navy);white-space:nowrap}
ul.achados li span{font-size:8.2pt;line-height:1.3}
ol.mapa{padding-left:.2in;font-size:8.4pt;line-height:1.55}ol.mapa li{margin-bottom:.04in}
.aviso{margin-top:.12in;color:#a66a10}

/* blocos comuns */
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:.12in;margin:.16in 0}
.kpi{background:#fff;border:1px solid var(--line);border-radius:9px;padding:.11in .12in;border-top:.04in solid var(--teal)}
.kpi b{display:block;color:var(--navy);font-size:15pt;letter-spacing:-.02em;line-height:1.05}
.kpi span{display:block;color:var(--muted);font-size:6.8pt;font-weight:800;letter-spacing:.05em;text-transform:uppercase;margin-top:.05in;line-height:1.3}
.kpi em{display:block;font-style:normal;color:var(--muted);font-size:7pt;margin-top:.04in}
.duas{display:grid;grid-template-columns:1fr 1fr;gap:.16in;margin:.14in 0;break-inside:avoid}
.card{border:1px solid var(--line);border-radius:9px;padding:.14in .16in;background:#fff;break-inside:avoid}
.card.estreito{max-width:4.6in;margin:.14in 0}
.card.centro{text-align:center}.card.centro .legenda{justify-content:center}
.card h3{font-size:10.5pt;color:var(--navy);margin-bottom:.08in}
.bloco{margin:.18in 0;break-inside:avoid}
.sub-h{font-size:11.5pt;color:var(--navy);margin-bottom:.05in}
.txt{font-size:8.4pt;line-height:1.5;color:#3e5552;margin-bottom:.08in}
.micro{display:block;font-size:7pt;color:var(--muted);line-height:1.4}
.fonte{font-size:7pt;color:var(--muted);margin-top:.14in;padding-top:.06in;border-top:1px solid var(--line)}
.sub{color:var(--muted)}
.ind{padding-left:.14in;color:var(--muted)}
table{width:100%;border-collapse:collapse;font-size:8.2pt}
table td{padding:.045in .03in;border-bottom:1px solid #eaf0ea;vertical-align:top}
td.num,th.num{text-align:right;white-space:nowrap}
tr.destaque td{background:#f4f8f2;border-top:1px solid var(--line)}
td.alerta{color:var(--red);font-weight:700}
table.lista{margin-top:.06in}
table.lista th{background:var(--navy);color:#fff;font-size:7pt;text-transform:uppercase;letter-spacing:.05em;padding:.06in .05in;text-align:left;font-weight:700}
table.lista th.num{text-align:right}
table.lista td{padding:.06in .05in;font-size:7.8pt}
table.lista tbody tr:nth-child(even) td{background:#f8faf7}
table.lista tr{break-inside:avoid}
table.compacta td{padding:.035in .05in}
td.obj{max-width:2.6in}
td.dt{white-space:nowrap}
.dot{display:inline-block;width:.08in;height:.08in;border-radius:50%;margin-right:.05in;vertical-align:middle}
.tag{display:inline-block;border-radius:999px;padding:.015in .08in;font-size:6.6pt;font-weight:800;letter-spacing:.03em;white-space:nowrap}
.t-ruim{background:#f6dedd;color:#8c2f2c}.t-neutro{background:#e3ecee;color:#2b5560}.t-calmo{background:#eaf2e6;color:#3f6b4a}
.legenda{display:flex;flex-wrap:wrap;gap:.06in .16in;margin-top:.06in}
.leg{font-size:7.4pt;color:var(--muted);display:inline-flex;align-items:center;gap:.04in}
.leg i,.leg-in i{display:inline-block;width:.1in;height:.1in;border-radius:2px}
.leg-in{float:right;font-size:7pt;font-weight:400;color:var(--muted)}.leg-in i{margin:0 .03in 0 .1in;vertical-align:middle}
.grafico{width:100%;height:auto;display:block;margin:.04in 0}
.medidor{max-width:3in;margin:0 auto}
.rosca{max-width:1.8in;margin:.05in auto}
.empilhada{margin:.06in 0}.barra100{height:.42in}

/* veredito */
.veredito{border-radius:11px;padding:.16in .2in;margin:.12in 0;border:1px solid;break-inside:avoid}
.veredito .selo{display:inline-block;font-size:7pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase;border-radius:999px;padding:.03in .11in;color:#fff}
.veredito h3{font-size:13pt;margin:.07in 0 .04in;color:var(--navy)}
.veredito p{font-size:8.6pt;line-height:1.5;color:#3e5552}
.veredito.curto p{margin-top:.06in}
.s-ocupado{background:#fbf1ef;border-color:#e6bab8}.s-ocupado .selo{background:var(--red)}
.s-tecnologia{background:#eef4f7;border-color:#bcd2da}.s-tecnologia .selo{background:var(--navy)}
.s-aberto{background:#edf6f0;border-color:#b6d8c2}.s-aberto .selo{background:var(--good)}
.s-indeterminado{background:#fbf6ea;border-color:#e6d3a3}.s-indeterminado .selo{background:var(--gold)}

.chips{display:flex;flex-wrap:wrap;gap:.08in;margin:.1in 0}
.chip{display:flex;align-items:center;gap:.06in;border:1px solid var(--line);border-radius:999px;padding:.04in .12in;font-size:8pt;background:#fff}
.chip b{font-size:10pt;color:var(--navy)}
.sw{display:inline-block;width:.11in;height:.11in;border-radius:3px;margin-right:.05in;vertical-align:middle}
.cat-bloco{margin:.2in 0}
.cat-titulo{font-size:11pt;color:var(--navy);display:flex;align-items:center;gap:.08in;break-after:avoid}
.cat-titulo .conta{margin-left:auto;font-size:7.6pt;color:var(--muted);font-weight:400}
.vazio{border:1px dashed #b6c8bd;border-radius:10px;padding:.18in .2in;margin:.16in 0;background:#fafcf9}
.vazio h3{font-size:11pt;color:var(--navy);margin-bottom:.05in}.vazio p{font-size:8.4pt;color:#3e5552;line-height:1.5}

/* argumentos */
.args{display:grid;grid-template-columns:1fr 1fr;gap:.12in}
.arg{border:1px solid var(--line);border-radius:10px;padding:.13in .15in;background:#fff;border-top:.05in solid var(--teal);break-inside:avoid}
.arg.a-risco{border-top-color:var(--red)}.arg.a-oportunidade{border-top-color:var(--good)}
.arg-topo{display:flex;justify-content:space-between;align-items:baseline}
.arg .tom{font-size:6.6pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.arg-topo b{font-size:15pt;color:var(--navy)}
.arg h4{font-size:9.8pt;color:var(--navy);margin:.04in 0}
.arg p{font-size:7.9pt;line-height:1.45;color:#3e5552;margin-bottom:.05in}
.lista-simples{padding-left:.16in;font-size:8.2pt;line-height:1.5}.lista-simples li{margin-bottom:.03in}
.lista-num{padding-left:.18in;font-size:8.3pt;line-height:1.5}.lista-num li{margin-bottom:.05in}
.checklist{list-style:none;font-size:8.3pt;line-height:1.5}
.checklist li{padding-left:.2in;position:relative;margin-bottom:.05in}
.checklist li:before{content:"";position:absolute;left:0;top:.03in;width:.1in;height:.1in;border:1.4px solid var(--teal);border-radius:2px}
.roteiro{display:grid;grid-template-columns:repeat(4,1fr);gap:.1in;margin-top:.16in;break-inside:avoid}
.roteiro>div{background:var(--wash);border-radius:10px;padding:.12in}
.roteiro span{display:inline-flex;width:.24in;height:.24in;border-radius:50%;background:var(--navy);color:#fff;font-weight:800;align-items:center;justify-content:center;font-size:8pt}
.roteiro b{display:block;color:var(--navy);margin:.05in 0 .03in;font-size:8.8pt}
.roteiro p{font-size:7.6pt;line-height:1.4;color:#3e5552}
.como-ler{display:flex;flex-direction:column;gap:.03in;background:#f4f6fb;border-left:.05in solid var(--navy);border-radius:8px;padding:.1in .16in;margin:.1in 0 .06in;font-size:7.9pt;line-height:1.45;break-inside:avoid}
.como-ler b{color:var(--navy);font-size:8.6pt}.como-ler i{font-style:normal;font-weight:700;color:var(--navy)}
.nxs{display:grid;grid-template-columns:1fr 1fr;gap:.1in;margin:.14in 0}
.nx{border:1px solid var(--line);border-radius:10px;padding:.1in .14in;background:#fff;border-left:.05in solid var(--teal)}
.nx b{font-size:17pt;color:var(--navy);letter-spacing:-.02em}.nx span{font-size:7.4pt;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-left:.07in}
.nx p{font-size:8pt;line-height:1.42;color:#3e5552;margin-top:.03in}
.nx p b{font-size:inherit;letter-spacing:0}
.prestador{border:1px solid #e6bab8;background:#fdf7f6;border-radius:10px;padding:.14in .16in;margin:.12in 0;break-inside:avoid}
.prestador-topo{display:flex;justify-content:space-between;align-items:flex-start;gap:.1in;margin-bottom:.06in}
.prestador h3{font-size:12.5pt;color:var(--navy);margin:.04in 0 .02in}
.selo-mini{font-size:6.6pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--red)}
.lacuna{border:1px solid #e6d3a3;background:#fbf6ea;border-radius:10px;padding:.14in .18in;margin:.12in 0;break-inside:avoid}
.lacuna h3{font-size:10.5pt;color:#8a5a12;margin-bottom:.05in}.lacuna h4{font-size:9pt;color:var(--navy);margin:.06in 0 .03in}
.duas-colunas{columns:2;column-gap:.3in}
.roteiro.tres{grid-template-columns:repeat(3,1fr)}
.ausencias{border:1px solid #e6d3a3;background:#fbf6ea;border-radius:9px;padding:.12in .16in;margin:.14in 0}
.ausencias h3{font-size:9.6pt;color:#8a5a12;margin-bottom:.05in}.ausencias ul{padding-left:.16in;font-size:7.8pt;line-height:1.45}
`;

export { CSS as CSS_DOSSIE };
