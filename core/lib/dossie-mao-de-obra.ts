import { SALARIO_MINIMO } from "@/core/domain/salario-minimo";

import type { Argumento } from "./dossie-folha";
import { coletarFolhaFiscal, type FolhaFiscal } from "./folha-fiscal";
import { coletarMercadoTrabalho, type ClasseCempre, type MercadoTrabalho } from "./folha-mercado-trabalho";
import { getInepCensoMunicipalRecord, type InepCensoMunicipalRecord } from "./inep-censo";
import { ROTULO_ORGAO, type AchadoFolha } from "./pncp-folha";
import {
  buscarMaoDeObraNoPncp,
  forcaMaoDeObra,
  ROTULO_MAO_DE_OBRA,
  type CategoriaMaoDeObra,
  type ResultadoPncpMaoDeObra,
} from "./pncp-mao-de-obra";
import { getRemuneracaoMunicipal, type RemuneracaoMunicipal } from "./remuneracao-docente";

/**
 * Dossiê da Mão de Obra — o levantamento para a terceirização de mão de obra.
 *
 * A Global quer ser a empresa que a prefeitura contrata e que, por sua vez,
 * contrata os trabalhadores e os põe nos postos de apoio — limpeza, portaria,
 * vigilância, merenda, apoio escolar. O dossiê responde, nesta ordem:
 *
 * 1. **Quem fornece hoje, e até quando?** Contratos de mão de obra com
 *    dedicação exclusiva publicados no PNCP pelo Executivo municipal. O
 *    vencimento é a porta de entrada.
 * 2. **Quanto a prefeitura já gasta com trabalho fora do quadro efetivo?**
 *    Temporários (elemento 04), terceirização que substitui servidor (34 e a
 *    linha do RGF), locação de mão de obra (37) — o mercado em reais.
 * 3. **Quanto cabe?** A posição na LRF: terceirização que faz o trabalho de
 *    cargo do quadro conta no limite de pessoal (art. 18, §1º). A folga até o
 *    prudencial, dividida pelo custo de um posto, é quantos postos cabem.
 * 4. **Onde estão os postos e quem os ocuparia?** A rede escolar municipal e o
 *    mercado de trabalho da cidade.
 *
 * `modelarDossieMaoDeObra` é pura; a coleta fica em `montarDossieMaoDeObra`.
 */

// ---------------------------------------------------------------------------
// Parâmetros
// ---------------------------------------------------------------------------

/** Abaixo disso a prefeitura publica pouco demais para a ausência significar algo. */
export const MINIMO_CONTRATACOES_ANO = 20;
/** Janela em que uma contratação achada ainda descreve "quem fornece hoje". */
export const MESES_VIGENCIA_PROVAVEL = 24;
/** Contrato que vence até aqui é janela aberta: a nova licitação já se prepara. */
export const MESES_JANELA = 6;
/**
 * O custo mensal de um posto de apoio, em múltiplos do salário mínimo: salário,
 * encargos e provisões (INSS, FGTS, férias, 13º, rescisão), benefícios,
 * uniforme e EPI, tributos, administração e margem. **Parâmetro de planilha,
 * não preço apurado** — o documento diz isso onde imprime o número. Quando
 * houver contratos de referência da Global, é aqui que muda.
 */
export const FATOR_CUSTO_POSTO = { baixo: 2.0, medio: 2.3, alto: 2.6 } as const;
/** Os portes da simulação, em postos. */
export const POSTOS_SIMULACAO = [20, 50, 100, 200];
/**
 * O custo direto do posto — salário, encargos e provisões, sem benefício,
 * insumo, tributo nem margem —, em múltiplos do salário. É o que a empresa
 * desembolsa antes de faturar.
 */
export const FATOR_CUSTO_DIRETO = 1.75;
/** Meses de folha que a empresa financia antes de receber: trabalha, paga, mede, fatura, recebe. */
export const MESES_CAPITAL_DE_GIRO = 2;
/** Temporários acima desta fatia do gasto com pessoal são o achado principal. */
export const FATIA_TEMPORARIOS_RELEVANTE = 0.1;

const LIMITES_PADRAO = { alerta: 48.6, prudencial: 51.3, maximo: 54 };

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------

export type SituacaoMaoDeObra = "vigente" | "janela" | "sem_vigente" | "fora_do_pncp" | "temporarios" | "aberto" | "indeterminado";

export interface ContratoMaoDeObra {
  categoria: CategoriaMaoDeObra;
  rotulo: string;
  orgao: string;
  objeto: string;
  modalidade: string;
  publicadaEm: string;
  fornecedores: Array<{ nome: string; documento: string; valor: number; forca: "forte" | "medio" | null; sede: string | null }>;
  valor: number | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  vigente: boolean | null;
  /** Meses até o fim da vigência; negativo se já venceu. */
  mesesParaVencer: number | null;
  link: string;
}

export interface PrestadorMaoDeObra {
  nome: string;
  documento: string;
  sede: string | null;
  cnae: string | null;
  forca: "forte" | "medio" | null;
  contratos: number;
  valor: number;
  vigenteAte: string | null;
  categorias: string[];
}

export interface GastoForaDoQuadro {
  exercicio: number;
  pessoalEncargos: number | null;
  temporarios: number | null;
  terceirizacao34: number | null;
  locacao37: number | null;
  pessoaFisica36: number | null;
  /** Temporários + terceirização (34) + locação de mão de obra (37). Sem o 36, que mistura aluguel de imóvel de PF. */
  total: number | null;
  /** O total sobre o gasto com pessoal. */
  participacao: number | null;
}

export interface FaixaPostos {
  postos: number;
  mensal: number;
  anual: number;
  /** Fatia da folga até o limite prudencial que esses postos ocupariam. */
  percentualDaFolga: number | null;
  capitalDeGiro: number;
}

export interface DossieMaoDeObra {
  municipio: string;
  uf: string;
  codigoIbge: string;
  populacao: number | null;
  geradoEm: string;

  pncp: ResultadoPncpMaoDeObra | null;
  fiscal: FolhaFiscal;
  mercado: MercadoTrabalho;
  rede: InepCensoMunicipalRecord | null;
  magisterio: RemuneracaoMunicipal | null;

  situacao: SituacaoMaoDeObra;
  veredito: { selo: string; titulo: string; texto: string };
  /** O mesmo achado para a mesa do gestor — sem "mercado", "concorrente" nem "janela". */
  vereditoPrefeitura: { selo: string; titulo: string; texto: string };

  contratos: ContratoMaoDeObra[];
  prestadores: PrestadorMaoDeObra[];
  proximoVencimento: ContratoMaoDeObra | null;
  lacunasPncp: string[];
  comoConfirmar: Array<{ onde: string; como: string; link: string | null }>;
  coberturaPncp: "boa" | "baixa" | "sem_dado";

  gasto: GastoForaDoQuadro | null;
  gastoAnterior: GastoForaDoQuadro | null;
  /** A linha "terceirização" do RGF, 12 meses — inclui OS e cooperativa desde a LC 178/2021. */
  terceirizacaoRgf: number | null;

  lrf: {
    percentualRcl: number | null;
    limiteAlerta: number;
    limitePrudencial: number;
    limiteMaximo: number;
    folgaPrudencial: number | null;
    situacao: string;
    periodo: string | null;
    despesaPessoal: number | null;
    serie: Array<{ exercicio: number; rotulo: string; bruta: number | null; dtpPercentual: number | null; rclAjustada: number | null }>;
  };

  simulacao: {
    salarioBase: number;
    atoSalario: string;
    custoPosto: { baixo: number; medio: number; alto: number };
    /** Quantos postos, ao custo médio, cabem na folga até o prudencial. */
    postosNaFolga: number | null;
    faixas: FaixaPostos[];
  };

  redeEscolar: {
    escolas: number | null;
    matriculas: number | null;
    creche: number | null;
    educacaoEspecial: number | null;
    tempoIntegral: number | null;
    ano: number | null;
  };

  mercadoLocal: {
    desocupados: number | null;
    taxaDesocupacao: number | null;
    rendimentoMediano: number | null;
    informalidade: number | null;
    saldo12m: number | null;
    admissoes12m: number | null;
    janelaCaged: string | null;
    empresasDoRamo: ClasseCempre[];
    administracaoPublica: number | null;
    publicoSemCarteira: number | null;
    setorPublico: number | null;
  };

  argumentos: Argumento[];
  ausencias: string[];
  fontes: string[];
}

export interface InsumosDossieMaoDeObra {
  municipio: string;
  uf: string;
  codigoIbge: string;
  populacao: number | null;
  geradoEm: Date;
  pncp: ResultadoPncpMaoDeObra | null;
  pncpErro?: string | null;
  fiscal: FolhaFiscal;
  mercado: MercadoTrabalho;
  rede: InepCensoMunicipalRecord | null;
  magisterio: RemuneracaoMunicipal | null;
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

const brl = (v: number) =>
  v >= 1_000_000
    ? `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`
    : v >= 1_000
      ? `R$ ${(v / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`
      : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
const pct = (v: number, casas = 1) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
const int = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Em dias, arredondado: 31/08 visto de 01/12 são nove meses, não os oito da diferença de calendário. */
function mesesAte(iso: string, hoje: Date): number {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Math.round((d.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24 * 30.44));
}

function mesesDesde(iso: string, hoje: Date): number {
  return -mesesAte(iso, hoje);
}

function eDaPrefeitura(a: AchadoFolha<CategoriaMaoDeObra>) {
  return a.tipoOrgao === "prefeitura" || a.tipoOrgao === "fundo" || a.tipoOrgao === "previdencia";
}

function situacaoLrf(p: number | null, l: typeof LIMITES_PADRAO): string {
  if (p === null) return "Não informado";
  if (p > l.maximo) return "Acima do limite máximo";
  if (p >= l.prudencial) return "Acima do limite prudencial";
  if (p >= l.alerta) return "Acima do limite de alerta";
  return "Abaixo do limite de alerta";
}

const soma = (...v: Array<number | null | undefined>) => {
  const validos = v.filter((x): x is number => typeof x === "number");
  return validos.length ? validos.reduce((s, x) => s + x, 0) : null;
};

export function gastoForaDoQuadro(dca: FolhaFiscal["dca"]): GastoForaDoQuadro | null {
  if (!dca) return null;
  const total = soma(dca.contratacaoTemporaria, dca.terceirizacaoElemento34, dca.locacaoMaoDeObra);
  return {
    exercicio: dca.exercicio,
    pessoalEncargos: dca.pessoalEncargos,
    temporarios: dca.contratacaoTemporaria,
    terceirizacao34: dca.terceirizacaoElemento34,
    locacao37: dca.locacaoMaoDeObra ?? null,
    pessoaFisica36: dca.servicosTerceirosPF,
    total,
    participacao: total != null && dca.pessoalEncargos ? (total / dca.pessoalEncargos) * 100 : null,
  };
}

/**
 * Onde achar quem fornece a mão de obra quando o PNCP não mostra. Na Bahia o
 * TCM publica a despesa por credor — atrás de captcha, então é conferência
 * manual da equipe, não coleta.
 */
export function comoConfirmarMaoDeObra(uf: string): DossieMaoDeObra["comoConfirmar"] {
  const lista: DossieMaoDeObra["comoConfirmar"] = [];
  if (uf === "BA") {
    lista.push({
      onde: "TCM-BA — Consulta de despesas",
      como: "Escolha o município e a entidade Prefeitura, ano corrente, e filtre os elementos 3.3.90.37 (locação de mão de obra), 3.3.90.34 (terceirização) e 3.3.90.39 (serviços de terceiros PJ). O credor que recebe todo mês valores parecidos é o candidato. Confira o CNPJ na Receita: CNAE 78.10-8, 78.20-5, 78.30-2, 81.11-7, 81.21-4 ou 80.11-1 é empresa de mão de obra.",
      link: "https://www.tcm.ba.gov.br/controle-social/consulta-de-despesas/",
    });
  }
  lista.push(
    {
      onde: "Portal da transparência do município",
      como: "Em despesas por credor ou por favorecido, procure pagamentos mensais a empresas de limpeza, vigilância, conservação ou fornecimento de mão de obra.",
      link: null,
    },
    {
      onde: "Diário oficial do município",
      como: "Busque \"dedicação exclusiva\", \"mão de obra\", \"postos de trabalho\" e \"extrato de contrato\". Contrato contínuo costuma ser assinado ou prorrogado de janeiro a março.",
      link: "https://queridodiario.ok.org.br/",
    },
  );
  return lista;
}

// ---------------------------------------------------------------------------
// Modelo
// ---------------------------------------------------------------------------

export function modelarDossieMaoDeObra(i: InsumosDossieMaoDeObra): DossieMaoDeObra {
  const hoje = i.geradoEm;
  const achados = (i.pncp?.achados ?? []).filter((a) => a.origem === "informado" || eDaPrefeitura(a));
  const ausencias = [...i.fiscal.ausencias, ...i.mercado.ausencias];
  if (!i.pncp) ausencias.unshift(`O PNCP não respondeu a varredura de contratações${i.pncpErro ? ` (${i.pncpErro})` : ""}. A pergunta "quem fornece mão de obra hoje" fica sem resposta nesta emissão.`);
  if (i.pncp && (i.pncp.varredura.paginasFalhas > 0 || i.pncp.varredura.fatiasFalhas.length > 0)) {
    ausencias.push(`A varredura do PNCP foi parcial: ${i.pncp.varredura.paginasFalhas} página(s) e ${i.pncp.varredura.fatiasFalhas.length} recorte(s) não responderam.`);
  }
  if (!i.rede) ausencias.push("O Censo Escolar não traz a rede municipal deste código IBGE.");

  // --- contratos -----------------------------------------------------------
  // Licitação revogada ou anulada não é prestação de ninguém.
  const validos = achados.filter((a) => !/revogad|anulad|desert|fracassad/i.test(a.situacao));
  const contratos: ContratoMaoDeObra[] = validos
    .map((a) => {
      const valor = a.valorHomologado ?? (a.fornecedores.reduce((s, f) => s + f.valor, 0) || a.valorEstimado || null);
      return {
        categoria: a.categoria,
        rotulo: ROTULO_MAO_DE_OBRA[a.categoria],
        orgao: ROTULO_ORGAO[a.tipoOrgao],
        objeto: a.objeto,
        modalidade: a.modalidade,
        publicadaEm: a.publicadaEm,
        fornecedores: a.fornecedores.map((f) => ({
          nome: f.nome,
          documento: f.documento,
          valor: f.valor,
          forca: forcaMaoDeObra(f.perfil),
          sede: f.perfil?.municipio ? `${f.perfil.municipio}/${f.perfil.uf ?? ""}` : null,
        })),
        valor,
        vigenciaInicio: a.vigenciaInicio,
        vigenciaFim: a.vigenciaFim,
        vigente: a.vigente,
        mesesParaVencer: a.vigenciaFim ? mesesAte(a.vigenciaFim, hoje) : null,
        link: a.link,
      };
    })
    .sort((a, b) => (b.vigenciaFim ?? b.publicadaEm).localeCompare(a.vigenciaFim ?? a.publicadaEm));

  const vigentes = contratos.filter((c) => c.vigente === true).sort((a, b) => (a.vigenciaFim ?? "").localeCompare(b.vigenciaFim ?? ""));
  const recentesSemVigencia = contratos.filter((c) => c.vigente === null && mesesDesde(c.publicadaEm, hoje) <= MESES_VIGENCIA_PROVAVEL);
  const proximoVencimento = vigentes[0] ?? null;

  const mapaPrestadores = new Map<string, PrestadorMaoDeObra>();
  for (const a of validos) {
    for (const f of a.fornecedores) {
      const chave = f.documento || f.nome;
      const p = mapaPrestadores.get(chave) ?? {
        nome: f.nome,
        documento: f.documento,
        sede: f.perfil?.municipio ? `${f.perfil.municipio}/${f.perfil.uf ?? ""}` : null,
        cnae: f.perfil?.cnaePrincipalDescricao ?? null,
        forca: forcaMaoDeObra(f.perfil),
        contratos: 0,
        valor: 0,
        vigenteAte: null,
        categorias: [],
      };
      p.contratos++;
      p.valor += f.valor;
      if (!p.categorias.includes(ROTULO_MAO_DE_OBRA[a.categoria])) p.categorias.push(ROTULO_MAO_DE_OBRA[a.categoria]);
      if (a.vigente && a.vigenciaFim && (!p.vigenteAte || a.vigenciaFim > p.vigenteAte)) p.vigenteAte = a.vigenciaFim;
      mapaPrestadores.set(chave, p);
    }
  }
  const prestadores = [...mapaPrestadores.values()].sort((a, b) => Number(Boolean(b.vigenteAte)) - Number(Boolean(a.vigenteAte)) || b.valor - a.valor);

  // --- cobertura do PNCP ---------------------------------------------------
  let coberturaPncp: DossieMaoDeObra["coberturaPncp"] = "sem_dado";
  let mediaAnual = 0;
  const lacunasPncp: string[] = [];
  const v = i.pncp?.varredura;
  if (v) {
    const cheios = v.porAno.filter((a) => a.ano < hoje.getFullYear());
    const base = cheios.length ? cheios : v.porAno;
    mediaAnual = base.length ? base.reduce((s, a) => s + a.prefeitura, 0) / base.length : 0;
    coberturaPncp = mediaAnual >= MINIMO_CONTRATACOES_ANO ? "boa" : "baixa";
    if (coberturaPncp === "baixa") lacunasPncp.push(`só ${int(mediaAnual)} contratação(ões) da prefeitura por ano em média no PNCP`);
    if (v.prefeituraPublicaContratos === false) lacunasPncp.push("nenhum contrato da prefeitura publicado no início dos dois últimos exercícios");
  }

  // --- gasto fora do quadro ------------------------------------------------
  const gasto = gastoForaDoQuadro(i.fiscal.dca);
  const gastoAnterior = gastoForaDoQuadro(i.fiscal.dcaAnterior);
  const atual = i.fiscal.atual;
  const terceirizacaoRgf = atual?.terceirizacaoSubstitutiva ?? null;
  const pagaTerceirizacao = (gasto?.terceirizacao34 ?? 0) + (gasto?.locacao37 ?? 0) + (terceirizacaoRgf ?? 0) > 0;
  const fatiaTemporarios = gasto?.temporarios && gasto.pessoalEncargos ? gasto.temporarios / gasto.pessoalEncargos : null;

  // --- LRF -----------------------------------------------------------------
  const limites = {
    alerta: atual?.limiteAlertaPercentual ?? LIMITES_PADRAO.alerta,
    prudencial: atual?.limitePrudencialPercentual ?? LIMITES_PADRAO.prudencial,
    maximo: atual?.limiteMaximoPercentual ?? LIMITES_PADRAO.maximo,
  };
  const folgaPrudencial = atual?.limitePrudencial != null && atual.dtp != null ? atual.limitePrudencial - atual.dtp : null;
  const lrf: DossieMaoDeObra["lrf"] = {
    percentualRcl: atual?.dtpPercentual ?? null,
    limiteAlerta: limites.alerta,
    limitePrudencial: limites.prudencial,
    limiteMaximo: limites.maximo,
    folgaPrudencial,
    situacao: situacaoLrf(atual?.dtpPercentual ?? null, limites),
    periodo: atual?.rotuloPeriodo ?? null,
    despesaPessoal: atual?.despesaBruta ?? null,
    serie: i.fiscal.serie.map((s) => {
      const fechado = (s.periodicidade === "Q" && s.periodo === 3) || (s.periodicidade === "S" && s.periodo === 2);
      return { exercicio: s.exercicio, rotulo: fechado ? String(s.exercicio) : `${s.exercicio}*`, bruta: s.despesaBruta, dtpPercentual: s.dtpPercentual, rclAjustada: s.rclAjustada };
    }),
  };
  const acimaPrudencial = lrf.percentualRcl != null && lrf.percentualRcl >= limites.prudencial;

  // --- simulação -----------------------------------------------------------
  const salario = SALARIO_MINIMO.valor;
  const custoPosto = {
    baixo: salario * FATOR_CUSTO_POSTO.baixo,
    medio: salario * FATOR_CUSTO_POSTO.medio,
    alto: salario * FATOR_CUSTO_POSTO.alto,
  };
  // Férias e 13º já estão nos encargos do fator: o ano tem doze faturas.
  const anualPorPosto = custoPosto.medio * 12;
  const postosNaFolga = folgaPrudencial != null && folgaPrudencial > 0 ? Math.floor(folgaPrudencial / anualPorPosto) : folgaPrudencial != null ? 0 : null;
  const simulacao: DossieMaoDeObra["simulacao"] = {
    salarioBase: salario,
    atoSalario: SALARIO_MINIMO.ato,
    custoPosto,
    postosNaFolga,
    faixas: POSTOS_SIMULACAO.map((postos) => {
      const mensal = postos * custoPosto.medio;
      return {
        postos,
        mensal,
        anual: mensal * 12,
        percentualDaFolga: folgaPrudencial && folgaPrudencial > 0 ? ((mensal * 12) / folgaPrudencial) * 100 : null,
        // O que se adianta é o custo direto — salário e encargos —, não a margem.
        capitalDeGiro: postos * salario * FATOR_CUSTO_DIRETO * MESES_CAPITAL_DE_GIRO,
      };
    }),
  };

  // --- rede e mercado ------------------------------------------------------
  const r = i.rede;
  const integral = r ? (r.tempoIntegralEducacaoInfantilMunicipal ?? 0) + (r.tempoIntegralEnsinoFundamentalMunicipal ?? 0) : null;
  const redeEscolar = {
    escolas: r?.escolasMunicipaisTotal ?? null,
    matriculas: r?.matriculasMunicipaisTotal ?? null,
    creche: r?.crecheMunicipal ?? null,
    educacaoEspecial: r?.educacaoEspecialMunicipal ?? null,
    tempoIntegral: integral,
    ano: r?.anoReferencia ?? null,
  };
  const censo = i.mercado.censo;
  const cempre = i.mercado.cempre;
  const ultimos12 = i.mercado.caged.slice(-12);
  const CLASSES_MAO_DE_OBRA = ["78.10-8", "78.20-5", "78.30-2", "81.11-7", "81.21-4", "80.11-1"];
  const mercadoLocal: DossieMaoDeObra["mercadoLocal"] = {
    desocupados: censo?.desocupados ?? null,
    taxaDesocupacao: censo?.taxaDesocupacao ?? null,
    rendimentoMediano: censo?.rendimentoMediano ?? null,
    informalidade: censo?.informalidade ?? null,
    saldo12m: ultimos12.length ? ultimos12.reduce((s, m) => s + m.saldo, 0) : null,
    admissoes12m: ultimos12.length ? ultimos12.reduce((s, m) => s + m.admissoes, 0) : null,
    janelaCaged: ultimos12.length ? `${ultimos12[0].competencia} a ${ultimos12[ultimos12.length - 1].competencia}` : null,
    empresasDoRamo: (cempre?.classesDoRamo ?? []).filter((c) => CLASSES_MAO_DE_OBRA.includes(c.codigo)),
    administracaoPublica: cempre?.administracaoPublica?.assalariados ?? null,
    publicoSemCarteira: censo?.publicoSemCarteira ?? null,
    setorPublico: censo?.setorPublico ?? null,
  };

  // --- veredito ------------------------------------------------------------
  const nomes = (lista: ContratoMaoDeObra[]) =>
    [...new Set(lista.flatMap((c) => c.fornecedores.map((f) => f.nome)))].slice(0, 3).join(", ") || "fornecedor não publicado no PNCP";
  const acimaMaximo = lrf.percentualRcl != null && lrf.percentualRcl > limites.maximo;
  const qualLimite = acimaMaximo ? "máximo" : "prudencial";
  const notaLrf = acimaPrudencial
    ? ` A folha está acima do limite ${qualLimite} da LRF (${pct(lrf.percentualRcl ?? 0, 2)}): posto novo que substitua servidor conta no limite, então a proposta é trocar vínculo — temporário por terceirizado —, não somar.`
    : "";
  let situacao: SituacaoMaoDeObra;
  let veredito: DossieMaoDeObra["veredito"];
  let vereditoPrefeitura: DossieMaoDeObra["vereditoPrefeitura"];

  if (proximoVencimento) {
    const meses = proximoVencimento.mesesParaVencer ?? 0;
    const janela = meses <= MESES_JANELA;
    situacao = janela ? "janela" : "vigente";
    const fim = dataBr(proximoVencimento.vigenciaFim!);
    veredito = {
      selo: janela ? "Janela aberta" : "Contrato vigente",
      titulo: janela ? `O contrato de mão de obra vence em ${meses <= 0 ? "menos de um mês" : `${meses} ${meses === 1 ? "mês" : "meses"}`}` : "A prefeitura já terceiriza mão de obra, com contrato vigente",
      texto: `${nomes([proximoVencimento])}${proximoVencimento.valor ? `, ${brl(proximoVencimento.valor)}` : ""}, vigente até ${fim}. ${
        janela
          ? "A licitação seguinte se prepara agora: é o momento de a Global estar no termo de referência e na pesquisa de preços."
          : `A entrada é a próxima licitação, ou a prorrogação que a administração decidir não fazer: contrato contínuo se renova a cada 12 meses só se ela quiser.`
      }${vigentes.length > 1 ? ` Há ${vigentes.length} contratos vigentes.` : ""}${notaLrf}`,
    };
    vereditoPrefeitura = {
      selo: "Com empresa contratada",
      titulo: "O município já conta com empresa para os postos de apoio",
      texto: `Hoje os postos de apoio contam com ${nomes(vigentes)}, em contrato vigente até ${fim}. Este diagnóstico mostra quanto o município gasta com trabalho fora do quadro efetivo, o espaço na Lei de Responsabilidade Fiscal e onde estão os postos.`,
    };
  } else if (contratos.length > 0) {
    situacao = "sem_vigente";
    const ultimo = contratos.slice().sort((a, b) => b.publicadaEm.localeCompare(a.publicadaEm))[0];
    veredito = {
      selo: "Já licitou",
      titulo: "A prefeitura já licitou mão de obra, e nenhum contrato vigente está publicado",
      texto: `A última contratação foi em ${ultimo.publicadaEm.slice(5, 7)}/${ultimo.publicadaEm.slice(0, 4)} (${ultimo.modalidade.toLowerCase()})${recentesSemVigencia.length ? ", sem contrato com vigência no PNCP" : ", com a vigência encerrada"}. A prefeitura conhece o modelo — o que se oferece é o próximo contrato. Confirme na reunião se há prorrogação ou contrato fora do PNCP.${notaLrf}`,
    };
    vereditoPrefeitura = {
      selo: "Já licitou o serviço",
      titulo: "O município já abriu licitação de mão de obra terceirizada",
      texto: "A prefeitura já licitou mão de obra terceirizada; o contrato vigente, se houver, não está publicado no Portal Nacional de Contratações. O diagnóstico segue com os números oficiais.",
    };
  } else if (i.pncp && pagaTerceirizacao) {
    situacao = "fora_do_pncp";
    const quanto = soma(gasto?.terceirizacao34, gasto?.locacao37) ?? terceirizacaoRgf ?? 0;
    veredito = {
      selo: "Confirmar fora do PNCP",
      titulo: "A prefeitura paga mão de obra terceirizada, e o contrato não está no PNCP",
      texto: `O balanço registra ${brl(quanto)} em terceirização ou locação de mão de obra, e nenhuma contratação desse tipo aparece no PNCP desde ${v?.anoInicial ?? 2023}${lacunasPncp.length ? ` (${lacunasPncp.join("; ")})` : ""}. Quem fornece se descobre pela despesa por credor — o roteiro está na Parte I.${notaLrf}`,
    };
    vereditoPrefeitura = {
      selo: "A confirmar",
      titulo: "O município paga mão de obra terceirizada",
      texto: "O balanço registra despesa com mão de obra terceirizada, e o contrato não está publicado no Portal Nacional de Contratações. O diagnóstico segue com os números oficiais.",
    };
  } else if (i.pncp && fatiaTemporarios != null && fatiaTemporarios >= FATIA_TEMPORARIOS_RELEVANTE) {
    situacao = "temporarios";
    veredito = {
      selo: "Mercado aberto",
      titulo: "A prefeitura não terceiriza: cobre os postos com contratos temporários",
      texto: `Nenhum contrato de mão de obra no PNCP, e ${brl(gasto!.temporarios!)} (${pct(fatiaTemporarios * 100)} do gasto com pessoal) em contratação por tempo determinado em ${gasto!.exercicio}. Temporário é para necessidade excepcional (Constituição, art. 37, IX); renovado ano a ano para posto permanente de apoio, é o que o Tribunal de Contas aponta. A terceirização regular desses postos é a proposta — nunca a de função de cargo efetivo, como professor.${notaLrf}`,
    };
    vereditoPrefeitura = {
      selo: "Sem empresa contratada",
      titulo: "Os postos de apoio são cobertos com contratos temporários",
      texto: `O município não tem contrato de mão de obra terceirizada publicado, e ${pct(fatiaTemporarios * 100)} do gasto com pessoal vai para contratos por tempo determinado. Este diagnóstico mostra o peso desse vínculo, o espaço na Lei de Responsabilidade Fiscal e onde estão os postos.`,
    };
  } else if (i.pncp) {
    situacao = "aberto";
    veredito = {
      selo: "Mercado aberto",
      titulo: "Nenhuma terceirização de mão de obra encontrada",
      texto: `Em ${int(v?.contratacoesPrefeitura ?? 0)} contratações da prefeitura no PNCP desde ${v?.anoInicial ?? 2023}, nenhuma de mão de obra com dedicação exclusiva, e o balanço não registra terceirização. Os postos de apoio são feitos por servidores${gasto?.temporarios ? ` e temporários (${brl(gasto.temporarios)} em ${gasto.exercicio})` : ""}.${
        coberturaPncp === "baixa"
          ? ` A prefeitura publica pouco no PNCP (${int(mediaAnual)} contratações por ano em média), então quem sustenta a conclusão é o balanço, sem elemento 34 nem 37 — confirme na reunião se há terceirização lançada como serviço comum (elemento 39).`
          : ""
      }${notaLrf}`,
    };
    vereditoPrefeitura = {
      selo: "Sem empresa contratada",
      titulo: "Os postos de apoio são feitos pelo quadro da prefeitura",
      texto: "O município não tem contrato de mão de obra terceirizada publicado. Este diagnóstico mostra o gasto com trabalho fora do quadro efetivo, o espaço na Lei de Responsabilidade Fiscal e onde estão os postos.",
    };
  } else {
    situacao = "indeterminado";
    veredito = {
      selo: "Confirmar na reunião",
      titulo: "A busca por contratos não pôde ser feita nesta emissão",
      texto: "O PNCP não respondeu. Os números de gasto, de LRF e de rede abaixo valem; quem fornece mão de obra hoje vai para a reunião.",
    };
    vereditoPrefeitura = { selo: "A confirmar", titulo: "Diagnóstico da força de trabalho de apoio", texto: "Os números oficiais de gasto, de limite fiscal e de rede estão abaixo." };
  }

  // --- argumentos ----------------------------------------------------------
  const argumentos: Argumento[] = [];
  const fDca = (g: GastoForaDoQuadro) => `Balanço anual (DCA ${g.exercicio}), SICONFI/Tesouro`;
  const fRgf = atual ? `Relatório de Gestão Fiscal (SICONFI/Tesouro), ${atual.rotuloPeriodo}` : "SICONFI";

  if (gasto?.temporarios && fatiaTemporarios != null && fatiaTemporarios >= 0.05) {
    const cresceu = gastoAnterior?.temporarios ? (gasto.temporarios / gastoAnterior.temporarios - 1) * 100 : null;
    argumentos.push({
      tom: "risco",
      titulo: "Contrato temporário pesa na folha",
      destaque: brl(gasto.temporarios),
      texto: `Em ${gasto.exercicio}, ${pct(fatiaTemporarios * 100)} do gasto com pessoal foi para contratação por tempo determinado${cresceu != null ? ` (${cresceu >= 0 ? "+" : ""}${pct(cresceu)} sobre ${gastoAnterior!.exercicio})` : ""}. Temporário é para necessidade excepcional; renovado ano a ano para o mesmo posto, é o primeiro vínculo que o Tribunal de Contas examina — e o que mais gera ação trabalhista na saída.`,
      fonte: `${fDca(gasto)}, elemento 04 · Constituição, art. 37, IX`,
    });
  }
  if (lrf.percentualRcl != null) {
    if (acimaPrudencial) {
      argumentos.push({
        tom: "risco",
        titulo: `A folha está acima do limite ${qualLimite}`,
        destaque: pct(lrf.percentualRcl, 2),
        texto: `De cada R$ 100 de receita corrente líquida, R$ ${lrf.percentualRcl.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} vão para pessoal (${acimaMaximo ? `máximo: ${pct(limites.maximo, 0)}` : `prudencial: ${pct(limites.prudencial)}`}). ${
          acimaMaximo
            ? "Acima do máximo, o município tem oito meses para reduzir o excesso, e enquanto isso não cria cargo, não dá reajuste além da revisão geral nem paga hora extra."
            : "Acima do prudencial não se cria cargo nem se paga hora extra."
        } Terceirização que faz trabalho de cargo do quadro conta no mesmo limite: a saída é reorganizar o vínculo, não somar postos.`,
        fonte: `${fRgf} · LRF, arts. 18, §1º, e 22`,
      });
    } else if (folgaPrudencial != null && folgaPrudencial > 0) {
      argumentos.push({
        tom: "oportunidade",
        titulo: "Há espaço na Lei de Responsabilidade Fiscal",
        destaque: brl(folgaPrudencial),
        texto: `Até o limite prudencial sobram ${brl(folgaPrudencial)} por ano${postosNaFolga ? ` — cerca de ${int(postosNaFolga)} postos de apoio ao custo de referência de ${brl(custoPosto.medio)} por mês` : ""}. É o teto mais conservador: o posto que não substitui cargo do quadro nem entra nessa conta.`,
        fonte: `${fRgf} · LRF, art. 18, §1º`,
      });
    }
  }
  if (pagaTerceirizacao) {
    const quanto = soma(gasto?.terceirizacao34, gasto?.locacao37);
    argumentos.push({
      tom: "contexto",
      titulo: "Parte do trabalho já é feita por empresas",
      destaque: brl(quanto ?? terceirizacaoRgf ?? 0),
      texto: quanto
        ? `Em ${gasto!.exercicio}, ${brl(quanto)} pagaram terceirização e locação de mão de obra${terceirizacaoRgf ? `; o Relatório de Gestão Fiscal soma ${brl(terceirizacaoRgf)} em 12 meses, porque inclui também OS e cooperativa` : ""}.`
        : `O Relatório de Gestão Fiscal registra ${brl(terceirizacaoRgf ?? 0)} em 12 meses de terceirização e contratação indireta (inclui OS e cooperativa).`,
      fonte: quanto ? `${fDca(gasto!)}, elementos 34 e 37` : `${fRgf} · LRF, art. 18, §1º`,
    });
  }
  const dca = i.fiscal.dca;
  if (dca) {
    const trabalhista = dca.elementosPessoal.filter((e) => ["91", "94"].includes(e.codigo)).reduce((s, e) => s + e.valor, 0);
    if (trabalhista >= 50_000) {
      argumentos.push({
        tom: "risco",
        titulo: "O município paga sentenças e indenizações de pessoal",
        destaque: brl(trabalhista),
        texto: `Em ${dca.exercicio}, ${brl(trabalhista)} saíram para sentenças judiciais e indenizações trabalhistas de pessoal. Com empresa contratada, o passivo do trabalhador é dela — a prefeitura responde só se falhar em fiscalizar.`,
        fonte: `Balanço anual (DCA ${dca.exercicio}), elementos 91 e 94 · Lei 14.133/2021, art. 121`,
      });
    }
  }
  if (redeEscolar.escolas) {
    argumentos.push({
      tom: "contexto",
      titulo: "A rede escolar é onde estão os postos",
      destaque: int(redeEscolar.escolas),
      texto: `${int(redeEscolar.escolas)} escolas municipais e ${int(redeEscolar.matriculas ?? 0)} matrículas (Censo ${redeEscolar.ano}). Cada escola funciona com limpeza, merenda e portaria todos os dias letivos${redeEscolar.tempoIntegral ? `, e ${int(redeEscolar.tempoIntegral)} alunos ficam em tempo integral, com refeição a mais` : ""}.`,
      fonte: `INEP, Censo Escolar ${redeEscolar.ano}`,
    });
  }
  if (redeEscolar.educacaoEspecial && redeEscolar.educacaoEspecial >= 20) {
    argumentos.push({
      tom: "oportunidade",
      titulo: "Alunos com deficiência têm direito a profissional de apoio",
      destaque: int(redeEscolar.educacaoEspecial),
      texto: `${int(redeEscolar.educacaoEspecial)} matrículas de educação especial na rede municipal. A Lei Brasileira de Inclusão garante profissional de apoio escolar para higiene, alimentação e locomoção a quem precisa — posto que a prefeitura tem de cobrir, e que pode ser terceirizado.`,
      fonte: `INEP, Censo Escolar ${redeEscolar.ano} · Lei 13.146/2015, arts. 3º, XIII, e 28, XVII`,
    });
  }
  if (mercadoLocal.desocupados && mercadoLocal.desocupados > 0) {
    argumentos.push({
      tom: "contexto",
      titulo: "Há gente na cidade procurando trabalho",
      destaque: int(mercadoLocal.desocupados),
      texto: `No Censo 2022, ${int(mercadoLocal.desocupados)} moradores procuravam trabalho${mercadoLocal.taxaDesocupacao != null ? ` (${pct(mercadoLocal.taxaDesocupacao)} da força de trabalho)` : ""}${mercadoLocal.informalidade != null ? `, e ${pct(mercadoLocal.informalidade, 0)} dos ocupados eram informais` : ""}. Posto de apoio terceirizado é emprego com carteira assinada na própria cidade.`,
      fonte: "IBGE, Censo 2022 (SIDRA 10289 e 10261)",
    });
  }
  const mg = i.magisterio;
  if (mg && mg.temporariosPct != null && mg.temporariosPct >= 15) {
    argumentos.push({
      tom: "risco",
      interno: true,
      titulo: "Professor temporário não é posto de terceirização",
      destaque: pct(mg.temporariosPct, 0),
      texto: `${int(mg.temporarios)} professores (${pct(mg.temporariosPct, 0)} do magistério) são temporários. Parte do elemento 04 é isso, e docência é cargo efetivo: terceirizar professor é burla ao concurso, com contrato anulado e responsabilização do prefeito e da empresa. O mercado é o apoio.`,
      fonte: `FNDE, SIOPE — remuneração do magistério, ${mg.ano}`,
    });
  }
  const concorrentesLocais = mercadoLocal.empresasDoRamo.reduce((s, c) => s + (c.unidades ?? 0), 0);
  if (cempre) {
    argumentos.push({
      tom: concorrentesLocais === 0 ? "oportunidade" : "contexto",
      interno: true,
      titulo: concorrentesLocais === 0 ? "Nenhuma empresa de mão de obra sediada na cidade" : "Empresas de mão de obra na cidade",
      destaque: int(concorrentesLocais),
      texto:
        concorrentesLocais === 0
          ? `O IBGE não registra empresa de limpeza, vigilância ou fornecimento de mão de obra no município (${cempre.ano}). Quem disputar o pregão vem de fora.`
          : `O IBGE registra ${int(concorrentesLocais)} empresa(s) de limpeza, vigilância ou fornecimento de mão de obra no município (${cempre.ano}). São quem disputa o pregão — ou subcontratada para a operação local.`,
      fonte: `IBGE, CEMPRE ${cempre.ano}, classes 78, 80.11 e 81`,
    });
  }

  const fontes = [
    i.pncp ? `PNCP — API de consultas, contratações publicadas de ${i.pncp.varredura.anoInicial} a ${i.pncp.varredura.anoFinal} (${int(i.pncp.varredura.contratacoesPrefeitura)} da prefeitura varridas)` : null,
    atual ? `SICONFI/Tesouro Nacional — RGF Anexo 1, ${i.fiscal.serie.map((s) => s.rotuloPeriodo).join("; ")}` : null,
    dca ? `SICONFI/Tesouro Nacional — DCA Anexo I-D, ${[dca.exercicio, i.fiscal.dcaAnterior?.exercicio].filter(Boolean).join(" e ")}` : null,
    r ? `INEP — Censo Escolar ${r.anoReferencia}, rede municipal` : null,
    cempre ? `IBGE — Cadastro Central de Empresas ${cempre.ano} (SIDRA 9528)` : null,
    censo ? "IBGE — Censo Demográfico 2022, trabalho e rendimento (SIDRA 10261, 9517, 10289)" : null,
    i.mercado.caged.length ? "Novo CAGED (MTE), via IPEADATA — admissões e desligamentos mensais" : null,
    mg ? `FNDE — SIOPE, remuneração do magistério ${mg.ano}` : null,
    `Salário mínimo: ${SALARIO_MINIMO.ato}`,
  ].filter((x): x is string => Boolean(x));

  return {
    municipio: i.municipio,
    uf: i.uf,
    codigoIbge: i.codigoIbge,
    populacao: i.populacao,
    geradoEm: hoje.toISOString(),
    pncp: i.pncp,
    fiscal: i.fiscal,
    mercado: i.mercado,
    rede: r,
    magisterio: mg,
    situacao,
    veredito,
    vereditoPrefeitura,
    contratos,
    prestadores,
    proximoVencimento,
    lacunasPncp,
    comoConfirmar: comoConfirmarMaoDeObra(i.uf),
    coberturaPncp,
    gasto,
    gastoAnterior,
    terceirizacaoRgf,
    lrf,
    simulacao,
    redeEscolar,
    mercadoLocal,
    argumentos,
    ausencias,
    fontes,
  };
}

// ---------------------------------------------------------------------------
// Coleta
// ---------------------------------------------------------------------------

export async function montarDossieMaoDeObra(
  params: { codigoIbge: string; municipio: string; uf: string; populacao: number | null },
  geradoEm = new Date(),
  opcoes: { pularPncp?: boolean; prestadoresInformados?: string[] } = {},
): Promise<DossieMaoDeObra> {
  const codigo = params.codigoIbge.replace(/\D/g, "");
  const [pncp, fiscal, mercado] = await Promise.all([
    opcoes.pularPncp
      ? Promise.resolve({ ok: null as ResultadoPncpMaoDeObra | null, erro: "não consultado na prévia" })
      : buscarMaoDeObraNoPncp(codigo, { hoje: geradoEm, prestadoresInformados: opcoes.prestadoresInformados })
          .then((ok) => ({ ok, erro: null as string | null }))
          .catch((e: unknown) => ({ ok: null, erro: e instanceof Error ? e.message : String(e) })),
    coletarFolhaFiscal(codigo, geradoEm),
    coletarMercadoTrabalho(codigo),
  ]);
  return modelarDossieMaoDeObra({
    ...params,
    codigoIbge: codigo,
    geradoEm,
    pncp: pncp.ok,
    pncpErro: pncp.erro,
    fiscal,
    mercado,
    rede: getInepCensoMunicipalRecord(codigo),
    magisterio: getRemuneracaoMunicipal(codigo),
  });
}
