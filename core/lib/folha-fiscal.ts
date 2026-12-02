/**
 * O tamanho da folha de pagamento do município — pelo SICONFI.
 *
 * Duas peças do Tesouro, cada uma respondendo uma pergunta:
 *
 * - **RGF, Anexo 1** (Poder Executivo — a câmara não é cliente): quanto a folha custou nos
 *   últimos 12 meses, mês a mês, e quanto ela pesa contra a receita corrente
 *   líquida — com os três limites da LRF (alerta 48,6%, prudencial 51,3% e
 *   máximo 54% para o Executivo). Puxado para os últimos cinco exercícios
 *   fechados e o período mais recente do ano em curso.
 * - **DCA, Anexo I-D**: a despesa por elemento. É onde aparece o que o RGF
 *   agrega — contratação temporária (04), vencimentos (11), obrigações
 *   patronais (13), terceirização de mão de obra que substitui servidor (34) e
 *   serviços de terceiros (36 e 39), onde mora um contrato de folha.
 *
 * Município pequeno entrega o RGF **simplificado e semestral**, e o SICONFI
 * trata os dois como demonstrativos distintos: consultar o anexo com o tipo
 * errado devolve 200 com lista vazia. Por isso cada exercício tenta as
 * combinações em ordem.
 */

const SICONFI = "https://apidatalake.tesouro.gov.br/ords/siconfi/tt";
const TIMEOUT_MS = 45_000;

interface ItemSiconfi {
  exercicio?: number;
  periodo?: number;
  periodicidade?: string;
  instituicao?: string;
  coluna?: string;
  cod_conta?: string;
  conta?: string;
  valor?: number;
}

async function consultar(caminho: string, params: Record<string, string | number>): Promise<ItemSiconfi[]> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${SICONFI}/${caminho}?${qs}`, {
      headers: { Accept: "application/json", "User-Agent": "Sync/1.0" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`SICONFI respondeu ${r.status}`);
    const json = (await r.json()) as { items?: ItemSiconfi[] };
    return json.items ?? [];
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// RGF Anexo 1 — leitura pura
// ---------------------------------------------------------------------------

export interface FolhaRgf {
  exercicio: number;
  periodo: number;
  periodicidade: string;
  simplificado: boolean;
  instituicao: string;
  /** Rótulo humano: "3º quadrimestre de 2025", "1º semestre de 2026". */
  rotuloPeriodo: string;
  despesaBruta: number | null;
  pessoalAtivo: number | null;
  inativosPensionistas: number | null;
  vencimentos: number | null;
  obrigacoesPatronais: number | null;
  /**
   * Terceirização ou contratação indireta de mão de obra que substitui
   * servidor (LRF art. 18 §1º, com a redação da LC 178/2021: inclui OS e
   * cooperativa). Por isso costuma ser maior que o elemento 34 da DCA.
   */
  terceirizacaoSubstitutiva: number | null;
  naoComputadas: number | null;
  despesaLiquida: number | null;
  dtp: number | null;
  dtpPercentual: number | null;
  rcl: number | null;
  rclAjustada: number | null;
  limiteMaximo: number | null;
  limitePrudencial: number | null;
  limiteAlerta: number | null;
  limiteMaximoPercentual: number | null;
  limitePrudencialPercentual: number | null;
  limiteAlertaPercentual: number | null;
  /** Despesa bruta mês a mês, do mais antigo ao período de referência. */
  meses: Array<{ competencia: string; bruta: number | null; ativo: number | null }>;
}

const COLUNA_12_MESES = /^total \(ultimos 12 meses\)/i;

function norm(s: string | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function achar(
  itens: ItemSiconfi[],
  conta: (cod: string, rotulo: string) => boolean,
  coluna: (c: string) => boolean,
): number | null {
  const item = itens.find((i) => conta(i.cod_conta ?? "", norm(i.conta)) && coluna(norm(i.coluna)));
  return typeof item?.valor === "number" && Number.isFinite(item.valor) ? item.valor : null;
}

function mesDeReferencia(periodicidade: string, periodo: number): number {
  if (periodicidade === "S") return periodo === 1 ? 6 : 12;
  return periodo * 4; // quadrimestre: abril, agosto, dezembro
}

export function rotuloDoPeriodo(periodicidade: string, periodo: number, exercicio: number): string {
  if (periodicidade === "S") return `${periodo}º semestre de ${exercicio}`;
  return `${periodo}º quadrimestre de ${exercicio}`;
}

/** Lê o Anexo 1 do RGF. `null` quando o demonstrativo não trouxe a despesa bruta. */
export function lerRgfAnexo1(
  todos: ItemSiconfi[],
  meta: { exercicio: number; periodo: number; periodicidade: string; simplificado: boolean },
): FolhaRgf | null {
  // O consórcio público com sede no município entrega o RGF dele sob o mesmo
  // id_ente, e o SICONFI devolve as duas instituições juntas — em Croatá/CE o
  // CPSI vinha primeiro e o relatório assinava a folha da prefeitura com o
  // nome do consórcio.
  const doEnte = todos.filter((i) => !/cons[oó]rcio/i.test(i.instituicao ?? ""));
  const itens = doEnte.length > 0 ? doEnte : todos;
  if (itens.length === 0) return null;
  const doze = (c: string) => COLUNA_12_MESES.test(c);
  const valor = (c: string) => c === "valor";
  const pct = (c: string) => c.startsWith("% sobre a rcl");

  const despesaBruta = achar(itens, (cod, r) => cod === "DespesaComPessoalBruta" || r.startsWith("despesa bruta com pessoal"), doze);
  if (despesaBruta === null) return null;

  const mesRef = mesDeReferencia(meta.periodicidade, meta.periodo);
  const meses: FolhaRgf["meses"] = [];
  for (let k = 11; k >= 0; k--) {
    const coluna = k === 0 ? "<mr>" : `<mr-${k}>`;
    const d = new Date(Date.UTC(meta.exercicio, mesRef - 1 - k, 1));
    meses.push({
      competencia: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
      bruta: achar(itens, (cod) => cod === "DespesaComPessoalBruta", (c) => c === coluna),
      ativo: achar(itens, (cod) => cod === "DespesaComPessoalAtivoBruta", (c) => c === coluna),
    });
  }

  return {
    ...meta,
    instituicao: itens[0]?.instituicao ?? "",
    rotuloPeriodo: rotuloDoPeriodo(meta.periodicidade, meta.periodo, meta.exercicio),
    despesaBruta,
    pessoalAtivo: achar(itens, (cod, r) => cod === "DespesaComPessoalAtivoBruta" || r === "pessoal ativo", doze),
    inativosPensionistas: achar(itens, (cod, r) => /Inativo/i.test(cod) || r.startsWith("pessoal inativo"), doze),
    vencimentos: achar(itens, (cod) => cod === "VencimentosVantagensEOutrasDespesasVariaveis", doze),
    obrigacoesPatronais: achar(itens, (cod) => cod === "ObrigacoesPatronais", doze),
    terceirizacaoSubstitutiva: achar(itens, (cod, r) => /Terceirizacao/i.test(cod) || r.includes("terceirizacao"), doze),
    naoComputadas: achar(itens, (cod) => cod === "DespesaComPessoalNaoComputada", doze),
    despesaLiquida: achar(itens, (cod) => cod === "DespesaComPessoalLiquida", doze),
    dtp: achar(itens, (cod) => cod === "DespesaComPessoalTotal", valor),
    dtpPercentual: achar(itens, (cod) => cod === "DespesaComPessoalTotal", pct),
    rcl: achar(itens, (cod) => cod === "ReceitaCorrenteLiquidaLimiteLegal", valor),
    rclAjustada: achar(itens, (cod) => cod === "ReceitaCorrenteLiquidaAjustada", valor),
    limiteMaximo: achar(itens, (cod) => cod === "LimiteMaximoDespesaComPessoalTotal", valor),
    limitePrudencial: achar(itens, (cod) => cod === "LimitePrudencialDespesaComPessoalTotal", valor),
    limiteAlerta: achar(itens, (cod) => cod === "LimiteDeAlertaDespesaComPessoalTotal", valor),
    limiteMaximoPercentual: achar(itens, (cod) => cod === "LimiteMaximoDespesaComPessoalTotal", pct),
    limitePrudencialPercentual: achar(itens, (cod) => cod === "LimitePrudencialDespesaComPessoalTotal", pct),
    limiteAlertaPercentual: achar(itens, (cod) => cod === "LimiteDeAlertaDespesaComPessoalTotal", pct),
    meses,
  };
}

/** As combinações a tentar, em ordem: a mais comum primeiro. */
function candidatos(exercicio: number, fechado: boolean) {
  const fim = fechado
    ? [
        { periodicidade: "Q", periodo: 3, tipo: "RGF" },
        { periodicidade: "S", periodo: 2, tipo: "RGF Simplificado" },
        { periodicidade: "S", periodo: 2, tipo: "RGF" },
      ]
    : [
        { periodicidade: "Q", periodo: 2, tipo: "RGF" },
        { periodicidade: "S", periodo: 1, tipo: "RGF Simplificado" },
        { periodicidade: "S", periodo: 1, tipo: "RGF" },
        { periodicidade: "Q", periodo: 1, tipo: "RGF" },
      ];
  return fim.map((c) => ({ ...c, exercicio }));
}

async function rgfDoExercicio(codigoIbge: string, exercicio: number, fechado: boolean, poder: "E" | "L") {
  for (const c of candidatos(exercicio, fechado)) {
    const itens = await consultar("rgf", {
      an_exercicio: c.exercicio,
      in_periodicidade: c.periodicidade,
      nr_periodo: c.periodo,
      co_tipo_demonstrativo: c.tipo,
      no_anexo: "RGF-Anexo 01",
      co_poder: poder,
      id_ente: codigoIbge,
    }).catch(() => []);
    const lido = lerRgfAnexo1(itens, {
      exercicio: c.exercicio,
      periodo: c.periodo,
      periodicidade: c.periodicidade,
      simplificado: c.tipo.includes("Simplificado"),
    });
    if (lido) return lido;
  }
  return null;
}

// ---------------------------------------------------------------------------
// DCA Anexo I-D — leitura pura
// ---------------------------------------------------------------------------

export interface ElementoDespesa {
  codigo: string;
  rotulo: string;
  valor: number;
}

export interface FolhaDca {
  exercicio: number;
  despesaTotal: number | null;
  pessoalEncargos: number | null;
  /** Elementos do grupo 3.1 (pessoal), aplicações diretas e intraorçamentárias somadas. */
  elementosPessoal: ElementoDespesa[];
  terceirizacaoElemento34: number | null;
  contratacaoTemporaria: number | null;
  /** Elemento 37 — locação de mão de obra que não substitui servidor (limpeza, vigilância, apoio). */
  locacaoMaoDeObra: number | null;
  servicosTerceirosPF: number | null;
  servicosTerceirosPJ: number | null;
  consultoria: number | null;
  tic: number | null;
}

const ROTULOS_ELEMENTO: Record<string, string> = {
  "01": "Aposentadorias e reformas",
  "03": "Pensões",
  "04": "Contratação por tempo determinado",
  "05": "Outros benefícios previdenciários",
  "07": "Contribuição a entidades fechadas de previdência",
  "08": "Outros benefícios assistenciais",
  "11": "Vencimentos e vantagens fixas",
  "13": "Obrigações patronais",
  "16": "Outras despesas variáveis",
  "34": "Terceirização que substitui servidor (34)",
  "67": "Depósitos compulsórios",
  "91": "Sentenças judiciais",
  "92": "Despesas de exercícios anteriores",
  "94": "Indenizações trabalhistas",
  "96": "Ressarcimento de pessoal requisitado",
};

const COLUNA_DCA = "Despesas Liquidadas";

export function lerDcaPessoal(itens: ItemSiconfi[], exercicio: number): FolhaDca | null {
  const liquidadas = itens.filter((i) => i.coluna === COLUNA_DCA);
  if (liquidadas.length === 0) return null;
  const por = (cod: string) => {
    const i = liquidadas.find((x) => x.cod_conta === cod);
    return typeof i?.valor === "number" ? i.valor : null;
  };
  // Soma o mesmo elemento em qualquer modalidade (90 direta, 91 intra, 71 consórcio).
  const somaElemento = (grupo: "1" | "3", elemento: string) => {
    let total = 0;
    let achou = false;
    for (const i of liquidadas) {
      const m = /^DO3\.(\d)\.(\d{2})\.(\d{2})\.00\.00$/.exec(i.cod_conta ?? "");
      if (m && m[1] === grupo && m[3] === elemento && typeof i.valor === "number") {
        total += i.valor;
        achou = true;
      }
    }
    return achou ? total : null;
  };

  const elementos = new Map<string, number>();
  for (const i of liquidadas) {
    const m = /^DO3\.1\.(\d{2})\.(\d{2})\.00\.00$/.exec(i.cod_conta ?? "");
    if (!m || m[2] === "00" || typeof i.valor !== "number") continue;
    elementos.set(m[2], (elementos.get(m[2]) ?? 0) + i.valor);
  }

  // O elemento 34 já apareceu nos dois grupos: a regra manda o 3.1, mas há
  // ente que classifica em 3.3.90.34. Os dois são a mesma coisa.
  const t34 = (somaElemento("1", "34") ?? 0) + (somaElemento("3", "34") ?? 0);

  return {
    exercicio,
    despesaTotal: por("TotalDespesas"),
    pessoalEncargos: por("DO3.1.00.00.00.00"),
    elementosPessoal: [...elementos.entries()]
      .map(([codigo, valor]) => ({ codigo, rotulo: ROTULOS_ELEMENTO[codigo] ?? `Elemento ${codigo}`, valor }))
      .filter((e) => e.valor > 0)
      .sort((a, b) => b.valor - a.valor),
    terceirizacaoElemento34: t34 > 0 ? t34 : somaElemento("1", "34") === null && somaElemento("3", "34") === null ? null : 0,
    contratacaoTemporaria: (somaElemento("1", "04") ?? 0) + (somaElemento("3", "04") ?? 0) || null,
    locacaoMaoDeObra: somaElemento("3", "37"),
    servicosTerceirosPF: somaElemento("3", "36"),
    servicosTerceirosPJ: somaElemento("3", "39"),
    consultoria: somaElemento("3", "35"),
    tic: somaElemento("3", "40"),
  };
}

// ---------------------------------------------------------------------------
// Coleta
// ---------------------------------------------------------------------------

export interface FolhaFiscal {
  /** Executivo, do exercício mais antigo ao período mais recente. */
  serie: FolhaRgf[];
  /** O período mais recente do Executivo — o que vai para a capa. */
  atual: FolhaRgf | null;
  /** Último exercício fechado: a comparação justa ano contra ano. */
  ultimoFechado: FolhaRgf | null;
  dca: FolhaDca | null;
  dcaAnterior: FolhaDca | null;
  ausencias: string[];
}

export async function coletarFolhaFiscal(codigoIbge: string, hoje = new Date()): Promise<FolhaFiscal> {
  const anoAtual = hoje.getFullYear();
  const fechados = Array.from({ length: 5 }, (_, i) => anoAtual - 5 + i);
  const ausencias: string[] = [];

  const [serieFechada, corrente] = await Promise.all([
    Promise.all(fechados.map((ano) => rgfDoExercicio(codigoIbge, ano, true, "E").catch(() => null))),
    rgfDoExercicio(codigoIbge, anoAtual, false, "E").catch(() => null),
  ]);
  const serie = [...serieFechada, corrente].filter((x): x is FolhaRgf => x !== null);
  const ultimoFechado = [...serieFechada].reverse().find((x): x is FolhaRgf => x !== null) ?? null;
  const atual = corrente ?? ultimoFechado;
  if (!atual) ausencias.push("O SICONFI não devolveu o Anexo 1 do RGF do Executivo em nenhum dos últimos seis exercícios.");

  // DCA: o exercício anterior costuma estar entregue a partir de maio.
  const dcas: FolhaDca[] = [];
  for (const ano of [anoAtual - 1, anoAtual - 2, anoAtual - 3]) {
    if (dcas.length === 2) break;
    const itens = await consultar("dca", { an_exercicio: ano, no_anexo: "DCA-Anexo I-D", id_ente: codigoIbge }).catch(() => []);
    // A DCA consolidada mistura câmara e prefeitura; a instituição é uma só por ente.
    const lido = lerDcaPessoal(itens, ano);
    if (lido) dcas.push(lido);
  }
  if (dcas.length === 0) ausencias.push("O SICONFI não devolveu a DCA (Anexo I-D) dos últimos três exercícios.");

  return { serie, atual, ultimoFechado, dca: dcas[0] ?? null, dcaAnterior: dcas[1] ?? null, ausencias };
}
