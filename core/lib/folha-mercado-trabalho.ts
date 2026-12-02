import { lerJsonDeDados } from "./dados-arquivo";

/**
 * O mercado de trabalho do município, visto do lado de quem paga a folha.
 *
 * Três fontes, três recortes:
 *
 * - **CEMPRE 2024** (IBGE, tabela 9528, todos os municípios): vínculos
 *   assalariados, unidades locais e massa salarial por seção da CNAE. É daqui
 *   que sai a frase que abre a conversa — em município pequeno a administração
 *   pública é, sozinha, a maior parte da folha formal da cidade. É também onde
 *   se contam os escritórios de contabilidade e as empresas de gestão de mão de
 *   obra instaladas ali: o concorrente local, ou o parceiro.
 * - **Censo 2022** (tabelas 10261, 9517 e 10289): quem trabalha, em que posição
 *   — servidor estatutário, contratado sem carteira, conta própria —, a
 *   desocupação e o rendimento. O contratado sem carteira no setor público é o
 *   vínculo mais frágil da folha municipal, e o Censo é a única fonte que o
 *   conta por município.
 * - **Novo CAGED** (snapshot local de 24 meses): o pulso mensal do emprego
 *   formal. Não inclui estatutário — por isso não mede a folha da prefeitura,
 *   e o texto do dossiê diz isso.
 */

const SIDRA = "https://apisidra.ibge.gov.br/values";
const TIMEOUT_MS = 30_000;

interface LinhaSidra {
  [k: string]: string;
}

async function sidra(caminho: string): Promise<LinhaSidra[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${SIDRA}/${caminho}`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; GlobalSync/1.0)" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`SIDRA respondeu ${r.status}`);
    const texto = await r.text();
    // O SIDRA responde 200 com texto puro quando a consulta não tem dado.
    if (!texto.trim().startsWith("[")) throw new Error(texto.slice(0, 120));
    const linhas = JSON.parse(texto) as LinhaSidra[];
    return linhas.slice(1);
  } finally {
    clearTimeout(timer);
  }
}

/** `-` é zero absoluto; `X`, `..` e `...` são sigilo ou ausência — viram `null`. */
export function valorSidra(v: string | undefined): number | null {
  if (v === undefined) return null;
  const t = v.trim();
  if (t === "-") return 0;
  if (t === "" || t === "X" || t === ".." || t === "..." || t === "x") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// CEMPRE
// ---------------------------------------------------------------------------

export interface SecaoCempre {
  letra: string;
  nome: string;
  unidades: number | null;
  assalariados: number | null;
  /** Mil reais no ano. */
  salariosMil: number | null;
}

export interface ClasseCempre {
  codigo: string;
  nome: string;
  unidades: number | null;
  assalariados: number | null;
}

export interface Cempre {
  ano: number | null;
  unidades: number | null;
  assalariados: number | null;
  salariosMil: number | null;
  secoes: SecaoCempre[];
  administracaoPublica: SecaoCempre | null;
  /** Classes que concorrem ou se associam a um serviço de folha. */
  classesDoRamo: ClasseCempre[];
}

/** As classes CNAE de quem vende serviço de folha, contabilidade ou mão de obra. */
export const CLASSES_DO_RAMO: Record<string, string> = {
  "69.20-6": "Contabilidade, consultoria e auditoria contábil e tributária",
  "70.20-4": "Consultoria em gestão empresarial",
  "78.30-2": "Fornecimento e gestão de recursos humanos para terceiros",
  "78.20-5": "Locação de mão de obra temporária",
  "82.11-3": "Serviços combinados de escritório e apoio administrativo",
  "78.10-8": "Seleção e agenciamento de mão de obra",
  "81.11-7": "Serviços combinados para apoio a edifícios",
  "81.21-4": "Limpeza em prédios e em domicílios",
  "80.11-1": "Vigilância e segurança privada",
  "62.02-3": "Desenvolvimento e licenciamento de software customizável",
  "62.03-1": "Desenvolvimento e licenciamento de software não customizável",
};

export function lerCempre(linhas: LinhaSidra[]): Cempre {
  const VAR = { unidades: "706", assalariados: "708", salarios: "662" } as const;
  const porCategoria = new Map<string, { nome: string; unidades: number | null; assalariados: number | null; salariosMil: number | null }>();
  let ano: number | null = null;
  for (const l of linhas) {
    const nome = l.D4N ?? "";
    ano = Number(l.D3N) || ano;
    const atual = porCategoria.get(nome) ?? { nome, unidades: null, assalariados: null, salariosMil: null };
    const v = valorSidra(l.V);
    if (l.D2C === VAR.unidades) atual.unidades = v;
    if (l.D2C === VAR.assalariados) atual.assalariados = v;
    if (l.D2C === VAR.salarios) atual.salariosMil = v;
    porCategoria.set(nome, atual);
  }

  const total = porCategoria.get("Total");
  const secoes: SecaoCempre[] = [];
  const classesDoRamo: ClasseCempre[] = [];
  for (const c of porCategoria.values()) {
    const secao = /^([A-U]) (.+)$/.exec(c.nome);
    if (secao) secoes.push({ letra: secao[1], nome: secao[2], unidades: c.unidades, assalariados: c.assalariados, salariosMil: c.salariosMil });
    const classe = /^(\d{2}\.\d{2}-\d) /.exec(c.nome);
    if (classe && CLASSES_DO_RAMO[classe[1]]) {
      classesDoRamo.push({ codigo: classe[1], nome: CLASSES_DO_RAMO[classe[1]], unidades: c.unidades, assalariados: c.assalariados });
    }
  }
  // Classe sem nenhuma unidade no município não aparece na resposta; a ausência
  // também é informação ("nenhum escritório de contabilidade"), então entra zerada.
  for (const [codigo, nome] of Object.entries(CLASSES_DO_RAMO)) {
    if (!classesDoRamo.some((c) => c.codigo === codigo)) classesDoRamo.push({ codigo, nome, unidades: 0, assalariados: 0 });
  }
  classesDoRamo.sort((a, b) => a.codigo.localeCompare(b.codigo));

  return {
    ano,
    unidades: total?.unidades ?? null,
    assalariados: total?.assalariados ?? null,
    salariosMil: total?.salariosMil ?? null,
    secoes: secoes.sort((a, b) => (b.assalariados ?? 0) - (a.assalariados ?? 0)),
    administracaoPublica: secoes.find((s) => s.letra === "O") ?? null,
    classesDoRamo,
  };
}

// ---------------------------------------------------------------------------
// Censo 2022
// ---------------------------------------------------------------------------

export interface CensoTrabalho {
  pessoas14mais: number | null;
  forcaDeTrabalho: number | null;
  ocupados: number | null;
  desocupados: number | null;
  taxaDesocupacao: number | null;
  setorPublico: number | null;
  estatutarios: number | null;
  publicoComCarteira: number | null;
  publicoSemCarteira: number | null;
  militares: number | null;
  privadoComCarteira: number | null;
  privadoSemCarteira: number | null;
  domesticos: number | null;
  domesticosSemCarteira: number | null;
  contaPropria: number | null;
  contaPropriaSemCnpj: number | null;
  empregadores: number | null;
  familiarAuxiliar: number | null;
  rendimentoMedio: number | null;
  rendimentoMediano: number | null;
  massaRendimentoMensal: number | null;
  /** % dos ocupados sem carteira, sem CNPJ ou auxiliar familiar — a informalidade do IBGE. */
  informalidade: number | null;
}

const POSICAO: Record<string, keyof CensoTrabalho> = {
  "31727": "setorPublico",
  "79370": "estatutarios",
  "79372": "publicoComCarteira",
  "79373": "publicoSemCarteira",
  "79369": "militares",
  "31722": "privadoComCarteira",
  "31723": "privadoSemCarteira",
  "31724": "domesticos",
  "79368": "domesticosSemCarteira",
  "79378": "contaPropria",
  "45937": "contaPropriaSemCnpj",
  "79377": "empregadores",
  "31731": "familiarAuxiliar",
};

export function lerCensoTrabalho(posicao: LinhaSidra[], forca: LinhaSidra[], rendimento: LinhaSidra[]): CensoTrabalho {
  const c: CensoTrabalho = {
    pessoas14mais: null, forcaDeTrabalho: null, ocupados: null, desocupados: null, taxaDesocupacao: null,
    setorPublico: null, estatutarios: null, publicoComCarteira: null, publicoSemCarteira: null, militares: null,
    privadoComCarteira: null, privadoSemCarteira: null, domesticos: null, domesticosSemCarteira: null, contaPropria: null,
    contaPropriaSemCnpj: null, empregadores: null, familiarAuxiliar: null, rendimentoMedio: null,
    rendimentoMediano: null, massaRendimentoMensal: null, informalidade: null,
  };
  for (const l of posicao) {
    const campo = POSICAO[l.D4C];
    if (campo) (c as unknown as Record<string, number | null>)[campo] = valorSidra(l.V);
    if (l.D4C === "96165") c.ocupados = valorSidra(l.V);
  }
  for (const l of forca) {
    const v = valorSidra(l.V);
    if (l.D4C === "32385") c.pessoas14mais = v;
    if (l.D4C === "32386") c.forcaDeTrabalho = v;
    if (l.D4C === "32387") c.ocupados = c.ocupados ?? v;
    if (l.D4C === "32446") c.desocupados = v;
  }
  for (const l of rendimento) {
    const v = valorSidra(l.V);
    if (l.D2C === "13424") c.massaRendimentoMensal = v;
    if (l.D2C === "13536") c.rendimentoMedio = v;
    if (l.D2C === "13537") c.rendimentoMediano = v;
  }
  if (c.forcaDeTrabalho && c.desocupados !== null) c.taxaDesocupacao = (c.desocupados / c.forcaDeTrabalho) * 100;
  if (c.ocupados) {
    const informais =
      (c.privadoSemCarteira ?? 0) + (c.publicoSemCarteira ?? 0) + (c.contaPropriaSemCnpj ?? 0) +
      (c.familiarAuxiliar ?? 0) + (c.domesticosSemCarteira ?? 0);
    c.informalidade = (informais / c.ocupados) * 100;
  }
  return c;
}

// ---------------------------------------------------------------------------
// CAGED
// ---------------------------------------------------------------------------

export interface MesCaged {
  competencia: string;
  admissoes: number;
  desligamentos: number;
  saldo: number;
}

export function lerCaged(
  snapshot: { competencias?: string[]; municipios?: Record<string, Array<[number, number]>> },
  codigoIbge: string,
): MesCaged[] {
  const linha = snapshot.municipios?.[codigoIbge];
  if (!Array.isArray(linha) || !Array.isArray(snapshot.competencias)) return [];
  return linha.flatMap((mov, i) => {
    const competencia = snapshot.competencias?.[i];
    if (!competencia || !Array.isArray(mov)) return [];
    return [{ competencia, admissoes: mov[0], desligamentos: mov[1], saldo: mov[0] - mov[1] }];
  });
}

// ---------------------------------------------------------------------------
// Coleta
// ---------------------------------------------------------------------------

export interface MercadoTrabalho {
  cempre: Cempre | null;
  censo: CensoTrabalho | null;
  caged: MesCaged[];
  ausencias: string[];
}

export async function coletarMercadoTrabalho(codigoIbge: string): Promise<MercadoTrabalho> {
  const ausencias: string[] = [];
  const [rCempre, rPosicao, rForca, rRendimento] = await Promise.allSettled([
    sidra(`t/9528/n6/${codigoIbge}/v/706,708,662/p/last/c12762/all`),
    sidra(`t/10261/n6/${codigoIbge}/v/4090/p/all/c11913/all/c2/6794/c86/95251`),
    sidra(`t/9517/n6/${codigoIbge}/v/1641/p/all/c629/all/c2/6794/c86/95251/c1568/120704`),
    sidra(`t/10289/n6/${codigoIbge}/v/all/p/all/c2/6794/c86/95251`),
  ]);

  let cempre: Cempre | null = null;
  if (rCempre.status === "fulfilled") cempre = lerCempre(rCempre.value);
  else ausencias.push("O IBGE não respondeu o Cadastro Central de Empresas (SIDRA, tabela 9528) nesta emissão.");

  let censo: CensoTrabalho | null = null;
  if (rPosicao.status === "fulfilled" || rForca.status === "fulfilled") {
    censo = lerCensoTrabalho(
      rPosicao.status === "fulfilled" ? rPosicao.value : [],
      rForca.status === "fulfilled" ? rForca.value : [],
      rRendimento.status === "fulfilled" ? rRendimento.value : [],
    );
  } else {
    ausencias.push("O IBGE não respondeu as tabelas de trabalho do Censo 2022 (SIDRA 10261 e 9517) nesta emissão.");
  }

  let caged: MesCaged[] = [];
  try {
    caged = lerCaged(lerJsonDeDados("data/caged-municipios.json"), codigoIbge);
  } catch {
    ausencias.push("O snapshot local do Novo CAGED não pôde ser lido.");
  }

  return { cempre, censo, caged, ausencias };
}
