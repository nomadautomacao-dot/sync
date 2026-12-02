import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Quem já cuida da folha de pagamento no município — pelo PNCP.
 *
 * ## Por que a API de consultas, e não o buscador do portal
 *
 * O buscador textual do PNCP (`/api/search`) filtra por município e palavra e
 * responde em décimos de segundo, mas fica atrás de um firewall que derruba a
 * conexão de qualquer cliente que não seja navegador. A API de consultas
 * (`/api/consulta/v1`) é a interface pública feita para sistemas: responde a
 * qualquer cliente, mas não tem filtro de texto e leva **~12 s por página de
 * 50**. Por isso a varredura é paralela e cacheada em disco, e por isso o
 * `GET` de prévia da rota não a dispara.
 *
 * ## O que a varredura cobre
 *
 * Toda contratação publicada com o código IBGE do município — prefeitura,
 * câmara, fundos, autarquias e consórcios sediados ali —, de 2023 em diante,
 * nas modalidades por onde folha, sistema de RH e banco da folha costumam
 * entrar. O objeto de cada uma passa por `classificarObjeto`.
 *
 * **Só o Executivo municipal conta** — prefeitura, fundos e instituto de
 * previdência dela. Os clientes da Global são prefeituras: câmara e consórcio
 * contratam com CNPJ próprio e saem da busca, assim como órgão estadual ou
 * federal instalado no município (campus, delegacia), que também
 * descartado: a folha dele não é a da prefeitura.
 *
 * ## Ausência de resultado não é ausência de contrato
 *
 * Município que publica pouco no PNCP pode ter o contrato da folha só no
 * diário oficial ou no portal do tribunal de contas. Por isso o volume
 * varrido vai junto com o resultado (`varredura`), e o modelo do dossiê só
 * afirma "não há prestador" quando a prefeitura publica o suficiente para que
 * a ausência signifique alguma coisa.
 */

const CONSULTA = "https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao";
const TAMANHO_PAGINA = 50;
const TIMEOUT_PAGINA_MS = 90_000;
const CONCORRENCIA_PAGINAS = 6;

/**
 * As modalidades varridas. Leilão entra porque é por ele que parte das
 * prefeituras vende o direito de processar a folha a um banco.
 */
export const MODALIDADES_VARRIDAS: Record<number, string> = {
  8: "Dispensa",
  9: "Inexigibilidade",
  6: "Pregão eletrônico",
  7: "Pregão presencial",
  4: "Concorrência eletrônica",
  5: "Concorrência presencial",
  12: "Credenciamento",
  1: "Leilão eletrônico",
  13: "Leilão presencial",
};

export const ANO_INICIAL_VARREDURA = 2023;

// ---------------------------------------------------------------------------
// Classificação do objeto — pura, coberta por teste
// ---------------------------------------------------------------------------

export type CategoriaFolha =
  | "terceirizacao"
  | "sistema"
  | "banco"
  | "consignado"
  | "previdencia"
  | "erp"
  | "mao_de_obra"
  | "assessoria";

export const ROTULO_CATEGORIA: Record<CategoriaFolha, string> = {
  terceirizacao: "Assessoria e processamento de folha",
  sistema: "Sistema de folha e RH",
  banco: "Banco da folha",
  consignado: "Consignações em folha",
  previdencia: "Previdência, eSocial e auditoria",
  erp: "Sistema de gestão (pode incluir folha)",
  mao_de_obra: "Fornecimento de mão de obra",
  assessoria: "Assessoria administrativa e contábil",
};

/** Quanto cada categoria disputa o mesmo serviço que a Global quer vender. */
export const PAPEL_CATEGORIA: Record<CategoriaFolha, "concorrente" | "tecnologia" | "adjacente"> = {
  terceirizacao: "concorrente",
  sistema: "tecnologia",
  erp: "tecnologia",
  banco: "adjacente",
  consignado: "adjacente",
  previdencia: "adjacente",
  // Quem fornece mão de obra processa a folha desses trabalhadores, e a empresa
  // de "serviços técnicos especializados" é o perfil de quem cuida da folha da
  // prefeitura sem que o objeto diga "folha" — o caso que motivou as duas.
  mao_de_obra: "concorrente",
  assessoria: "concorrente",
};

export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

// "folha" sozinha pega papel A4. Só conta a folha de pagamento.
const RE_FOLHA = /folhas? (de )?pagamentos?|folhas? salaria|folhas? de pessoal|folha mensal de pessoal/;
const RE_RH =
  /recursos humanos|departamento (de )?pessoal|setor (de )?pessoal|gestao de pessoa|gestao de pessoal|\brh\b|contra ?cheques?|holerites?/;
const RE_BANCO =
  /instituic\w* (financeir|bancari)|\bbanc(o|aria|ario|os)\b|creditos? (da|provenientes da|oriundos da) folha|centralizac\w* d\w* folha|processamento d\w* (creditos|pagamentos? d\w* folha)|exclusividade|cessao do direito|aquisicao do direito/;
const RE_CONSIGNADO = /consigna(do|dos|cao|coes|vel|veis|taria)|margem consignavel/;
const RE_SERVICO =
  /assessori|consultori|terceiriz|processamento|elaborac|gerenciamento|operacionaliz|apoio tecnico|execucao (de|dos) servicos tecnicos|servicos tecnicos especializados|prestacao de servicos (de|na|no|em) (folha|rh|recursos humanos|departamento)/;
const RE_SOFTWARE =
  /\bsistemas?\b|softwares?|licenc|locacao de (programa|aplicativ|solucao)|plataforma|aplicativo|solucao (tecnologica|informatizada|integrada)|cessao (de|do) (direito de )?uso|programas? de computador/;
// "Previdência" sozinha pega obra e perícia do instituto de previdência. Só
// conta o serviço que mexe no cadastro, no cálculo ou na obrigação do servidor.
const RE_PREVIDENCIA =
  /e-?social|dctf ?web|efd-?reinf|obrigacoes acessorias|comprev|compensacao previdenciaria|recadastramento|censo previdenciario|prova de vida|recuperacao de creditos? previdenciari|(calculo|avaliacao) atuarial|(consultoria|assessoria|gestao) previdenciaria|\brais\b|\bdirf\b|auditoria (da|de|na) folha/;
const RE_ERP =
  /(sistemas?|softwares?|solucao|licenca de uso|licenciamento)[^.;]{0,50}gestao (publica|municipal|administrativa)|gestao publica integrada|sistemas? (de )?administracao (publica|municipal)/;
const RE_MAO_DE_OBRA =
  /(locacao|fornecimento|terceirizacao|cessao|intermediacao) de mao[- ]de[- ]obra|mao[- ]de[- ]obra (terceirizada|temporaria)|dedicacao exclusiva de mao|postos? de trabalho|recrutamento e selecao|contratacao de pessoal (temporario|terceirizado)/;
const RE_ASSESSORIA_ADM =
  /(assessori|consultori)\w*( e (assessori|consultori)\w*)?( tecnic\w*)? (administrativ|contab|em gestao|de gestao|na gestao|a gestao|em administracao|previdenciar|tributari|financeir|orcamentari|patrimoni|de controle interno|ao controle interno)|servicos tecnicos (especializados|profissionais)[^.;]{0,80}(administrativ|gestao publica|contab|gestao de pessoa|apoio a gestao|controle interno)|apoio (tecnico )?(administrativo|a gestao)/;
// O que tem "assessoria" no nome e não é o segmento: advogado, engenheiro, médico, pedagogo.
const RE_FORA_DO_SEGMENTO =
  /advocac|advogad|juridic(?!o-administ)|engenhari|arquitet|obra|pedagog|formacao continuada|medic|saude|odontolog|ambiental|licitac|evento|show|festa|comunicacao|publicidade|imprensa|agricol|turism|\bsuas\b|assistencia social|protecao social|conselhos? (escolar|tutelar|municipa)|captacao de recursos|convenios|prestac\w* de contas/;

/**
 * Lê o objeto de uma contratação e diz se ela toca a folha, e como.
 *
 * A ordem das perguntas é a ordem de precedência: um pregão para "instituição
 * financeira processar a folha" menciona processamento e folha, e é banco, não
 * terceirização. Um contrato de "locação de sistema e assessoria de folha" é
 * terceirização — quem assessora disputa o mesmo serviço, com ou sem sistema
 * próprio.
 */
export function classificarObjeto(objeto: string): CategoriaFolha | null {
  // "Sistema de Registro de Preços" é procedimento de compra, não software.
  const t = normalizar(objeto).replace(/sistema de registro de precos/g, "registro de precos");
  const folha = RE_FOLHA.test(t);
  const rh = RE_RH.test(t);
  // Digitalizar o arquivo do RH não é processar a folha.
  if (/digitaliz/.test(t) && !folha) return null;

  if ((folha || /salari/.test(t)) && RE_BANCO.test(t) && !RE_SOFTWARE.test(t)) return "banco";
  if (RE_CONSIGNADO.test(t) && (folha || rh || /servidor/.test(t))) return "consignado";
  if ((folha || rh) && RE_SERVICO.test(t) && !/^\s*(aquisicao|compra) /.test(t)) {
    // "sistema de processamento de folha" é software; "assessoria ... e sistema" é serviço.
    if (RE_SOFTWARE.test(t) && !/assessori|consultori|terceiriz|apoio tecnico|servicos tecnicos/.test(t)) {
      return "sistema";
    }
    return "terceirizacao";
  }
  if ((folha || rh) && RE_SOFTWARE.test(t)) return "sistema";
  // Relógio de ponto controla jornada, não calcula folha: fica de fora.
  if (folha && /auditoria|recadastr|esocial/.test(t)) return "previdencia";
  if (RE_PREVIDENCIA.test(t)) return "previdencia";
  if (folha) return "terceirizacao";
  if (RE_ERP.test(t)) return "erp";
  // "Materiais e mão de obra especializada" é obra, poço e manutenção de veículo.
  if (RE_MAO_DE_OBRA.test(t) && !/engenhari|obra de|construc|perfurac|manutencao (corretiva|preventiva)|veicul|reforma/.test(t)) return "mao_de_obra";
  if (RE_ASSESSORIA_ADM.test(t) && !RE_FORA_DO_SEGMENTO.test(t)) return "assessoria";
  return null;
}

// ---------------------------------------------------------------------------
// Perfil do fornecedor — o parâmetro do segmento
// ---------------------------------------------------------------------------
//
// O objeto do contrato de quem cuida da folha raramente diz "folha": diz
// "serviços técnicos especializados", "assessoria administrativa", "fornecimento
// de mão de obra". O que denuncia o segmento é **quem é o fornecedor**. O caso
// que fixou a régua é a Rocha Prime Serviços Especializados (Barreiras/BA), que
// cuida da folha de Serra do Ramalho: CNAE principal 78.20-5 (mão de obra
// temporária), com 78.30-2, 70.20-4, 69.20-6, 82.11-3 e 82.19-9 entre as
// secundárias — e nenhum contrato dela no PNCP com a palavra folha.

export const CNAES_DO_SEGMENTO: Record<string, string> = {
  "7810800": "Seleção e agenciamento de mão de obra",
  "7820500": "Locação de mão de obra temporária",
  "7830200": "Fornecimento e gestão de recursos humanos para terceiros",
  "6920601": "Atividades de contabilidade",
  "6920602": "Consultoria e auditoria contábil e tributária",
  "7020400": "Consultoria em gestão empresarial",
  "8211300": "Serviços combinados de escritório e apoio administrativo",
  "8219999": "Serviços especializados de apoio administrativo",
};

export type ForcaSegmento = "forte" | "medio" | null;

/**
 * Forte: a atividade principal é do segmento. Médio: duas ou mais secundárias
 * são. Uma secundária só não basta — empresa de obra costuma listar
 * "apoio administrativo" entre trinta atividades.
 */
export function forcaDoSegmento(principal: string | null, secundarios: string[]): ForcaSegmento {
  const limpo = (c: string) => c.replace(/\D/g, "");
  if (principal && CNAES_DO_SEGMENTO[limpo(principal)]) return "forte";
  const n = secundarios.filter((c) => CNAES_DO_SEGMENTO[limpo(c)]).length;
  return n >= 2 ? "medio" : null;
}


// ---------------------------------------------------------------------------
// Órgão
// ---------------------------------------------------------------------------

export type TipoOrgao = "prefeitura" | "camara" | "fundo" | "previdencia" | "consorcio" | "autarquia" | "outro";

export const ROTULO_ORGAO: Record<TipoOrgao, string> = {
  prefeitura: "Prefeitura",
  camara: "Câmara Municipal",
  fundo: "Fundo municipal",
  previdencia: "Instituto de previdência",
  consorcio: "Consórcio público",
  autarquia: "Autarquia / serviço municipal",
  outro: "Outro órgão municipal",
};

/** Os órgãos que respondem à prefeitura — o cliente da Global. */
export const DO_EXECUTIVO: TipoOrgao[] = ["prefeitura", "fundo", "previdencia"];

export function tipoDoOrgao(razaoSocial: string): TipoOrgao {
  const t = normalizar(razaoSocial);
  if (/camara/.test(t)) return "camara";
  if (/consorcio/.test(t)) return "consorcio";
  if (/previd|\brpps\b|instituto de seguridade/.test(t)) return "previdencia";
  if (/^fundo|fundo municipal/.test(t)) return "fundo";
  if (/saae|autarquia|servico autonomo|superintendencia|fundacao|instituto/.test(t)) return "autarquia";
  if (/municipio|prefeitura|secretaria/.test(t)) return "prefeitura";
  return "outro";
}

// ---------------------------------------------------------------------------
// Varredura
// ---------------------------------------------------------------------------

/** O que se guarda de cada contratação: o suficiente para classificar e contar. */
export interface ContratacaoPncp {
  controle: string;
  cnpj: string;
  orgao: string;
  esfera: string;
  unidade: string;
  ano: number;
  sequencial: number;
  modalidade: string;
  amparo: string | null;
  objeto: string;
  situacao: string;
  publicadaEm: string;
  valorEstimado: number | null;
  valorHomologado: number | null;
}

interface RespostaConsulta {
  data?: Array<Record<string, unknown>>;
  totalPaginas?: number;
  totalRegistros?: number;
}

function numero(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export function lerContratacao(item: Record<string, unknown>): ContratacaoPncp {
  const orgao = (item.orgaoEntidade ?? {}) as Record<string, unknown>;
  const unidade = (item.unidadeOrgao ?? {}) as Record<string, unknown>;
  const amparo = (item.amparoLegal ?? null) as Record<string, unknown> | null;
  return {
    controle: texto(item.numeroControlePNCP),
    cnpj: texto(orgao.cnpj),
    orgao: texto(orgao.razaoSocial),
    esfera: texto(orgao.esferaId),
    unidade: texto(unidade.nomeUnidade),
    ano: Number(item.anoCompra) || 0,
    sequencial: Number(item.sequencialCompra) || 0,
    modalidade: texto(item.modalidadeNome),
    amparo: amparo ? texto(amparo.nome) || null : null,
    objeto: texto(item.objetoCompra),
    situacao: texto(item.situacaoCompraNome),
    publicadaEm: texto(item.dataPublicacaoPncp).slice(0, 10),
    // Zero no PNCP é campo não preenchido, não contratação gratuita.
    valorEstimado: positivo(item.valorTotalEstimado),
    valorHomologado: positivo(item.valorTotalHomologado),
  };
}

function positivo(v: unknown): number | null {
  const n = numero(v);
  return n !== null && n > 0 ? n : null;
}

// ---------------------------------------------------------------------------
// Limite de taxa do PNCP
// ---------------------------------------------------------------------------
//
// A API devolve 429 sem `Retry-After` quando recebe requisições demais. Medido
// em 29/11/2026: 4 e 8 simultâneas passam; 12 de uma vez derrubam todas, e a
// punição dura além dos segundos seguintes. Cada trabalhador insistindo sozinho
// prolonga a punição — por isso o freio é compartilhado: o primeiro 429 pausa
// todo mundo, e a pausa cresce a cada 429 seguido.

export class LimiteDoPncp extends Error {}

const freio = { ate: 0, seguidos: 0 };
const PAUSAS_429_MS = [5_000, 15_000, 30_000, 60_000, 90_000];

async function esperarFreio() {
  for (;;) {
    const falta = freio.ate - Date.now();
    if (falta <= 0) return;
    await new Promise((r) => setTimeout(r, Math.min(falta, 2_000)));
  }
}

async function fetchJson<T>(url: string, timeoutMs: number): Promise<{ status: number; corpo: T | null }> {
  await esperarFreio();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal, cache: "no-store" });
    if (r.status === 429) {
      const pausa = PAUSAS_429_MS[Math.min(freio.seguidos, PAUSAS_429_MS.length - 1)];
      freio.seguidos++;
      freio.ate = Math.max(freio.ate, Date.now() + pausa);
      throw new LimiteDoPncp("PNCP respondeu 429 (limite de requisições)");
    }
    freio.seguidos = 0;
    if (r.status === 204) return { status: 204, corpo: null };
    if (!r.ok) throw new Error(`PNCP respondeu ${r.status}`);
    return { status: r.status, corpo: (await r.json()) as T };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tenta de novo o que falhou. 429 não gasta tentativa comum: espera o freio e
 * repete, até `MAX_429` vezes — desistir no limite de taxa seria trocar uma
 * espera de um minuto por um dossiê que diz "a busca foi parcial".
 */
const MAX_429 = 8;
async function comRetentativa<T>(fn: () => Promise<T>, tentativas = 3): Promise<T> {
  let ultimo: unknown;
  let limites = 0;
  for (let i = 0; i < tentativas; ) {
    try {
      return await fn();
    } catch (erro) {
      ultimo = erro;
      if (erro instanceof LimiteDoPncp && limites < MAX_429) {
        limites++;
        continue;
      }
      i++;
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
  throw ultimo;
}

/** Roda `tarefas` com no máximo `limite` em voo. Preserva a ordem do resultado. */
export async function emPool<T, R>(itens: T[], limite: number, tarefa: (item: T) => Promise<R>): Promise<R[]> {
  const resultado: R[] = new Array(itens.length);
  let proximo = 0;
  async function trabalhador() {
    while (proximo < itens.length) {
      const i = proximo++;
      resultado[i] = await tarefa(itens[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limite, itens.length) }, trabalhador));
  return resultado;
}

const PASTA_CACHE = path.join(tmpdir(), "sync-pncp-folha");

interface FatiaCache {
  salvoEm: string;
  completa: boolean;
  registros: ContratacaoPncp[];
}

async function lerCache(chave: string, validadeMs: number): Promise<FatiaCache | null> {
  try {
    const bruto = JSON.parse(await readFile(path.join(PASTA_CACHE, `${chave}.json`), "utf8")) as FatiaCache;
    if (!bruto.completa) return null;
    if (Date.now() - new Date(bruto.salvoEm).getTime() > validadeMs) return null;
    return bruto;
  } catch {
    return null;
  }
}

async function gravarCache(chave: string, fatia: FatiaCache) {
  try {
    await mkdir(PASTA_CACHE, { recursive: true });
    await writeFile(path.join(PASTA_CACHE, `${chave}.json`), JSON.stringify(fatia));
  } catch {
    // Cache é conveniência: sem disco gravável, a próxima emissão só demora mais.
  }
}

interface FatiaVarrida {
  modalidade: number;
  ano: number;
  registros: ContratacaoPncp[];
  paginas: number;
  paginasFalhas: number;
}

/**
 * Varre todas as fatias (modalidade × ano) com um pool **global** de páginas.
 *
 * O volume é desigual: concorrência e leilão cabem numa página; dispensa de
 * cidade média passa de 60 páginas por ano. Varrer fatia por fatia deixava as
 * conexões ociosas enquanto a dispensa andava sozinha — Senhor do Bonfim/BA
 * passava de 15 minutos. Primeiro se lê a página 1 de cada fatia (que diz
 * quantas páginas há); depois todas as páginas restantes de todas as fatias
 * entram numa fila só.
 */
async function varrerFatias(
  codigoIbge: string,
  fatias: Array<{ modalidade: number; ano: number }>,
  hoje: Date,
): Promise<Array<FatiaVarrida | null>> {
  const anoAtual = hoje.getFullYear();
  const hojeTxt = hoje.toISOString().slice(0, 10).replace(/-/g, "");
  const url = (f: { modalidade: number; ano: number }, pagina: number) =>
    `${CONSULTA}?dataInicial=${f.ano}0101&dataFinal=${f.ano < anoAtual ? `${f.ano}1231` : hojeTxt}` +
    `&codigoModalidadeContratacao=${f.modalidade}&codigoMunicipioIbge=${codigoIbge}` +
    `&pagina=${pagina}&tamanhoPagina=${TAMANHO_PAGINA}`;

  interface Estado {
    fatia: { modalidade: number; ano: number };
    chave: string;
    registros: ContratacaoPncp[];
    totalPaginas: number;
    falhas: number;
    doCache: boolean;
    falhou: boolean;
  }

  // Fase 1: cache, ou a primeira página.
  const estados = await emPool(fatias, CONCORRENCIA_PAGINAS, async (fatia): Promise<Estado> => {
    const chave = `${codigoIbge}-${fatia.modalidade}-${fatia.ano}`;
    // Ano fechado muda pouco (retificação, resultado tardio); o corrente muda todo dia.
    const validade = fatia.ano < anoAtual ? 1000 * 60 * 60 * 24 * 7 : 1000 * 60 * 60 * 12;
    const cache = await lerCache(chave, validade);
    const base = { fatia, chave, totalPaginas: 1, falhas: 0, doCache: false, falhou: false };
    if (cache) return { ...base, registros: cache.registros, doCache: true };
    try {
      const r = await comRetentativa(() => fetchJson<RespostaConsulta>(url(fatia, 1), TIMEOUT_PAGINA_MS));
      return { ...base, registros: (r.corpo?.data ?? []).map(lerContratacao), totalPaginas: r.corpo?.totalPaginas ?? 1 };
    } catch {
      return { ...base, registros: [], falhou: true };
    }
  });

  // Fase 2: as páginas restantes de todas as fatias, numa fila só.
  const pendentes = estados.flatMap((e) =>
    e.doCache || e.falhou ? [] : Array.from({ length: Math.max(0, e.totalPaginas - 1) }, (_, i) => ({ e, pagina: i + 2 })),
  );
  await emPool(pendentes, CONCORRENCIA_PAGINAS, async ({ e, pagina }) => {
    try {
      const r = await comRetentativa(() => fetchJson<RespostaConsulta>(url(e.fatia, pagina), TIMEOUT_PAGINA_MS));
      e.registros.push(...(r.corpo?.data ?? []).map(lerContratacao));
    } catch {
      e.falhas++;
    }
  });

  return Promise.all(
    estados.map(async (e) => {
      if (e.falhou) return null;
      if (!e.doCache) {
        await gravarCache(e.chave, { salvoEm: new Date().toISOString(), completa: e.falhas === 0, registros: e.registros });
      }
      return {
        modalidade: e.fatia.modalidade,
        ano: e.fatia.ano,
        registros: e.registros,
        paginas: e.doCache ? 0 : e.totalPaginas,
        paginasFalhas: e.falhas,
      };
    }),
  );
}

// ---------------------------------------------------------------------------
// Detalhe dos achados: quem venceu
// ---------------------------------------------------------------------------

export interface PerfilFornecedor {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  municipio: string | null;
  uf: string | null;
  abertura: string | null;
  situacao: string | null;
  cnaePrincipal: string | null;
  cnaePrincipalDescricao: string | null;
  /** Só as atividades secundárias do segmento — as outras não ajudam a ler. */
  cnaesDoSegmento: Array<{ codigo: string; descricao: string }>;
  /** Todas as secundárias, só o código — outro segmento (mão de obra) lê daqui. */
  secundarios?: string[];
  segmento: ForcaSegmento;
}

export interface FornecedorAchado {
  nome: string;
  documento: string;
  tipoPessoa: string;
  valor: number;
  perfil?: PerfilFornecedor | null;
}

export interface AchadoFolha<C extends string = CategoriaFolha> extends ContratacaoPncp {
  categoria: C;
  tipoOrgao: TipoOrgao;
  fornecedores: FornecedorAchado[];
  /** Vigência do contrato correspondente, quando o órgão o publicou. */
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  /** `true` se a vigência alcança a data da emissão; `null` sem contrato publicado. */
  vigente: boolean | null;
  /**
   * De onde veio: o aviso de contratação, o contrato (objeto vago, achado pelo
   * CNAE do fornecedor), ou a informação da equipe.
   */
  origem: "contratacao" | "contrato" | "informado";
  link: string;
}

// ---------------------------------------------------------------------------
// Perfil do fornecedor pela Receita (BrasilAPI)
// ---------------------------------------------------------------------------

const BRASILAPI_CNPJ = "https://brasilapi.com.br/api/cnpj/v1";

export function lerPerfilBrasilApi(j: Record<string, unknown>): PerfilFornecedor {
  const cod = (v: unknown) => (v == null ? null : String(v).replace(/\D/g, "").padStart(7, "0"));
  const secundarios = Array.isArray(j.cnaes_secundarios) ? (j.cnaes_secundarios as Array<Record<string, unknown>>) : [];
  const principal = cod(j.cnae_fiscal);
  const codSec = secundarios.map((c) => cod(c.codigo) ?? "").filter(Boolean);
  return {
    cnpj: String(j.cnpj ?? "").replace(/\D/g, ""),
    razaoSocial: texto(j.razao_social),
    nomeFantasia: texto(j.nome_fantasia) || null,
    municipio: texto(j.municipio) || null,
    uf: texto(j.uf) || null,
    abertura: texto(j.data_inicio_atividade) || null,
    situacao: texto(j.descricao_situacao_cadastral) || null,
    cnaePrincipal: principal,
    cnaePrincipalDescricao: texto(j.cnae_fiscal_descricao) || null,
    cnaesDoSegmento: secundarios
      .filter((c) => CNAES_DO_SEGMENTO[cod(c.codigo) ?? ""])
      .map((c) => ({ codigo: cod(c.codigo) ?? "", descricao: texto(c.descricao) })),
    secundarios: codSec,
    segmento: forcaDoSegmento(principal, codSec),
  };
}

/**
 * As duas APIs abertas que espelham o cadastro da Receita, no mesmo formato.
 * A BrasilAPI recusa (403) o agente padrão do Node e aceita um que se
 * identifique; a Minha Receita é a reserva quando a primeira não responde.
 * O quadro societário vem junto na resposta e é descartado: só o CNAE interessa.
 */
const APIS_CNPJ = [BRASILAPI_CNPJ, "https://minhareceita.org"];
const AGENTE = "GlobalSync/1.0 (consulta de CNPJ de fornecedores públicos)";

/** Perfil na Receita; `null` para CPF ou quando nenhuma API responde. Cache de 30 dias. */
export async function perfilDoFornecedor(documento: string): Promise<PerfilFornecedor | null> {
  const cnpj = documento.replace(/\D/g, "");
  if (cnpj.length !== 14) return null;
  // v2: o perfil passou a guardar todas as secundárias.
  const chave = `cnpj2-${cnpj}`;
  const cache = await lerCacheGenerico<PerfilFornecedor>(chave, 1000 * 60 * 60 * 24 * 30);
  if (cache?.[0]) return cache[0];
  for (const base of APIS_CNPJ) {
    for (let t = 0; t < 2; t++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20_000);
        const r = await fetch(`${base}/${cnpj}`, {
          headers: { Accept: "application/json", "User-Agent": AGENTE },
          signal: controller.signal,
          cache: "no-store",
        });
        clearTimeout(timer);
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(String(r.status));
        const perfil = lerPerfilBrasilApi((await r.json()) as Record<string, unknown>);
        await gravarCacheGenerico(chave, [perfil]);
        return perfil;
      } catch {
        await new Promise((ok) => setTimeout(ok, 1500 * (t + 1)));
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Contratos: o fornecedor e a vigência
// ---------------------------------------------------------------------------
//
// Contratação direta de prefeitura pequena quase nunca publica o "resultado"
// do item — o aviso fica "em andamento" para sempre. Quem diz quem venceu, por
// quanto e até quando é o contrato. A consulta de contratos é a mais lenta da
// API (~50 s por página) e não filtra por texto, então ela roda em **janelas
// curtas**: em volta da data de cada aviso achado (o contrato sai dias depois),
// e nos três primeiros meses de cada ano, quando os contratos anuais de serviço
// são assinados — é ali que a empresa de objeto vago aparece pelo CNAE.

const CONSULTA_CONTRATOS = "https://pncp.gov.br/api/consulta/v1/contratos";
const TIMEOUT_CONTRATOS_MS = 150_000;
/** Teto de páginas por janela: uma janela que passa disso não é janela curta. */
const MAX_PAGINAS_JANELA = 6;

export interface ContratoPncp {
  controleCompra: string;
  cnpj: string;
  orgao: string;
  fornecedor: string;
  documento: string;
  tipoPessoa: string;
  objeto: string;
  valorGlobal: number | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  publicadoEm: string;
  esfera: string;
  unidade: string;
}

export function lerContrato(item: Record<string, unknown>): ContratoPncp {
  const orgao = (item.orgaoEntidade ?? {}) as Record<string, unknown>;
  const unidade = (item.unidadeOrgao ?? {}) as Record<string, unknown>;
  return {
    controleCompra: texto(item.numeroControlePncpCompra),
    cnpj: texto(orgao.cnpj),
    orgao: texto(orgao.razaoSocial),
    esfera: texto(orgao.esferaId),
    unidade: texto(unidade.nomeUnidade),
    fornecedor: texto(item.nomeRazaoSocialFornecedor),
    documento: texto(item.niFornecedor),
    tipoPessoa: texto(item.tipoPessoa),
    objeto: texto(item.objetoContrato),
    valorGlobal: positivo(item.valorGlobal),
    vigenciaInicio: texto(item.dataVigenciaInicio).slice(0, 10) || null,
    vigenciaFim: texto(item.dataVigenciaFim).slice(0, 10) || null,
    publicadoEm: texto(item.dataPublicacaoPncp).slice(0, 10),
  };
}

const iso8 = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

/** Contratos de um órgão numa janela de datas. `null` se a janela falhou. */
async function contratosNaJanela(cnpj: string, de: Date, ate: Date, hoje: Date): Promise<ContratoPncp[] | null> {
  const fim = ate > hoje ? hoje : ate;
  if (fim < de) return [];
  const chave = `contratos-${cnpj}-${iso8(de)}-${iso8(fim)}`;
  const fechada = fim.getTime() < hoje.getTime() - 1000 * 60 * 60 * 24 * 90;
  const cache = await lerCacheGenerico<ContratoPncp>(chave, fechada ? 1000 * 60 * 60 * 24 * 7 : 1000 * 60 * 60 * 12);
  if (cache) return cache;
  const url = (p: number) =>
    `${CONSULTA_CONTRATOS}?dataInicial=${iso8(de)}&dataFinal=${iso8(fim)}&cnpjOrgao=${cnpj}&pagina=${p}&tamanhoPagina=${TAMANHO_PAGINA}`;
  try {
    const primeira = await comRetentativa(() => fetchJson<RespostaConsulta>(url(1), TIMEOUT_CONTRATOS_MS), 2);
    const lista = (primeira.corpo?.data ?? []).map(lerContrato);
    const total = Math.min(primeira.corpo?.totalPaginas ?? 1, MAX_PAGINAS_JANELA);
    let falhou = false;
    const resto = await emPool(Array.from({ length: Math.max(0, total - 1) }, (_, i) => i + 2), 3, async (p) => {
      try {
        const r = await comRetentativa(() => fetchJson<RespostaConsulta>(url(p), TIMEOUT_CONTRATOS_MS), 2);
        return (r.corpo?.data ?? []).map(lerContrato);
      } catch {
        falhou = true;
        return [];
      }
    });
    for (const l of resto) lista.push(...l);
    if (!falhou) await gravarCacheGenerico(chave, lista);
    return lista;
  } catch {
    return null;
  }
}

async function lerCacheGenerico<T>(chave: string, validadeMs: number): Promise<T[] | null> {
  const c = await lerCache(chave, validadeMs);
  return c ? (c.registros as unknown as T[]) : null;
}

async function gravarCacheGenerico<T>(chave: string, registros: T[]) {
  await gravarCache(chave, { salvoEm: new Date().toISOString(), completa: true, registros: registros as unknown as ContratacaoPncp[] });
}

/** O contrato está em vigor na data? Sem fim de vigência, não se afirma nada. */
export function estaVigente(fim: string | null, hoje: Date): boolean | null {
  if (!fim) return null;
  return fim >= hoje.toISOString().slice(0, 10);
}

/** Objeto que nunca é serviço de folha, por mais que o fornecedor seja do segmento. */
const RE_NAO_SERVICO =
  /aquisic|compra|fornecimento de (materia|equipament|generos|combustiv|pec|kit|uniform|medicament)|obra|construc|reforma|paviment|locacao de (veicul|maquin|imove|automove|caminh)|transporte escolar|limpeza urbana|coleta de (residuo|lixo)|evento|show|festa|manutencao de (veicul|frota)/;

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------

export interface VarreduraPncp {
  anoInicial: number;
  anoFinal: number;
  modalidades: string[];
  /** Contratações municipais publicadas no período — o denominador da busca. */
  contratacoes: number;
  contratacoesPrefeitura: number;
  porAno: Array<{ ano: number; total: number; prefeitura: number }>;
  porOrgao: Array<{ orgao: string; tipo: TipoOrgao; total: number }>;
  /** Avisos da prefeitura por modalidade — a inexigibilidade é a que importa aqui. */
  prefeituraPorModalidade: Array<{ modalidade: string; total: number }>;
  inexigibilidadesPrefeitura: number;
  /** A prefeitura publica contratos no PNCP? `null` sem consulta. */
  prefeituraPublicaContratos: boolean | null;
  paginasFalhas: number;
  /** Fatias inteiras que não responderam (modalidade × ano). */
  fatiasFalhas: string[];
  /** Contratos lidos para achar fornecedor, vigência e CNAE. */
  contratosConsultados: number;
  /** Fornecedores cujo CNAE foi consultado na Receita. */
  perfisConsultados: number;
  duracaoMs: number;
}

export interface ResultadoPncpFolha<C extends string = CategoriaFolha> {
  achados: AchadoFolha<C>[];
  varredura: VarreduraPncp;
}

/**
 * O que muda de um segmento para outro na varredura: como ler o objeto, quando
 * um contrato de objeto vago merece a consulta do CNAE do fornecedor e o que
 * esse CNAE autoriza dizer. A coleta — fatias, janelas de contrato, perfis —
 * é a mesma para a folha e para a mão de obra.
 */
export interface SegmentoVarredura<C extends string> {
  classificar: (objeto: string) => C | null;
  /** Contrato solto, de objeto que não se classifica: vale consultar o fornecedor? */
  precisaPerfil: (objeto: string) => boolean;
  /** A categoria que o perfil do fornecedor autoriza num contrato de objeto vago. */
  categoriaPorPerfil: (perfil: PerfilFornecedor | null) => C | null;
  /** Para o prestador que a equipe informa e o PNCP não mostra. */
  informado: { categoria: C; objeto: string };
}

export const SEGMENTO_FOLHA: SegmentoVarredura<CategoriaFolha> = {
  classificar: classificarObjeto,
  precisaPerfil: (objeto) => {
    const t = normalizar(objeto);
    return /servic|assessor|consultor|apoio|gestao|mao de obra/.test(t) && !RE_NAO_SERVICO.test(t) && !RE_FORA_DO_SEGMENTO.test(t);
  },
  categoriaPorPerfil: (perfil) => (perfil?.segmento === "forte" ? "assessoria" : null),
  informado: {
    categoria: "terceirizacao",
    objeto: "Prestação de serviços de folha de pagamento à prefeitura, informada pela equipe da Global. O contrato não está publicado no PNCP.",
  },
};

export function buscarFolhaNoPncp(
  codigoIbge: string,
  opcoes: { hoje?: Date; anoInicial?: number; prestadoresInformados?: string[] } = {},
): Promise<ResultadoPncpFolha> {
  return varrerSegmentoNoPncp(codigoIbge, SEGMENTO_FOLHA, opcoes);
}

export async function varrerSegmentoNoPncp<C extends string>(
  codigoIbge: string,
  segmento: SegmentoVarredura<C>,
  opcoes: { hoje?: Date; anoInicial?: number; prestadoresInformados?: string[] } = {},
): Promise<ResultadoPncpFolha<C>> {
  const inicio = Date.now();
  const hoje = opcoes.hoje ?? new Date();
  const anoInicial = opcoes.anoInicial ?? ANO_INICIAL_VARREDURA;
  const anos = Array.from({ length: hoje.getFullYear() - anoInicial + 1 }, (_, i) => anoInicial + i);
  const fatias = anos.flatMap((ano) => Object.keys(MODALIDADES_VARRIDAS).map((m) => ({ ano, modalidade: Number(m) })));

  const varridas = await varrerFatias(codigoIbge, fatias, hoje);
  const fatiasFalhas = varridas.flatMap((f, i) =>
    f ? [] : [`${MODALIDADES_VARRIDAS[fatias[i].modalidade]} ${fatias[i].ano}`],
  );

  const vistos = new Set<string>();
  const municipais: ContratacaoPncp[] = [];
  let paginasFalhas = 0;
  for (const f of varridas) {
    if (!f) continue;
    paginasFalhas += f.paginasFalhas;
    for (const c of f.registros) {
      // Só o Executivo municipal: câmara, consórcio e órgão estadual ou
      // federal instalado no município não são cliente da Global.
      if (c.esfera !== "M" || !DO_EXECUTIVO.includes(tipoDoOrgao(c.orgao))) continue;
      if (vistos.has(c.controle)) continue;
      vistos.add(c.controle);
      municipais.push(c);
    }
  }

  const candidatos = municipais
    .map((c) => ({ c, categoria: segmento.classificar(c.objeto) }))
    .filter((x): x is { c: ContratacaoPncp; categoria: C } => x.categoria !== null);

  // A prefeitura: o CNPJ de "MUNICIPIO DE ..." que mais publica.
  const contagem = new Map<string, number>();
  for (const c of municipais) if (tipoDoOrgao(c.orgao) === "prefeitura") contagem.set(c.cnpj, (contagem.get(c.cnpj) ?? 0) + 1);
  const cnpjPrefeitura = [...contagem.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Janelas de contratos: em volta de cada aviso achado, e o início de cada
  // exercício recente na prefeitura.
  const DIA = 1000 * 60 * 60 * 24;
  const janelas = new Map<string, { cnpj: string; de: Date; ate: Date; tipo: "aviso" | "exercicio" }>();
  for (const { c } of candidatos) {
    const base = new Date(`${c.publicadaEm}T00:00:00Z`);
    const de = new Date(base.getTime() - 5 * DIA);
    const ate = new Date(base.getTime() + 60 * DIA);
    janelas.set(`${c.cnpj}-${iso8(de)}`, { cnpj: c.cnpj, de, ate, tipo: "aviso" });
  }
  if (cnpjPrefeitura) {
    for (const ano of [hoje.getFullYear() - 1, hoje.getFullYear()]) {
      janelas.set(`${cnpjPrefeitura}-ex-${ano}`, {
        cnpj: cnpjPrefeitura,
        de: new Date(Date.UTC(ano, 0, 1)),
        ate: new Date(Date.UTC(ano, 2, 31)),
        tipo: "exercicio",
      });
    }
  }
  const contratosFalhos: string[] = [];
  let contratosDaPrefeituraNoExercicio = 0;
  let janelasDeExercicioOk = 0;
  const lotes = await emPool([...janelas.values()], 2, async (j) => {
    const r = await contratosNaJanela(j.cnpj, j.de, j.ate, hoje);
    if (r === null) {
      contratosFalhos.push(`${j.cnpj} ${iso8(j.de)}`);
      return [];
    }
    if (j.tipo === "exercicio") {
      janelasDeExercicioOk++;
      contratosDaPrefeituraNoExercicio += r.length;
    }
    return r;
  });
  const contratos = [...new Map(lotes.flat().map((k) => [`${k.controleCompra}|${k.documento}|${k.objeto}`, k])).values()];
  const porCompra = new Map<string, ContratoPncp[]>();
  for (const k of contratos) {
    if (!k.controleCompra) continue;
    porCompra.set(k.controleCompra, [...(porCompra.get(k.controleCompra) ?? []), k]);
  }

  const achados: AchadoFolha<C>[] = candidatos.map(({ c, categoria }) => {
    const ks = porCompra.get(c.controle) ?? [];
    const fornecedores = new Map<string, FornecedorAchado>();
    for (const k of ks) {
      const f = fornecedores.get(k.documento) ?? { nome: k.fornecedor, documento: k.documento, tipoPessoa: k.tipoPessoa, valor: 0 };
      f.valor += k.valorGlobal ?? 0;
      fornecedores.set(k.documento, f);
    }
    const fim = ks.map((k) => k.vigenciaFim).filter((x): x is string => Boolean(x)).sort().pop() ?? null;
    const ini = ks.map((k) => k.vigenciaInicio).filter((x): x is string => Boolean(x)).sort()[0] ?? null;
    return {
      ...c,
      categoria,
      tipoOrgao: tipoDoOrgao(c.orgao),
      fornecedores: [...fornecedores.values()].sort((a, b) => b.valor - a.valor),
      vigenciaInicio: ini,
      vigenciaFim: fim,
      vigente: estaVigente(fim, hoje),
      origem: "contratacao",
      link: `https://pncp.gov.br/app/editais/${c.cnpj}/${c.ano}/${c.sequencial}`,
    };
  });

  // Contratos que não casaram com aviso achado: entram se o objeto toca a
  // folha, ou — o caso da empresa de objeto vago — se o objeto é serviço e o
  // fornecedor é do segmento pelo CNAE.
  const jaVistos = new Set(achados.map((a) => a.controle));
  const soltos = contratos.filter((k) => !(k.controleCompra && jaVistos.has(k.controleCompra)));
  const precisamPerfil = soltos.filter(
    (k) => !segmento.classificar(k.objeto) && k.documento.replace(/\D/g, "").length === 14 && segmento.precisaPerfil(k.objeto),
  );
  const docsParaPerfil = [...new Set([...precisamPerfil.map((k) => k.documento), ...achados.flatMap((a) => a.fornecedores.map((f) => f.documento))])]
    .filter((d) => d.replace(/\D/g, "").length === 14)
    .slice(0, 60);
  const perfis = new Map<string, PerfilFornecedor | null>();
  await emPool(docsParaPerfil, 3, async (d) => perfis.set(d, await perfilDoFornecedor(d)));

  for (const a of achados) for (const f of a.fornecedores) f.perfil = perfis.get(f.documento) ?? null;

  for (const k of soltos) {
    const perfil = perfis.get(k.documento) ?? null;
    const categoria = segmento.classificar(k.objeto) ?? (precisamPerfil.includes(k) ? segmento.categoriaPorPerfil(perfil) : null);
    if (!categoria) continue;
    const [, seqCompra, anoCompra] = /-(\d+)\/(\d{4})$/.exec(k.controleCompra) ?? [];
    achados.push({
      controle: k.controleCompra,
      cnpj: k.cnpj,
      orgao: k.orgao,
      esfera: k.esfera,
      unidade: k.unidade,
      ano: Number(anoCompra) || Number(k.publicadoEm.slice(0, 4)),
      sequencial: Number(seqCompra) || 0,
      modalidade: "Contrato",
      amparo: null,
      objeto: k.objeto,
      situacao: "Contrato publicado",
      publicadaEm: k.publicadoEm,
      valorEstimado: null,
      valorHomologado: k.valorGlobal,
      categoria,
      tipoOrgao: tipoDoOrgao(k.orgao),
      fornecedores: [{ nome: k.fornecedor, documento: k.documento, tipoPessoa: k.tipoPessoa, valor: k.valorGlobal ?? 0, perfil }],
      vigenciaInicio: k.vigenciaInicio,
      vigenciaFim: k.vigenciaFim,
      vigente: estaVigente(k.vigenciaFim, hoje),
      origem: "contrato",
      link: seqCompra ? `https://pncp.gov.br/app/editais/${k.cnpj}/${Number(anoCompra)}/${Number(seqCompra)}` : "https://pncp.gov.br/app/contratos",
    });
  }

  // O prestador que a equipe conhece e a base pública não mostra.
  for (const doc of opcoes.prestadoresInformados ?? []) {
    const perfil = await perfilDoFornecedor(doc);
    const cnpj = doc.replace(/\D/g, "");
    if (achados.some((a) => a.fornecedores.some((f) => f.documento.replace(/\D/g, "") === cnpj))) continue;
    achados.push({
      controle: `informado-${cnpj}`,
      cnpj: cnpjPrefeitura ?? "",
      orgao: "Prefeitura",
      esfera: "M",
      unidade: "",
      ano: hoje.getFullYear(),
      sequencial: 0,
      modalidade: "Informado pela equipe",
      amparo: null,
      objeto: segmento.informado.objeto,
      situacao: "Informado",
      publicadaEm: hoje.toISOString().slice(0, 10),
      valorEstimado: null,
      valorHomologado: null,
      categoria: segmento.informado.categoria,
      tipoOrgao: "prefeitura",
      fornecedores: [{ nome: perfil?.razaoSocial || cnpj, documento: cnpj, tipoPessoa: "PJ", valor: 0, perfil }],
      vigenciaInicio: null,
      vigenciaFim: null,
      vigente: null,
      origem: "informado",
      link: `https://solucoes.receita.fazenda.gov.br/servicos/cnpjreva/cnpjreva_solicitacao.asp`,
    });
  }
  achados.sort((a, b) => (a.origem === "informado" ? -1 : b.origem === "informado" ? 1 : b.publicadaEm.localeCompare(a.publicadaEm)));

  const porAno = anos.map((ano) => {
    const doAno = municipais.filter((c) => c.publicadaEm.startsWith(String(ano)));
    return { ano, total: doAno.length, prefeitura: doAno.filter((c) => tipoDoOrgao(c.orgao) === "prefeitura").length };
  });
  const orgaos = new Map<string, { orgao: string; tipo: TipoOrgao; total: number }>();
  for (const c of municipais) {
    const o = orgaos.get(c.cnpj) ?? { orgao: c.orgao, tipo: tipoDoOrgao(c.orgao), total: 0 };
    o.total++;
    orgaos.set(c.cnpj, o);
  }
  const daPrefeitura = municipais.filter((c) => tipoDoOrgao(c.orgao) === "prefeitura");
  const porModalidade = new Map<string, number>();
  for (const c of daPrefeitura) porModalidade.set(c.modalidade, (porModalidade.get(c.modalidade) ?? 0) + 1);

  return {
    achados,
    varredura: {
      anoInicial,
      anoFinal: hoje.getFullYear(),
      modalidades: Object.values(MODALIDADES_VARRIDAS),
      contratacoes: municipais.length,
      contratacoesPrefeitura: daPrefeitura.length,
      porAno,
      porOrgao: [...orgaos.values()].sort((a, b) => b.total - a.total),
      prefeituraPorModalidade: [...porModalidade.entries()].map(([modalidade, total]) => ({ modalidade, total })).sort((a, b) => b.total - a.total),
      inexigibilidadesPrefeitura: daPrefeitura.filter((c) => /inexigib/i.test(c.modalidade)).length,
      prefeituraPublicaContratos: janelasDeExercicioOk > 0 ? contratosDaPrefeituraNoExercicio > 0 : null,
      paginasFalhas,
      fatiasFalhas: [...fatiasFalhas, ...contratosFalhos.map((x) => `contratos ${x}`)],
      contratosConsultados: contratos.length,
      perfisConsultados: docsParaPerfil.length,
      duracaoMs: Date.now() - inicio,
    },
  };
}
