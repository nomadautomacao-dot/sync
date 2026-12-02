import type { Argumento } from "./dossie-folha";
import {
  COR,
  barraEmpilhada,
  barrasHorizontais,
  brlCurto,
  esc,
  graficoCaged,
  graficoSerieAnual,
  linhaDoTempo,
  medidorRcl,
} from "./dossie-folha-graficos";
import { CSS_DOSSIE } from "./dossie-folha-template";
import { FATOR_CUSTO_POSTO, MESES_CAPITAL_DE_GIRO, type ContratoMaoDeObra, type DossieMaoDeObra } from "./dossie-mao-de-obra";
import type { CategoriaMaoDeObra } from "./pncp-mao-de-obra";

/**
 * Dossiê da Mão de Obra — HTML de impressão.
 *
 * Mesma arquitetura do Dossiê da Folha, de quem herda o CSS e os gráficos:
 * `section.page` de altura fixa para a capa e o sumário (contrato de caber),
 * `section.flow` para o que cresce com o município. Cada contrato achado vira
 * uma `tr.contratacao`, e o gerador confere que todos chegaram ao papel.
 *
 * Duas versões. A da **prefeitura** fala de força de trabalho de apoio, custo e
 * limite fiscal — nada de concorrente, faturamento ou margem. A da **equipe**
 * leva o veredito comercial, quem fornece e até quando, o capital de giro e as
 * perguntas para a reunião.
 */

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const dec1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dec2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const n0 = (v: number | null | undefined) => (v == null ? "—" : inteiro.format(v));
const pc = (v: number | null | undefined, casas = 1) => (v == null ? "—" : `${casas === 2 ? dec2.format(v) : casas === 0 ? inteiro.format(v) : dec1.format(v)}%`);
const brl0 = (v: number | null | undefined) => (v == null ? "—" : `R$ ${inteiro.format(v)}`);

function data(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return d && m && a ? `${d}/${m}/${a}` : "—";
}

const COR_CATEGORIA: Record<CategoriaMaoDeObra, string> = {
  dedicacao_exclusiva: COR.navy,
  limpeza: COR.teal,
  vigilancia: COR.gold,
};

export type Publico = "prefeitura" | "equipe";
let PUBLICO: Publico = "prefeitura";
const paraEquipe = () => PUBLICO === "equipe";
const veredito = (d: DossieMaoDeObra) => (paraEquipe() ? d.veredito : d.vereditoPrefeitura);

const SELO: Record<DossieMaoDeObra["situacao"], string> = {
  vigente: "s-ocupado",
  janela: "s-aberto",
  sem_vigente: "s-tecnologia",
  fora_do_pncp: "s-indeterminado",
  temporarios: "s-aberto",
  aberto: "s-aberto",
  indeterminado: "s-indeterminado",
};

export interface DossieMaoDeObraInput {
  dossie: DossieMaoDeObra;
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

function numeroExplicado(valor: string, rotulo: string, explicacao: string): string {
  return `<div class="nx"><b>${esc(valor)}</b><span>${esc(rotulo)}</span><p>${explicacao}</p></div>`;
}

// ---------------------------------------------------------------------------
// Parte I — quem fornece
// ---------------------------------------------------------------------------

function vencimento(c: ContratoMaoDeObra): string {
  if (!c.vigenciaFim) return `<span class="sub">sem contrato publicado</span>`;
  if (c.vigente === false) return `${data(c.vigenciaFim)}<span class="micro">encerrado</span>`;
  const m = c.mesesParaVencer ?? 0;
  const classe = m <= 6 ? ' class="alerta"' : "";
  return `<span${classe}>${data(c.vigenciaFim)}</span><span class="micro">${m <= 0 ? "vence este mês" : `em ${m} ${m === 1 ? "mês" : "meses"}`}</span>`;
}

function linhaContrato(c: ContratoMaoDeObra): string {
  const forn = c.fornecedores.length
    ? c.fornecedores
        .map((f) => `${esc(f.nome)}${paraEquipe() && f.forca ? ` <span class="tag t-ruim">mão de obra pelo CNAE</span>` : ""}${f.sede ? `<span class="micro">${esc(f.sede)}</span>` : ""}`)
        .join("<br>")
    : `<span class="sub">não publicado</span>`;
  return `<tr class="contratacao">
    <td class="dt">${data(c.publicadaEm)}<span class="micro">${esc(c.modalidade)}</span></td>
    <td class="obj"><span class="dot" style="background:${COR_CATEGORIA[c.categoria]}"></span><b>${esc(c.rotulo)}</b><span class="micro">${esc(c.orgao)} · ${esc(c.objeto.length > 190 ? `${c.objeto.slice(0, 188)}…` : c.objeto)}</span><span class="micro"><a href="${esc(c.link)}">ver no PNCP</a></span></td>
    <td>${forn}</td>
    <td class="num">${c.valor ? brlCurto(c.valor) : "—"}</td>
    <td class="dt">${vencimento(c)}</td>
  </tr>`;
}

function cartaoPrestador(p: DossieMaoDeObra["prestadores"][number]): string {
  return `<div class="prestador">
    <div class="prestador-topo">
      <div><span class="selo-mini">${p.vigenteAte ? `Contrato vigente até ${data(p.vigenteAte)}` : "Sem contrato vigente publicado"}</span><h3>${esc(p.nome)}</h3>
      <span class="micro">CNPJ ${esc(p.documento)}${p.sede ? ` · ${esc(p.sede)}` : ""}${p.cnae ? ` · ${esc(p.cnae)}` : ""}</span></div>
      ${p.forca ? `<span class="tag t-ruim">${p.forca === "forte" ? "atividade principal: mão de obra" : "mão de obra entre as atividades"}</span>` : ""}
    </div>
    <p class="txt">${n0(p.contratos)} contratação(ões) com a prefeitura desde 2023${p.valor ? `, ${brlCurto(p.valor)} em contratos publicados` : ""} — ${esc(p.categorias.join(", ").toLowerCase())}.</p>
  </div>`;
}

function parteQuemFornece(d: DossieMaoDeObra): string {
  const vigentes = d.contratos.filter((c) => c.vigente === true);
  const valorVigente = vigentes.reduce((s, c) => s + (c.valor ?? 0), 0);
  const titulo = paraEquipe() ? "Quem fornece mão de obra hoje" : "Empresas contratadas para postos de apoio";
  const sub = paraEquipe()
    ? "Contratos de mão de obra com dedicação exclusiva publicados no PNCP pela prefeitura e pelos fundos municipais desde 2023 — quem fornece, quanto e até quando. O vencimento é a porta de entrada."
    : "Contratos de mão de obra terceirizada publicados pela prefeitura no Portal Nacional de Contratações Públicas desde 2023.";

  if (d.contratos.length === 0) {
    const roteiro = d.comoConfirmar
      .map((c, k) => `<div><span>${k + 1}</span><b>${esc(c.onde)}</b><p>${esc(c.como)}</p>${c.link ? `<p class="micro"><a href="${esc(c.link)}">${esc(c.link)}</a></p>` : ""}</div>`)
      .join("");
    return `<section class="flow">
  ${parte("I", titulo, sub)}
  <div class="veredito ${SELO[d.situacao]}"><span class="selo">${esc(veredito(d).selo)}</span><h3>${esc(veredito(d).titulo)}</h3><p>${esc(veredito(d).texto)}</p></div>
  <div class="vazio"><h3>Nenhum contrato de mão de obra no PNCP</h3><p>${
    d.pncp
      ? `A varredura leu ${n0(d.pncp.varredura.contratacoesPrefeitura)} contratações da prefeitura publicadas de ${d.pncp.varredura.anoInicial} a ${d.pncp.varredura.anoFinal}, e nenhuma é de mão de obra com dedicação exclusiva, limpeza predial ou vigilância.${d.lacunasPncp.length ? ` Atenção: ${esc(d.lacunasPncp.join("; "))} — a ausência aqui pesa menos.` : ""}`
      : "O PNCP não respondeu nesta emissão."
  }</p></div>
  ${paraEquipe() || d.situacao === "fora_do_pncp" ? `<h3 class="sub-h">Onde conferir fora do PNCP</h3><div class="roteiro tres">${roteiro}</div>` : ""}
</section>`;
  }

  const comVigencia = d.contratos.filter((c) => c.vigenciaInicio && c.vigenciaFim);
  const faixas = [...new Set(comVigencia.map((c) => c.rotulo))];
  const inicio = `${Math.min(...comVigencia.map((c) => Number(c.vigenciaInicio!.slice(0, 4))), new Date(d.geradoEm).getFullYear() - 1)}-01-01`;
  const fim = `${Math.max(...comVigencia.map((c) => Number(c.vigenciaFim!.slice(0, 4))), new Date(d.geradoEm).getFullYear()) + 1}-01-01`;
  const tempo = comVigencia.length
    ? `<div class="card"><h3>Vigência dos contratos</h3>${linhaDoTempo(
        comVigencia.map((c) => ({ data: c.vigenciaInicio!, fim: c.vigenciaFim, faixa: c.rotulo, cor: COR_CATEGORIA[c.categoria], rotulo: c.fornecedores[0]?.nome.slice(0, 26) ?? "" })),
        faixas,
        inicio,
        fim,
      )}<span class="micro">Cada barra vai do início ao fim da vigência publicada. Contrato contínuo pode ser prorrogado por até dez anos (Lei 14.133/2021, art. 107).</span></div>`
    : "";

  return `<section class="flow">
  ${parte("I", titulo, sub)}
  <div class="veredito ${SELO[d.situacao]}"><span class="selo">${esc(veredito(d).selo)}</span><h3>${esc(veredito(d).titulo)}</h3><p>${esc(veredito(d).texto)}</p></div>
  <div class="kpis">
    ${kpi(n0(d.contratos.length), "contratações de mão de obra", "desde 2023")}
    ${kpi(n0(vigentes.length), "contratos vigentes", vigentes.length ? "com vigência publicada" : "nenhum com vigência em curso")}
    ${kpi(valorVigente ? brlCurto(valorVigente) : "—", "em contratos vigentes", "valor global publicado")}
    ${kpi(d.proximoVencimento ? data(d.proximoVencimento.vigenciaFim) : "—", "próximo vencimento", d.proximoVencimento ? `em ${d.proximoVencimento.mesesParaVencer} meses` : "")}
  </div>
  ${tempo}
  ${d.prestadores.length ? `<h3 class="sub-h" style="margin-top:.16in">${paraEquipe() ? "Quem fornece" : "Empresas contratadas"}</h3>${d.prestadores.slice(0, 4).map(cartaoPrestador).join("")}` : ""}
  <h3 class="sub-h" style="margin-top:.16in">Todas as contratações achadas</h3>
  <table class="lista">
    <thead><tr><th>Publicação</th><th>Objeto</th><th>Fornecedor</th><th class="num">Valor</th><th>Vigência até</th></tr></thead>
    <tbody>${d.contratos.map(linhaContrato).join("")}</tbody>
  </table>
  ${fonte(`PNCP — API de consultas; contratos lidos em janelas em volta de cada aviso; CNAE pela Receita Federal (BrasilAPI)`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte II — o gasto fora do quadro
// ---------------------------------------------------------------------------

function parteGasto(d: DossieMaoDeObra): string {
  const g = d.gasto;
  const a = d.gastoAnterior;
  const titulo = "Quanto a prefeitura já gasta com trabalho fora do quadro efetivo";
  if (!g) {
    return `<section class="flow">${parte("II", titulo, "")}<div class="vazio"><h3>O SICONFI não devolveu a DCA</h3><p>Sem o balanço anual por elemento não há como separar temporários e terceirização. O número vai para a lista de documentos a pedir.</p></div></section>`;
  }
  const itens = (x: typeof g) => [
    { rotulo: "Contratação por tempo determinado (04)", valor: x.temporarios, cor: COR.red },
    { rotulo: "Terceirização que substitui servidor (34)", valor: x.terceirizacao34, cor: COR.navy },
    { rotulo: "Locação de mão de obra (37)", valor: x.locacao37, cor: COR.teal },
    { rotulo: "Serviços de pessoa física (36)", valor: x.pessoaFisica36, cor: COR.gray },
  ];
  const quadro = g.pessoalEncargos != null ? g.pessoalEncargos - (g.temporarios ?? 0) - (g.terceirizacao34 ?? 0) : null;
  const variacao = (atual: number | null, ant: number | null | undefined) => (atual && ant ? `${atual >= ant ? "+" : ""}${dec1.format((atual / ant - 1) * 100)}% sobre ${a?.exercicio}` : "");

  return `<section class="flow">
  ${parte("II", titulo, `O balanço anual do município (DCA ${g.exercicio}) separa a despesa por elemento. Quatro deles medem o trabalho feito por quem não é servidor efetivo — e são o tamanho, em reais, do que pode ser organizado por contrato de mão de obra.`)}
  <div class="kpis">
    ${kpi(brlCurto(g.temporarios), "temporários", variacao(g.temporarios, a?.temporarios))}
    ${kpi(brlCurto((g.terceirizacao34 ?? 0) + (g.locacao37 ?? 0) || null), "terceirização e locação", "elementos 34 e 37")}
    ${kpi(brlCurto(d.terceirizacaoRgf), "terceirização no RGF", "12 meses, inclui OS e cooperativa")}
    ${kpi(pc(g.participacao), "do gasto com pessoal", "temporários + terceirização")}
  </div>
  <div class="card"><h3>Despesa por elemento, ${g.exercicio}${a ? ` <span class="leg-in"><i style="background:${COR.gray}"></i>${a.exercicio}: ${a.total != null ? brlCurto(a.total) : "—"} no total</span>` : ""}</h3>
    ${barrasHorizontais(itens(g), (v) => brlCurto(v), { larguraRotulo: 250 })}
    <span class="micro">O elemento 36 mistura serviço de pessoa física com aluguel de imóvel de pessoa física; aparece para referência e fica fora da soma.</span>
  </div>
  ${
    quadro != null && g.pessoalEncargos
      ? `<div class="card"><h3>Como se divide o gasto com pessoal</h3>${barraEmpilhada(
          [
            { rotulo: "Quadro próprio, encargos e inativos", valor: quadro, cor: COR.mint },
            { rotulo: "Temporários", valor: g.temporarios, cor: COR.red },
            { rotulo: "Terceirização que substitui servidor", valor: g.terceirizacao34, cor: COR.navy },
          ],
          g.pessoalEncargos,
        )}</div>`
      : ""
  }
  <div class="duas">
    <div class="como-ler"><b>Temporário (elemento 04)</b>Contratado direto pela prefeitura, por prazo determinado, para necessidade excepcional (Constituição, art. 37, IX). Renovado ano a ano para o mesmo posto, é o vínculo que o Tribunal de Contas mais questiona — e que gera ação trabalhista na saída.</div>
    <div class="como-ler"><b>Terceirização (34) e locação (37)</b>Trabalhador contratado por empresa. O 34 é o posto que faz trabalho de cargo do quadro e conta no limite de pessoal da LRF (art. 18, §1º); o 37 é a locação que não substitui servidor. Muito município lança os dois no 39, junto com os demais serviços — por isso o RGF é a outra régua.</div>
  </div>
  ${fonte(`SICONFI/Tesouro Nacional — DCA Anexo I-D ${[g.exercicio, a?.exercicio].filter(Boolean).join(" e ")}, despesas liquidadas; RGF Anexo 1${d.lrf.periodo ? `, ${d.lrf.periodo}` : ""}`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte III — quanto cabe
// ---------------------------------------------------------------------------

function parteQuantoCabe(d: DossieMaoDeObra): string {
  const l = d.lrf;
  const s = d.simulacao;
  const titulo = paraEquipe() ? "Quanto cabe: o limite fiscal e o tamanho do contrato" : "O espaço na Lei de Responsabilidade Fiscal";
  const serie = l.serie.map((x) => ({ ...x, fechado: !x.rotulo.endsWith("*") }));
  const linhas = s.faixas
    .map(
      (f) => `<tr><td>${n0(f.postos)} postos</td><td class="num">${brlCurto(f.mensal)}</td><td class="num">${brlCurto(f.anual)}</td><td class="num${f.percentualDaFolga != null && f.percentualDaFolga > 100 ? " alerta" : ""}">${f.percentualDaFolga == null ? "sem folga" : pc(f.percentualDaFolga, 0)}</td>${paraEquipe() ? `<td class="num">${brlCurto(f.capitalDeGiro)}</td>` : ""}</tr>`,
    )
    .join("");
  return `<section class="flow">
  ${parte("III", titulo, "Terceirização que faz o trabalho de cargo do quadro entra no gasto com pessoal da LRF como se fosse folha própria (art. 18, §1º). A conta abaixo é a conservadora: trata todo posto novo como se contasse no limite.")}
  <div class="duas">
    <div class="card centro"><h3>Gasto com pessoal sobre a receita</h3>${medidorRcl(l.percentualRcl, { alerta: l.limiteAlerta, prudencial: l.limitePrudencial, maximo: l.limiteMaximo })}
      <span class="micro">${esc(l.situacao)}${l.periodo ? ` · ${esc(l.periodo)}` : ""}</span></div>
    <div>
      <div class="kpis" style="grid-template-columns:1fr 1fr;margin-top:0">
        ${kpi(pc(l.percentualRcl, 2), "da receita em pessoal", `prudencial ${pc(l.limitePrudencial)} · máximo ${pc(l.limiteMaximo, 0)}`)}
        ${kpi(l.folgaPrudencial == null ? "—" : l.folgaPrudencial > 0 ? brlCurto(l.folgaPrudencial) : "sem folga", "até o prudencial", "por ano")}
        ${kpi(brlCurto(l.despesaPessoal), "gasto com pessoal", "12 meses")}
        ${kpi(s.postosNaFolga == null ? "—" : n0(s.postosNaFolga), "postos cabem na folga", `a ${brl0(s.custoPosto.medio)} por mês`)}
      </div>
      <p class="txt">${
        l.folgaPrudencial != null && l.folgaPrudencial <= 0
          ? "Acima do prudencial a lei proíbe criar cargo e pagar hora extra. Posto terceirizado novo que substitua servidor agrava o excesso: o caminho é trocar vínculo — o temporário pelo terceirizado —, não somar."
          : "O posto que não substitui cargo do quadro — serviço que a prefeitura não tem cargo para fazer — nem entra nessa conta. A folga é o teto mais apertado possível."
      }</p>
    </div>
  </div>
  <div class="bloco">
    <h3 class="sub-h">${paraEquipe() ? "O tamanho do contrato" : "Quanto custam postos de apoio"}</h3>
    <p class="txt">Custo de referência de um posto de apoio: <b>${brl0(s.custoPosto.baixo)} a ${brl0(s.custoPosto.alto)} por mês</b> (${dec1.format(FATOR_CUSTO_POSTO.baixo)} a ${dec1.format(FATOR_CUSTO_POSTO.alto)} vezes o salário mínimo de ${brl0(s.salarioBase)}), com salário, encargos e provisões, benefícios, uniforme, tributos e administração. <b>É parâmetro de planilha, não preço apurado</b>: o preço real sai da convenção coletiva da categoria e da planilha de custos da licitação. A tabela usa o meio da faixa, ${brl0(s.custoPosto.medio)}.</p>
    <table class="lista compacta">
      <thead><tr><th>Porte</th><th class="num">Por mês</th><th class="num">Por ano</th><th class="num">Da folga na LRF</th>${paraEquipe() ? `<th class="num">Capital de giro</th>` : ""}</tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    ${paraEquipe() ? `<span class="micro">Capital de giro: ${MESES_CAPITAL_DE_GIRO} meses de custo direto (salário, encargos e provisões) que a empresa paga antes de receber — o trabalhador recebe no 5º dia útil, a prefeitura paga depois da medição. Sem contar a conta vinculada (art. 121) nem os 11% de INSS retidos na nota.</span>` : ""}
  </div>
  ${serie.length > 1 ? `<div class="card"><h3>Gasto com pessoal e percentual da receita, por exercício</h3>${graficoSerieAnual(serie, { alerta: l.limiteAlerta, prudencial: l.limitePrudencial, maximo: l.limiteMaximo })}<span class="micro">* exercício em curso, 12 meses até o período mais recente.</span></div>` : ""}
  ${fonte(`SICONFI/Tesouro Nacional — RGF Anexo 1; salário mínimo: ${s.atoSalario}`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte IV — onde estão os postos
// ---------------------------------------------------------------------------

function parteOnde(d: DossieMaoDeObra): string {
  const r = d.redeEscolar;
  const m = d.mercadoLocal;
  return `<section class="flow">
  ${parte("IV", "Onde estão os postos", "A educação é a maior rede de unidades do município, e cada escola funciona com limpeza, merenda e portaria em todo dia letivo. É ali que a força de trabalho de apoio se concentra.")}
  ${
    r.escolas
      ? `<div class="kpis">
    ${kpi(n0(r.escolas), "escolas municipais", `Censo Escolar ${r.ano}`)}
    ${kpi(n0(r.matriculas), "matrículas na rede", "")}
    ${kpi(n0(r.creche), "crianças em creche", "cuidado em tempo integral ou parcial")}
    ${kpi(n0(r.educacaoEspecial), "matrículas de educação especial", "direito a profissional de apoio")}
  </div>
  <div class="duas">
    <div class="como-ler"><b>Os postos de toda escola</b>Auxiliar de serviços gerais para limpeza e conservação, merendeira para o preparo da alimentação escolar, porteiro ou vigia para o controle de acesso. ${r.tempoIntegral ? `Com ${n0(r.tempoIntegral)} alunos em tempo integral, a escola funciona mais horas e serve mais refeições.` : ""}</div>
    <div class="como-ler"><b>Profissional de apoio escolar</b>A Lei Brasileira de Inclusão (Lei 13.146/2015, art. 28, XVII) garante ao aluno com deficiência que precisa um profissional de apoio para higiene, alimentação e locomoção. Não é professor nem cargo docente — é posto de apoio, e pode ser terceirizado.</div>
  </div>`
      : `<div class="vazio"><h3>Sem dado da rede municipal</h3><p>O Censo Escolar não trouxe a rede municipal deste código.</p></div>`
  }
  <div class="bloco">
    <h3 class="sub-h">Quem trabalha no setor público</h3>
    <div class="kpis">
      ${kpi(n0(m.administracaoPublica), "vínculos na administração pública", "IBGE, CEMPRE")}
      ${kpi(n0(m.setorPublico), "moradores no setor público", "Censo 2022")}
      ${kpi(n0(m.publicoSemCarteira), "sem concurso e sem carteira", "Censo 2022")}
      ${kpi(m.setorPublico && m.publicoSemCarteira ? pc((m.publicoSemCarteira / m.setorPublico) * 100, 0) : "—", "do setor público sem vínculo formal", "")}
    </div>
    <p class="txt">Quem trabalha para o setor público sem concurso e sem carteira assinada está no vínculo mais frágil — sem FGTS, com contrato que acaba a cada ano. Em posto de apoio, a terceirização regular troca esse vínculo por carteira assinada com a empresa.</p>
  </div>
  ${fonte(`INEP — Censo Escolar ${r.ano ?? ""}; IBGE — CEMPRE e Censo Demográfico 2022 (SIDRA 9528, 10261)`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte V — o trabalho na cidade
// ---------------------------------------------------------------------------

function parteCidade(d: DossieMaoDeObra): string {
  const m = d.mercadoLocal;
  const empresas = m.empresasDoRamo
    .map((c) => `<tr><td>${esc(c.codigo)} · ${esc(c.nome)}</td><td class="num">${n0(c.unidades)}</td><td class="num">${n0(c.assalariados)}</td></tr>`)
    .join("");
  return `<section class="flow">
  ${parte("V", "O trabalho na cidade", "Quem ocuparia os postos. Empresa de mão de obra contrata na própria cidade: o tamanho da procura por emprego e a renda local dizem quanto um posto com carteira assinada pesa ali.")}
  <div class="kpis">
    ${kpi(n0(m.desocupados), "moradores procurando trabalho", "Censo 2022")}
    ${kpi(pc(m.taxaDesocupacao), "taxa de desocupação", "Censo 2022")}
    ${kpi(m.rendimentoMediano != null ? brl0(m.rendimentoMediano) : "—", "rendimento mediano do trabalho", "por mês, Censo 2022")}
    ${kpi(pc(m.informalidade, 0), "dos ocupados na informalidade", "Censo 2022")}
  </div>
  ${d.mercado.caged.length ? `<div class="card"><h3>Admissões e desligamentos com carteira, mês a mês${m.saldo12m != null ? ` <span class="leg-in">saldo em 12 meses: ${m.saldo12m >= 0 ? "+" : ""}${n0(m.saldo12m)}</span>` : ""}</h3>${graficoCaged(d.mercado.caged.slice(-24))}<span class="micro">${esc(m.janelaCaged ?? "")}</span></div>` : ""}
  ${
    empresas && m.empresasDoRamo.some((c) => (c.unidades ?? 0) > 0)
      ? `<div class="bloco"><h3 class="sub-h">${paraEquipe() ? "Empresas de mão de obra sediadas na cidade" : "Empresas do setor na cidade"}</h3>
    <table class="lista compacta"><thead><tr><th>Atividade (CNAE)</th><th class="num">Empresas</th><th class="num">Assalariados</th></tr></thead><tbody>${empresas}</tbody></table>
    <span class="micro">${paraEquipe() ? "São quem disputa o pregão com preço local — ou o parceiro de operação, se a Global vier de fora." : "Atividades de limpeza, vigilância e fornecimento de mão de obra."}</span></div>`
      : d.mercado.cempre
        ? `<div class="como-ler"><b>${paraEquipe() ? "Nenhuma empresa de mão de obra sediada na cidade" : "Nenhuma empresa do setor sediada na cidade"}</b>O IBGE não registra empresa de seleção ou locação de mão de obra, limpeza predial ou vigilância no município (CEMPRE ${d.mercado.cempre.ano}).${paraEquipe() ? " Quem disputar o pregão vem de fora — e a operação local se monta do zero, com gente da cidade." : ""}</div>`
        : ""
  }
  ${fonte(`IBGE — Censo Demográfico 2022 (SIDRA 10289, 10261); CEMPRE ${d.mercado.cempre?.ano ?? ""} (SIDRA 9528); Novo CAGED (MTE), via IPEADATA`)}
</section>`;
}

// ---------------------------------------------------------------------------
// Parte VI — argumentos
// ---------------------------------------------------------------------------

function argumentosDoPublico(d: DossieMaoDeObra): Argumento[] {
  return paraEquipe() ? d.argumentos : d.argumentos.filter((a) => !a.interno);
}

function cartaoArgumento(a: Argumento): string {
  const tom = { risco: "Atenção", oportunidade: paraEquipe() ? "Oportunidade" : "A favor", contexto: "Contexto" }[a.tom];
  return `<div class="arg a-${a.tom}">
    <div class="arg-topo"><span class="tom">${tom}${a.interno ? " · interno" : ""}</span><b>${esc(a.destaque ?? "")}</b></div>
    <h4>${esc(a.titulo)}</h4><p>${esc(a.texto)}</p><span class="micro">${esc(a.fonte)}</span>
  </div>`;
}

function parteArgumentos(d: DossieMaoDeObra): string {
  const lista = argumentosDoPublico(d);
  const ordem = { risco: 0, oportunidade: 1, contexto: 2 } as const;
  return `<section class="flow">
  ${parte("VI", paraEquipe() ? "A oportunidade" : "Pontos de atenção", paraEquipe() ? "O que sustenta a proposta e o que pede cuidado, cada um com a fonte ao lado. Os marcados como internos não vão à prefeitura." : "O que os números oficiais mostram sobre a força de trabalho de apoio do município, cada um com a fonte ao lado.")}
  <div class="args">${lista.sort((a, b) => ordem[a.tom] - ordem[b.tom]).map(cartaoArgumento).join("")}</div>
</section>`;
}

// ---------------------------------------------------------------------------
// Parte VII — como se contrata
// ---------------------------------------------------------------------------

function parteComoContratar(d: DossieMaoDeObra): string {
  const caminho = `<div class="roteiro">
    <div><span>1</span><b>Estudo e termo de referência</b><p>Levantamento dos postos por unidade, jornada e função; estudo técnico preliminar (Lei 14.133/2021, art. 18).</p></div>
    <div><span>2</span><b>Pregão eletrônico</b><p>Serviço comum com dedicação exclusiva de mão de obra, por menor preço, com planilha de custos aberta. A adesão a ata de registro de preços de outro órgão também é caminho.</p></div>
    <div><span>3</span><b>Contrato contínuo</b><p>Até 5 anos, prorrogável até 10 (arts. 106 e 107), com repactuação anual pela convenção coletiva (art. 135).</p></div>
    <div><span>4</span><b>Fiscalização</b><p>Medição mensal dos postos, comprovação de salário, INSS e FGTS; conta vinculada para férias, 13º e rescisão (art. 121, §3º).</p></div>
  </div>`;
  const vedacoes = `<ul class="lista-simples">
    <li><b>Só função de apoio.</b> Atividade de cargo efetivo — professor, por exemplo — não se terceiriza: é burla ao concurso (Constituição, art. 37, II).</li>
    <li><b>A prefeitura não indica quem a empresa contrata</b>, nem parente de dirigente do órgão (Lei 14.133/2021, art. 48).</li>
    <li><b>Quem manda no trabalhador é a empresa</b>, pelo preposto. Ordem direta do servidor ao terceirizado cria risco de vínculo com a prefeitura.</li>
    <li><b>Inexigibilidade não se aplica</b>; dispensa, só em emergência, por até um ano e sem prorrogação (art. 75, VIII).</li>
  </ul>`;
  if (!paraEquipe()) {
    return `<section class="flow">
  ${parte("VII", "Como contratar com segurança", "O caminho legal da terceirização de postos de apoio pela Lei 14.133/2021, e o que ela proíbe.")}
  ${caminho}
  <div class="bloco"><h3 class="sub-h">O que a lei não permite</h3>${vedacoes}</div>
  <div class="bloco"><h3 class="sub-h">Próximos passos sugeridos</h3><ol class="lista-num">
    <li>Listar os postos de apoio por unidade — escolas, unidades de saúde, sede — com função, jornada e quem os ocupa hoje (efetivo, temporário ou empresa).</li>
    <li>Separar o que é função de cargo efetivo do que é apoio: só o segundo entra no contrato.</li>
    <li>Conferir a posição na LRF do próximo quadrimestre antes de dimensionar o contrato.</li>
    <li>Montar o termo de referência e a pesquisa de preços com a planilha de custos da convenção coletiva local.</li>
  </ol></div>
</section>`;
  }
  const giro100 = d.simulacao.faixas.find((f) => f.postos === 100)?.capitalDeGiro ?? null;
  return `<section class="flow">
  ${parte("VII", "Como se contrata, e o que a Global precisa ter", "O caminho legal, as travas e a lista do que conferir antes de entrar no pregão.")}
  ${caminho}
  <div class="duas">
    <div class="card"><h3>Antes do pregão</h3><ul class="checklist">
      <li>CNAE da Global cobre o serviço (78.xx para mão de obra, 81.21-4 limpeza; vigilância exige autorização da Polícia Federal)</li>
      <li>Regime tributário: cessão de mão de obra, em regra, fica fora do Simples (limpeza e vigilância são exceção) — confirmar com o contador</li>
      <li>Atestados de capacidade técnica em gestão de postos, patrimônio líquido e índices exigidos no edital</li>
      <li>Capital de giro: ${giro100 ? `${brlCurto(giro100)} para 100 postos` : "dois meses de custo direto"}, mais a conta vinculada e os 11% de INSS retidos na nota</li>
      <li>Garantia contratual de até 5% do valor (arts. 96 a 98)</li>
    </ul></div>
    <div class="card"><h3>Perguntas para a reunião</h3><ol class="lista-num">
      <li>Quais funções e quantos postos faltam, por unidade?</li>
      <li>Quem cobre esses postos hoje — efetivo, temporário ou empresa? ${d.proximoVencimento ? `O contrato com ${esc(d.proximoVencimento.fornecedores[0]?.nome ?? "a empresa atual")} será prorrogado?` : ""}</li>
      <li>A prefeitura paga fornecedores em dia? Houve atraso no último ano?</li>
      <li>Há concurso previsto para essas funções, ou seleção de temporários em curso?</li>
      <li>Qual a convenção coletiva das categorias na região?</li>
    </ol></div>
  </div>
  <div class="bloco"><h3 class="sub-h">As travas que não se negociam</h3>${vedacoes}</div>
</section>`;
}

// ---------------------------------------------------------------------------
// Anexo
// ---------------------------------------------------------------------------

function parteMetodo(d: DossieMaoDeObra): string {
  return `<section class="flow">
  <header class="parte"><span class="num">Anexo</span><h2 class="secao">Método, fontes e limites</h2><p class="secao-sub">Como cada número foi obtido, para quem quiser conferir.</p></header>
  <div class="duas">
    <div><h3 class="sub-h">Fontes</h3><ul class="lista-simples">${d.fontes.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>
    <div><h3 class="sub-h">Limites</h3><ul class="lista-simples">
      <li>Contrato publicado só no diário oficial ou no portal do município não aparece na Parte I. Câmara e consórcio ficam fora: contratam com CNPJ próprio.</li>
      <li>Conta como mão de obra o serviço com dedicação exclusiva — postos de apoio, limpeza predial, vigilância. Manutenção ou obra "com fornecimento de mão de obra" fica fora: o objeto é o resultado, não o posto.</li>
      <li>O custo do posto é parâmetro de planilha (${dec1.format(FATOR_CUSTO_POSTO.baixo)} a ${dec1.format(FATOR_CUSTO_POSTO.alto)} salários mínimos), não preço de mercado apurado.</li>
      <li>A folga na LRF trata todo posto como substituição de servidor — o caso mais restritivo.</li>
    </ul></div>
  </div>
  ${d.ausencias.length ? `<div class="ausencias"><h3>O que faltou nesta emissão</h3><ul>${d.ausencias.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : ""}
</section>`;
}

// ---------------------------------------------------------------------------
// Documento
// ---------------------------------------------------------------------------

export function generateDossieMaoDeObraHtml(input: DossieMaoDeObraInput): string {
  PUBLICO = input.publico ?? "prefeitura";
  const d = input.dossie;
  const geradoEm = input.geradoEm ?? new Date(d.geradoEm);
  const responsavel = input.responsavel ?? "Adriel Tavares";
  const dataEmissao = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(geradoEm);
  const marca = input.logoDataUri ? `<img src="${input.logoDataUri}" alt="" style="width:.42in;height:.42in;border-radius:8px">` : "";
  const g = d.gasto;
  const ver = veredito(d);
  const args = argumentosDoPublico(d);
  const atencao = args.filter((a) => a.tom === "risco").slice(0, 4);
  const aFavor = [...args.filter((a) => a.tom === "oportunidade"), ...args.filter((a) => a.tom === "contexto")].slice(0, 4);
  const nome = paraEquipe() ? "Dossiê da Mão de Obra" : "Diagnóstico da força de trabalho de apoio";

  const nxTemp = g?.temporarios != null
    ? `Pagos em ${g.exercicio} a contratados por prazo determinado — ${pc(g.pessoalEncargos ? (g.temporarios / g.pessoalEncargos) * 100 : null)} de todo o gasto com pessoal.`
    : "O balanço não trouxe o elemento nesta emissão.";
  const terc = g ? (g.terceirizacao34 ?? 0) + (g.locacao37 ?? 0) : 0;
  const nxTerc = terc
    ? `Pagos em ${g!.exercicio} a empresas que fornecem trabalhadores (elementos 34 e 37 do balanço).`
    : d.terceirizacaoRgf
      ? `O balanço não separa; o Relatório de Gestão Fiscal registra ${brlCurto(d.terceirizacaoRgf)} em 12 meses, com OS e cooperativa.`
      : "O balanço não registra terceirização em elemento próprio.";
  const nxLrf =
    d.lrf.percentualRcl != null
      ? `De cada <b>R$ 100</b> de receita corrente líquida, <b>R$ ${dec2.format(d.lrf.percentualRcl)}</b> vão para pessoal. ${d.lrf.folgaPrudencial != null && d.lrf.folgaPrudencial > 0 ? `Até o limite prudencial sobram <b>${brlCurto(d.lrf.folgaPrudencial)}</b> por ano.` : "Acima do prudencial, não há folga."}`
      : "O Tesouro não devolveu o percentual nesta emissão.";
  const nxRede = d.redeEscolar.escolas
    ? `Escolas da rede municipal, com ${n0(d.redeEscolar.matriculas)} alunos — cada uma com limpeza, merenda e portaria todo dia letivo.`
    : "Sem dado da rede nesta emissão.";

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>${nome} — ${esc(d.municipio)}/${esc(d.uf)}</title>
<style>${CSS_DOSSIE.replace("__RODAPE__", `${paraEquipe() ? "Dossiê da Mão de Obra · uso interno" : "Diagnóstico da força de trabalho de apoio"} · ${d.municipio.replace(/"/g, "")} — ${d.uf}`)}</style></head><body>

<section class="page cover">
  <div class="cover-top">
    <div style="display:flex;align-items:center;gap:.13in">${marca}<div><div class="marca">Global Sync</div><div class="marca-sub">Global Company Consultorias</div></div></div>
    <span class="conf">${paraEquipe() ? "Uso interno da equipe · confidencial" : "Diagnóstico municipal"}</span>
  </div>
  <div class="cover-mid">
    <span class="cover-tag">${paraEquipe() ? "Terceirização de mão de obra · levantamento" : "Força de trabalho de apoio"}</span>
    <h1>${paraEquipe() ? "Terceirização de\nmão de obra" : "Postos de apoio\nno município"}</h1>
    <p class="cover-sub">${paraEquipe() ? "Quem fornece mão de obra à prefeitura e até quando, quanto ela já gasta com trabalho fora do quadro, quanto cabe na Lei de Responsabilidade Fiscal e onde estão os postos — o levantamento que antecede a proposta." : "Quanto o município gasta com trabalho fora do quadro efetivo, o espaço na Lei de Responsabilidade Fiscal, onde estão os postos de apoio e como contratá-los com segurança — com dados oficiais."}</p>
    <div class="cover-muni"><em>Município</em><b>${esc(d.municipio)} — ${esc(d.uf)}</b></div>
    <div class="cover-hero" data-capa-destaque>
      <em>Trabalho fora do quadro efetivo${g ? ` · ${g.exercicio}` : ""}</em>
      <div class="val"><b>${brlCurto(g?.total)}</b><i>temporários e terceirização</i></div>
      <p>${esc(ver.titulo)}.</p>
    </div>
    <div class="cover-stats">
      <div class="cover-stat"><b>${pc(g?.participacao)}</b><span>do gasto com pessoal</span></div>
      <div class="cover-stat"><b>${pc(d.lrf.percentualRcl)}</b><span>da receita em pessoal (prudencial: ${pc(d.lrf.limitePrudencial)})</span></div>
      <div class="cover-stat"><b>${n0(d.redeEscolar.escolas)}</b><span>escolas municipais</span></div>
    </div>
  </div>
  <div class="cover-bot">
    <div><b>${esc(responsavel)} · Responsável Técnico</b>Global Company Consultorias</div>
    <div style="text-align:right"><b>Emitido em ${esc(dataEmissao)}</b>Tesouro Nacional · PNCP · INEP · IBGE · Ministério do Trabalho</div>
  </div>
</section>

<section class="page content">
  <div class="page-header"><strong>${nome}</strong><span>${esc(d.municipio)} — ${esc(d.uf)}</span></div>
  <div class="body">
    <div class="kicker">Em um minuto</div>
    <h2>${esc(ver.titulo)}</h2>
    <div class="veredito curto ${SELO[d.situacao]}"><span class="selo">${esc(ver.selo)}</span><p>${esc(ver.texto)}</p></div>
    <div class="nxs">
      ${numeroExplicado(brlCurto(g?.temporarios), "em temporários", nxTemp)}
      ${numeroExplicado(brlCurto(terc || d.terceirizacaoRgf), "em terceirização", nxTerc)}
      ${numeroExplicado(pc(d.lrf.percentualRcl, 2), "da receita em pessoal", nxLrf)}
      ${numeroExplicado(n0(d.redeEscolar.escolas), "escolas municipais", nxRede)}
    </div>
    <div class="duas sumario">
      <div>
        <h3 class="sub-h">O que pede atenção</h3>
        <ul class="achados">${atencao.map((a) => `<li class="a-risco"><b>${esc(a.destaque ?? "")}</b><span>${esc(a.titulo)}</span></li>`).join("") || `<li><span>Nenhum ponto crítico nas bases públicas.</span></li>`}</ul>
      </div>
      <div>
        <h3 class="sub-h">${paraEquipe() ? "Oportunidade e contexto" : "Também é importante saber"}</h3>
        <ul class="achados">${aFavor.map((a) => `<li class="a-${a.tom}"><b>${esc(a.destaque ?? "")}</b><span>${esc(a.titulo)}</span></li>`).join("")}</ul>
      </div>
    </div>
    <h3 class="sub-h" style="margin-top:.14in">O que vem nas próximas páginas</h3>
    <ol class="mapa">
      <li><b>${paraEquipe() ? "Quem fornece mão de obra hoje" : "Empresas contratadas"}</b> — contratos, fornecedores e vencimentos</li>
      <li><b>O gasto fora do quadro efetivo</b> — temporários, terceirização e locação de mão de obra</li>
      <li><b>${paraEquipe() ? "Quanto cabe" : "O espaço na LRF"}</b> — o limite de pessoal e o custo de postos de apoio</li>
      <li><b>Onde estão os postos</b> — a rede escolar e o setor público</li>
      <li><b>O trabalho na cidade</b> — procura por emprego, renda e empresas do setor</li>
      <li><b>${paraEquipe() ? "A oportunidade" : "Pontos de atenção"}</b> — com a fonte de cada número</li>
      <li><b>${paraEquipe() ? "Como se contrata" : "Como contratar com segurança"}</b> — o caminho da Lei 14.133 e os próximos passos</li>
    </ol>
  </div>
  <div class="page-footer"><span>Tesouro Nacional · PNCP · INEP · IBGE</span><span>2</span></div>
</section>

${parteQuemFornece(d)}
${parteGasto(d)}
${parteQuantoCabe(d)}
${parteOnde(d)}
${parteCidade(d)}
${parteArgumentos(d)}
${parteComoContratar(d)}
${parteMetodo(d)}

</body></html>`;
}
