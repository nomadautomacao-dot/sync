import { LIMITE_DISPENSA_POR_VALOR_CENTS } from "@/core/domain/contratacao-direta";

import { coletarFolhaFiscal, type FolhaFiscal, type FolhaRgf } from "./folha-fiscal";
import { coletarMercadoTrabalho, type MercadoTrabalho } from "./folha-mercado-trabalho";
import { getFundebReceitasOficiais } from "./fundeb-fnde";
import {
  buscarFolhaNoPncp,
  PAPEL_CATEGORIA,
  ROTULO_CATEGORIA,
  ROTULO_ORGAO,
  type AchadoFolha,
  type CategoriaFolha,
  type ResultadoPncpFolha,
} from "./pncp-folha";
import { getRemuneracaoMunicipal, type RemuneracaoMunicipal } from "./remuneracao-docente";

/**
 * Dossiê da Folha — o levantamento para a terceirização da folha de pagamento.
 *
 * Responde, nesta ordem, as três perguntas que decidem se vale ir à cidade:
 *
 * 1. **Alguém já faz?** Contratações de assessoria de folha, sistema de RH,
 *    banco da folha e consignado publicadas no PNCP pelos órgãos municipais.
 * 2. **Quanto pesa?** A despesa com pessoal nos últimos 12 meses, mês a mês,
 *    contra a receita e os limites da LRF; a composição por elemento.
 * 3. **Quem está nela, e que cidade é essa?** Vínculos, posição na ocupação,
 *    magistério, e o mercado de trabalho em volta — em município pequeno a
 *    prefeitura é a maior folha da cidade.
 *
 * `modelarDossieFolha` é pura: recebe o que as fontes devolveram e tira as
 * conclusões. É ela que o teste exercita; a coleta fica em `montarDossieFolha`.
 */

// ---------------------------------------------------------------------------
// Tipos do modelo
// ---------------------------------------------------------------------------

export type SituacaoMercado = "ocupado" | "tecnologia" | "aberto" | "indeterminado";

export interface Prestador {
  nome: string;
  documento: string;
  papel: "concorrente" | "tecnologia" | "adjacente";
  categorias: string[];
  orgaos: string[];
  contratacoes: number;
  valor: number;
  ultima: string;
}

export interface Argumento {
  /** Só para a equipe: sai da versão que vai à prefeitura. */
  interno?: boolean;
  titulo: string;
  texto: string;
  destaque: string | null;
  tom: "oportunidade" | "risco" | "contexto";
  fonte: string;
}

export interface AnoFolha {
  exercicio: number;
  rotulo: string;
  fechado: boolean;
  bruta: number | null;
  dtpPercentual: number | null;
  rclAjustada: number | null;
}

export interface FaixaSimulacao {
  ticket: number;
  mensal: number;
  anual: number;
  percentualDaFolha: number | null;
  cabeNaDispensa: boolean;
}

export interface DossieFolha {
  municipio: string;
  uf: string;
  codigoIbge: string;
  populacao: number | null;
  geradoEm: string;

  pncp: ResultadoPncpFolha | null;
  fiscal: FolhaFiscal;
  mercado: MercadoTrabalho;
  magisterio: RemuneracaoMunicipal | null;
  fundeb: { exercicio: number; total: number; minimoRemuneracao: number } | null;

  situacao: SituacaoMercado;
  veredito: { titulo: string; texto: string; selo: string };
  /** O mesmo veredito em linguagem para o gestor — sem "mercado" nem "concorrente". */
  vereditoPrefeitura: { titulo: string; texto: string; selo: string };
  /** Motivos pelos quais o PNCP não basta neste município (vazio quando basta). */
  lacunasPncp: string[];
  /** Onde conferir quem recebe pela folha quando o PNCP não mostra. */
  comoConfirmar: Array<{ onde: string; como: string; link: string | null }>;
  coberturaPncp: "boa" | "baixa" | "sem_dado";
  mediaAnualPrefeitura: number | null;

  prestadores: Prestador[];
  porCategoria: Array<{ categoria: CategoriaFolha; rotulo: string; papel: string; achados: AchadoFolha[] }>;
  amparos: Array<{ amparo: string; quantidade: number }>;

  folha: {
    despesaAnual: number | null;
    mediaMensal: number | null;
    percentualRcl: number | null;
    limiteAlerta: number;
    limitePrudencial: number;
    limiteMaximo: number;
    folgaPrudencial: number | null;
    situacaoLrf: string;
    crescimentoFolha: number | null;
    crescimentoRcl: number | null;
    serie: AnoFolha[];
    mesesAtual: FolhaRgf["meses"];
    periodoAtual: string | null;
  };

  vinculos: {
    administracaoPublica: number | null;
    anoCempre: number | null;
    setorPublicoCenso: number | null;
    estatutariosCenso: number | null;
    semCarteiraCenso: number | null;
    magisterio: number | null;
    holeriteEstimado: number | null;
    fonteHolerite: string;
    custoMedioMensal: number | null;
  };

  economia: {
    participacaoPublicaEmprego: number | null;
    participacaoPublicaMassa: number | null;
    admissoes12m: number | null;
    desligamentos12m: number | null;
    saldo12m: number | null;
    janelaCaged: string | null;
  };

  argumentos: Argumento[];
  simulacao: { holerites: number; faixas: FaixaSimulacao[]; limiteDispensa: number } | null;
  ausencias: string[];
  fontes: string[];
}

export interface InsumosDossieFolha {
  municipio: string;
  uf: string;
  codigoIbge: string;
  populacao: number | null;
  geradoEm: Date;
  pncp: ResultadoPncpFolha | null;
  pncpErro?: string | null;
  fiscal: FolhaFiscal;
  mercado: MercadoTrabalho;
  magisterio: RemuneracaoMunicipal | null;
  fundeb: { exercicio: number; total: number } | null;
}

// ---------------------------------------------------------------------------
// Regras
// ---------------------------------------------------------------------------

/** Abaixo disso a prefeitura publica pouco demais para a ausência significar algo. */
export const MINIMO_CONTRATACOES_ANO = 20;
/** Janela em que um contrato achado ainda descreve "quem faz hoje". */
export const MESES_VIGENCIA_PROVAVEL = 24;
/** Os tickets da simulação, em reais por contracheque por mês. Parâmetro de proposta. */
export const TICKETS_SIMULACAO = [8, 12, 16, 20];

const LIMITES_PADRAO = { alerta: 48.6, prudencial: 51.3, maximo: 54 };

function mesesEntre(isoInicio: string, fim: Date): number {
  const d = new Date(`${isoInicio}T00:00:00Z`);
  return (fim.getUTCFullYear() - d.getUTCFullYear()) * 12 + (fim.getUTCMonth() - d.getUTCMonth());
}

const brl = (v: number) =>
  v >= 1_000_000
    ? `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`
    : v >= 1_000
      ? `R$ ${(v / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil`
      : `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
const pct = (v: number, casas = 1) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
const int = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });

function eDaPrefeitura(a: AchadoFolha) {
  return a.tipoOrgao === "prefeitura" || a.tipoOrgao === "fundo" || a.tipoOrgao === "previdencia";
}

function agruparPrestadores(achados: AchadoFolha[]): Prestador[] {
  const mapa = new Map<string, Prestador>();
  for (const a of achados) {
    for (const f of a.fornecedores) {
      const chave = f.documento || f.nome;
      const p = mapa.get(chave) ?? {
        nome: f.nome,
        documento: f.documento,
        papel: PAPEL_CATEGORIA[a.categoria],
        categorias: [],
        orgaos: [],
        contratacoes: 0,
        valor: 0,
        ultima: a.publicadaEm,
      };
      if (!p.categorias.includes(ROTULO_CATEGORIA[a.categoria])) p.categorias.push(ROTULO_CATEGORIA[a.categoria]);
      const orgao = ROTULO_ORGAO[a.tipoOrgao];
      if (!p.orgaos.includes(orgao)) p.orgaos.push(orgao);
      // Concorrente vence tecnologia, que vence adjacente: quem assessora em
      // algum órgão é concorrente, mesmo que noutro só alugue sistema.
      const ordem = { concorrente: 0, tecnologia: 1, adjacente: 2 } as const;
      if (ordem[PAPEL_CATEGORIA[a.categoria]] < ordem[p.papel]) p.papel = PAPEL_CATEGORIA[a.categoria];
      p.contratacoes++;
      p.valor += f.valor;
      if (a.publicadaEm > p.ultima) p.ultima = a.publicadaEm;
      mapa.set(chave, p);
    }
  }
  const ordem = { concorrente: 0, tecnologia: 1, adjacente: 2 } as const;
  return [...mapa.values()].sort((a, b) => ordem[a.papel] - ordem[b.papel] || b.valor - a.valor);
}

function situacaoLrf(p: number | null, l: typeof LIMITES_PADRAO): string {
  if (p === null) return "Não informado";
  if (p > l.maximo) return "Acima do limite máximo";
  if (p >= l.prudencial) return "Acima do limite prudencial";
  if (p >= l.alerta) return "Acima do limite de alerta";
  return "Abaixo do limite de alerta";
}

/**
 * O roteiro de conferência quando o PNCP não mostra o prestador. Na Bahia o
 * TCM publica a despesa de cada município por credor — mas atrás de captcha,
 * então é conferência manual da equipe, não coleta automática.
 */
export function comoConfirmar(uf: string): DossieFolha["comoConfirmar"] {
  const lista: DossieFolha["comoConfirmar"] = [];
  if (uf === "BA") {
    lista.push({
      onde: "TCM-BA — Consulta de despesas",
      como: "Escolha o município e a entidade Prefeitura, ano corrente, e filtre o elemento 3.3.90.39 (serviços de terceiros PJ) e 3.3.90.35 (consultoria). O credor que recebe todo mês valores parecidos, com histórico de assessoria administrativa, RH ou mão de obra, é o candidato. Confira o CNPJ dele na Receita: CNAE 78.20-5, 78.30-2, 70.20-4, 69.20-6 ou 82.11-3 é o perfil do segmento.",
      link: "https://www.tcm.ba.gov.br/controle-social/consulta-de-despesas/",
    });
  }
  lista.push(
    {
      onde: "Portal da transparência do município",
      como: "Em despesas por credor ou por favorecido, procure pagamentos mensais a empresas de assessoria, serviços especializados ou fornecimento de mão de obra.",
      link: null,
    },
    {
      onde: "Diário oficial do município",
      como: "Busque \"inexigibilidade\" e \"extrato de contrato\" com \"assessoria\", \"serviços técnicos especializados\" ou \"mão de obra\" nos meses de janeiro a março.",
      link: "https://queridodiario.ok.org.br/",
    },
  );
  return lista;
}

export function modelarDossieFolha(i: InsumosDossieFolha): DossieFolha {
  const hoje = i.geradoEm;
  const achados = i.pncp?.achados ?? [];
  // Licitação revogada ou anulada não é prestação de ninguém. O veredito de
  // Jijoca de Jericoacoara/CE dizia "conta com empresa especializada" a partir
  // de um pregão de RH revogado em 2025.
  const recentes = achados.filter(
    (a) => mesesEntre(a.publicadaEm, hoje) <= MESES_VIGENCIA_PROVAVEL && !/revogad|anulad/i.test(a.situacao),
  );
  const ausencias = [...i.fiscal.ausencias, ...i.mercado.ausencias];
  if (!i.pncp) ausencias.unshift(`O PNCP não respondeu a varredura de contratações${i.pncpErro ? ` (${i.pncpErro})` : ""}. A pergunta "quem já faz a folha" fica sem resposta nesta emissão.`);
  if (i.pncp && (i.pncp.varredura.paginasFalhas > 0 || i.pncp.varredura.fatiasFalhas.length > 0)) {
    ausencias.push(
      `A varredura do PNCP foi parcial: ${i.pncp.varredura.paginasFalhas} página(s) e ${i.pncp.varredura.fatiasFalhas.length} recorte(s) não responderam${i.pncp.varredura.fatiasFalhas.length ? ` (${i.pncp.varredura.fatiasFalhas.join(", ")})` : ""}.`,
    );
  }

  // --- cobertura do PNCP: a prefeitura publica o bastante? ---------------
  let mediaAnualPrefeitura: number | null = null;
  let coberturaPncp: DossieFolha["coberturaPncp"] = "sem_dado";
  if (i.pncp) {
    const anosCheios = i.pncp.varredura.porAno.filter((a) => a.ano < hoje.getFullYear());
    const base = anosCheios.length > 0 ? anosCheios : i.pncp.varredura.porAno;
    mediaAnualPrefeitura = base.length ? base.reduce((s, a) => s + a.prefeitura, 0) / base.length : 0;
    coberturaPncp = mediaAnualPrefeitura >= MINIMO_CONTRATACOES_ANO ? "boa" : "baixa";
  }

  // --- situação do mercado ------------------------------------------------
  // Só decide o veredito o que diz folha, RH ou departamento de pessoal — ou
  // o que a equipe informou. Mão de obra terceirizada (limpeza, portaria) e
  // assessoria administrativa ou contábil ficam no relatório, mas não autorizam
  // dizer ao prefeito que "a folha conta com empresa": em Acari/RN uma
  // terceirização emergencial de serviços auxiliares dizia exatamente isso.
  const SERVICO_DE_FOLHA: CategoriaFolha[] = ["terceirizacao"];
  const informados = achados.filter((a) => a.origem === "informado");
  const terceirizaPrefeitura = [
    ...informados,
    ...recentes.filter((a) => a.origem !== "informado" && SERVICO_DE_FOLHA.includes(a.categoria) && eDaPrefeitura(a)),
  ];
  const assessoriaPrefeitura = recentes.filter(
    (a) => a.categoria === "assessoria" && eDaPrefeitura(a) && a.fornecedores.some((f) => f.perfil?.segmento === "forte"),
  );
  const sistemaPrefeitura = recentes.filter((a) => (a.categoria === "sistema" || a.categoria === "erp") && eDaPrefeitura(a));
  const terceirizaOutros = recentes.filter((a) => SERVICO_DE_FOLHA.includes(a.categoria) && !eDaPrefeitura(a));
  const nomes = (lista: AchadoFolha[]) =>
    [...new Set(lista.flatMap((a) => a.fornecedores.map((f) => f.nome)))].slice(0, 3).join(", ") || "fornecedor não informado no PNCP";
  const temNome = (lista: AchadoFolha[]) => lista.some((a) => a.fornecedores.length > 0);
  const modalidadeDe = (a: AchadoFolha) => a.modalidade.toLowerCase().replace(/\s*-\s*/g, " ");
  const quando = (a: AchadoFolha) => `${a.publicadaEm.slice(5, 7)}/${a.publicadaEm.slice(0, 4)}`;
  const notaAssessoria = assessoriaPrefeitura.length
    ? ` Há também assessoria administrativa contratada com empresa do segmento (${nomes(assessoriaPrefeitura)}) — confirme se inclui a folha.`
    : "";

  // A lacuna que escondeu a Rocha Prime em Serra do Ramalho: a empresa que
  // cuida da folha entra por inexigibilidade, e prefeitura que não publica
  // inexigibilidade nem contrato no PNCP não deixa rastro ali.
  const v = i.pncp?.varredura;
  const motivosLacuna: string[] = [];
  if (v && v.inexigibilidadesPrefeitura === 0) motivosLacuna.push(`nenhuma inexigibilidade da prefeitura publicada desde ${v.anoInicial}`);
  if (v && v.prefeituraPublicaContratos === false) motivosLacuna.push("nenhum contrato da prefeitura publicado no início dos dois últimos exercícios");
  if (coberturaPncp === "baixa") motivosLacuna.push(`só ${int(mediaAnualPrefeitura ?? 0)} contratação(ões) por ano em média`);
  const lacunaPncp = motivosLacuna.length > 0;

  let situacao: SituacaoMercado;
  let veredito: DossieFolha["veredito"];
  let vereditoPrefeitura: DossieFolha["vereditoPrefeitura"];
  const varridas = v?.contratacoes ?? 0;
  const desde = v?.anoInicial ?? 2023;
  if (terceirizaPrefeitura.length > 0) {
    situacao = "ocupado";
    const fonte = informados.length > 0 && informados.length === terceirizaPrefeitura.length ? "informada pela equipe" : `achada no PNCP nos últimos ${MESES_VIGENCIA_PROVAVEL} meses`;
    veredito = {
      selo: "Mercado ocupado",
      titulo: "A prefeitura já tem empresa cuidando da folha",
      texto: `${nomes(terceirizaPrefeitura)} — prestação ${fonte}. A entrada é pela renovação: contrato de serviço contínuo vence a cada 12 meses e só se prorroga se a administração quiser.${informados.length && lacunaPncp ? ` O contrato não aparece no PNCP (${motivosLacuna.join("; ")}).` : ""}`,
    };
    const soEdital = !temNome(terceirizaPrefeitura) && !terceirizaPrefeitura.some((a) => a.valorHomologado != null || a.vigente != null);
    vereditoPrefeitura = {
      selo: soEdital ? "Em contratação" : "Com empresa especializada",
      titulo: soEdital ? "A prefeitura está contratando serviço de folha" : "A folha do município conta com empresa especializada",
      texto: temNome(terceirizaPrefeitura)
        ? `Hoje a folha conta com o apoio de ${nomes(terceirizaPrefeitura)}. Este diagnóstico mostra o tamanho da folha, como ela pesa nas contas do município e os pontos que pedem atenção.`
        : !soEdital
          ? `Em ${quando(terceirizaPrefeitura[0])} a prefeitura contratou empresa para processar a folha (por ${modalidadeDe(terceirizaPrefeitura[0])}); o nome da contratada não está publicado no Portal Nacional de Contratações. Este diagnóstico mostra o tamanho da folha, como ela pesa nas contas do município e os pontos que pedem atenção.`
          : // Edital divulgado, sem resultado nem vigência: dizer "contratou" seria
            // afirmar ao prefeito um contrato que o PNCP não mostra (Croatá/CE,
            // dois pregões de RH em 2026, nenhum homologado no portal).
            `Em ${quando(terceirizaPrefeitura[0])} a prefeitura abriu ${modalidadeDe(terceirizaPrefeitura[0])} para contratar serviço de gestão de pessoas e da folha; o resultado não está publicado no Portal Nacional de Contratações. Este diagnóstico mostra o tamanho da folha, como ela pesa nas contas do município e os pontos que pedem atenção.`,
    };
  } else if (lacunaPncp && i.pncp) {
    situacao = "indeterminado";
    veredito = {
      selo: "Confirmar fora do PNCP",
      titulo: "O PNCP não mostra quem cuida da folha nesta prefeitura",
      texto: `${motivosLacuna[0][0].toUpperCase()}${motivosLacuna.join("; ").slice(1)}. É por inexigibilidade que a empresa de folha costuma ser contratada, então a ausência aqui não quer dizer que a folha é feita em casa.${sistemaPrefeitura.length ? ` Há sistema de gestão contratado (${nomes(sistemaPrefeitura)}).` : ""} Confirme pela despesa por credor (TCM, portal da transparência) — o roteiro está na Parte I.${notaAssessoria}`,
    };
    vereditoPrefeitura = {
      selo: "A confirmar",
      titulo: "O prestador da folha não aparece nas bases públicas nacionais",
      texto: "Os contratos do município ligados à folha não estão publicados no Portal Nacional de Contratações Públicas. O diagnóstico segue com os números oficiais da folha e da economia local.",
    };
  } else if (sistemaPrefeitura.length > 0) {
    situacao = "tecnologia";
    veredito = {
      selo: "Folha feita em casa",
      titulo: "A prefeitura aluga o sistema e roda a folha com equipe própria",
      texto: `Há contrato de sistema de folha ou de gestão (${nomes(sistemaPrefeitura)}), e nenhuma empresa de assessoria, mão de obra ou serviço de folha nos últimos ${MESES_VIGENCIA_PROVAVEL} meses — numa prefeitura que publica inexigibilidades e contratos no PNCP. O sistema fica; o que se oferece é o serviço.${notaAssessoria}`,
    };
    vereditoPrefeitura = {
      selo: "Feita pela equipe da prefeitura",
      titulo: "A folha é feita pela equipe da prefeitura, com sistema contratado",
      texto: "O município contrata o sistema e processa a folha com servidores próprios. Este diagnóstico mostra o tamanho da folha, como ela pesa nas contas e os pontos que pedem atenção.",
    };
  } else if (i.pncp) {
    situacao = "aberto";
    veredito = {
      selo: "Mercado aberto",
      titulo: "Nenhum prestador de folha encontrado na prefeitura",
      texto: `Em ${int(varridas)} contratações da prefeitura publicadas no PNCP desde ${desde} — com inexigibilidades e contratos publicados —, nenhuma de processamento ou sistema de folha da prefeitura nos últimos ${MESES_VIGENCIA_PROVAVEL} meses.${notaAssessoria}`,
    };
    vereditoPrefeitura = {
      selo: "Sem contrato de folha publicado",
      titulo: "Nenhum contrato de serviço de folha publicado pela prefeitura",
      texto: "A prefeitura não publicou contrato de processamento ou de sistema de folha. Este diagnóstico mostra o tamanho da folha, como ela pesa nas contas e os pontos que pedem atenção.",
    };
  } else {
    situacao = "indeterminado";
    veredito = {
      selo: "Confirmar na reunião",
      titulo: "A busca por contratos não pôde ser feita nesta emissão",
      texto: "O PNCP não respondeu. Os números de folha e de mercado de trabalho abaixo valem; a pergunta sobre quem processa a folha hoje vai para a reunião.",
    };
    vereditoPrefeitura = {
      selo: "A confirmar",
      titulo: "Diagnóstico da folha de pagamento",
      texto: "Os números oficiais da folha e da economia local estão abaixo.",
    };
  }

  // --- folha ---------------------------------------------------------------
  const atual = i.fiscal.atual;
  const limites = {
    alerta: atual?.limiteAlertaPercentual ?? LIMITES_PADRAO.alerta,
    prudencial: atual?.limitePrudencialPercentual ?? LIMITES_PADRAO.prudencial,
    maximo: atual?.limiteMaximoPercentual ?? LIMITES_PADRAO.maximo,
  };
  const fechados = i.fiscal.serie.filter((s) => s.periodo === 3 && s.periodicidade === "Q" || s.periodicidade === "S" && s.periodo === 2);
  const ultimo = fechados[fechados.length - 1];
  const penultimo = fechados[fechados.length - 2];
  const cresc = (a: number | null | undefined, b: number | null | undefined) => (a && b ? (a / b - 1) * 100 : null);

  const serie: AnoFolha[] = i.fiscal.serie.map((s) => ({
    exercicio: s.exercicio,
    rotulo: s.periodicidade === "Q" && s.periodo === 3 || s.periodicidade === "S" && s.periodo === 2 ? String(s.exercicio) : `${s.exercicio}*`,
    fechado: s.periodicidade === "Q" && s.periodo === 3 || s.periodicidade === "S" && s.periodo === 2,
    bruta: s.despesaBruta,
    dtpPercentual: s.dtpPercentual,
    rclAjustada: s.rclAjustada,
  }));

  const folha: DossieFolha["folha"] = {
    despesaAnual: atual?.despesaBruta ?? null,
    mediaMensal: atual?.despesaBruta ? atual.despesaBruta / 12 : null,
    percentualRcl: atual?.dtpPercentual ?? null,
    limiteAlerta: limites.alerta,
    limitePrudencial: limites.prudencial,
    limiteMaximo: limites.maximo,
    folgaPrudencial: atual?.limitePrudencial != null && atual.dtp != null ? atual.limitePrudencial - atual.dtp : null,
    situacaoLrf: situacaoLrf(atual?.dtpPercentual ?? null, limites),
    crescimentoFolha: cresc(ultimo?.despesaBruta, penultimo?.despesaBruta),
    crescimentoRcl: cresc(ultimo?.rclAjustada, penultimo?.rclAjustada),
    serie,
    mesesAtual: atual?.meses ?? [],
    periodoAtual: atual?.rotuloPeriodo ?? null,
  };

  // --- vínculos ------------------------------------------------------------
  const cempre = i.mercado.cempre;
  const censo = i.mercado.censo;
  const adm = cempre?.administracaoPublica?.assalariados ?? null;
  const holeriteEstimado = adm && adm > 0 ? adm : censo?.setorPublico ?? null;
  const vinculos: DossieFolha["vinculos"] = {
    administracaoPublica: adm,
    anoCempre: cempre?.ano ?? null,
    setorPublicoCenso: censo?.setorPublico ?? null,
    estatutariosCenso: censo?.estatutarios ?? null,
    semCarteiraCenso: censo?.publicoSemCarteira ?? null,
    magisterio: i.magisterio?.magisterioDeclarado ?? null,
    holeriteEstimado,
    fonteHolerite:
      adm && adm > 0
        ? `vínculos assalariados da administração pública no município (CEMPRE ${cempre?.ano ?? ""})`
        : "pessoas ocupadas no setor público residentes no município (Censo 2022)",
    custoMedioMensal: atual?.pessoalAtivo && holeriteEstimado ? atual.pessoalAtivo / holeriteEstimado / 13 : null,
  };

  // --- economia ------------------------------------------------------------
  const ultimos12 = i.mercado.caged.slice(-12);
  const economia: DossieFolha["economia"] = {
    participacaoPublicaEmprego: adm != null && cempre?.assalariados ? (adm / cempre.assalariados) * 100 : null,
    participacaoPublicaMassa:
      cempre?.administracaoPublica?.salariosMil != null && cempre.salariosMil
        ? (cempre.administracaoPublica.salariosMil / cempre.salariosMil) * 100
        : null,
    admissoes12m: ultimos12.length ? ultimos12.reduce((s, m) => s + m.admissoes, 0) : null,
    desligamentos12m: ultimos12.length ? ultimos12.reduce((s, m) => s + m.desligamentos, 0) : null,
    saldo12m: ultimos12.length ? ultimos12.reduce((s, m) => s + m.saldo, 0) : null,
    janelaCaged: ultimos12.length ? `${ultimos12[0].competencia} a ${ultimos12[ultimos12.length - 1].competencia}` : null,
  };

  // --- argumentos ----------------------------------------------------------
  // Escritos para o gestor ler: a conta em reais e o efeito prático primeiro,
  // a referência técnica na linha da fonte. O que só serve à equipe comercial
  // leva `interno` e sai da versão para a prefeitura.
  const argumentos: Argumento[] = [];
  const fRgf = atual ? `Relatório de Gestão Fiscal (SICONFI/Tesouro), ${atual.rotuloPeriodo}` : "SICONFI";
  const deCada100 = (p: number) => `De cada R$ 100 de receita corrente líquida, R$ ${p.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} vão para pessoal`;
  if (folha.percentualRcl !== null) {
    if (folha.percentualRcl >= limites.alerta) {
      const qual = folha.percentualRcl > limites.maximo ? "máximo" : folha.percentualRcl >= limites.prudencial ? "prudencial" : "de alerta";
      argumentos.push({
        tom: "risco",
        titulo: `A folha passou do limite ${qual} da Lei de Responsabilidade Fiscal`,
        destaque: pct(folha.percentualRcl, 2),
        texto: `${deCada100(folha.percentualRcl)}; a lei permite até R$ ${limites.maximo.toLocaleString("pt-BR")}. ${folha.percentualRcl > limites.maximo ? "Acima do máximo, o município tem oito meses para reduzir o excesso — um terço já nos primeiros quatro. Sem isso, deixa de receber transferências voluntárias e não pode contratar empréstimo, e enquanto isso não pode criar cargo, dar reajuste além da revisão geral nem pagar hora extra." : folha.percentualRcl >= limites.prudencial ? "Acima do prudencial, o município não pode criar cargo, dar reajuste além da revisão geral nem pagar hora extra." : "O Tribunal de Contas já emite alerta; o passo seguinte traz proibições de criar cargo e conceder reajuste."} Cada real da folha precisa estar certo.`,
        fonte: `${fRgf} · LRF, arts. 22 e 23`,
      });
    } else if (folha.folgaPrudencial !== null) {
      argumentos.push({
        tom: "contexto",
        titulo: "A folha está dentro dos limites da lei",
        destaque: brl(folha.folgaPrudencial),
        texto: `${deCada100(folha.percentualRcl)}. Até o limite prudencial (R$ ${limites.prudencial.toLocaleString("pt-BR")}) sobram ${brl(folha.folgaPrudencial)} por ano — o espaço de qualquer reajuste, concurso ou piso novo.`,
        fonte: fRgf,
      });
    }
  }
  if (folha.crescimentoFolha !== null && folha.crescimentoRcl !== null && folha.crescimentoFolha > folha.crescimentoRcl + 1) {
    argumentos.push({
      tom: "risco",
      titulo: "A folha cresce mais rápido que a receita",
      destaque: `+${pct(folha.crescimentoFolha)}`,
      texto: `De ${penultimo?.exercicio} para ${ultimo?.exercicio} a folha subiu ${pct(folha.crescimentoFolha)}, e a receita, ${pct(folha.crescimentoRcl)}. Se o ritmo continuar, a folha toma uma fatia maior da receita a cada ano.`,
      fonte: `${fRgf} · exercícios fechados`,
    });
  }
  if (atual?.terceirizacaoSubstitutiva && atual.despesaBruta) {
    argumentos.push({
      tom: "contexto",
      titulo: "Parte do trabalho já é feita por pessoal contratado de empresas",
      destaque: brl(atual.terceirizacaoSubstitutiva),
      texto: `Em 12 meses, ${brl(atual.terceirizacaoSubstitutiva)} (${pct((atual.terceirizacaoSubstitutiva / atual.despesaBruta) * 100)} da folha) pagaram trabalhadores contratados por meio de empresas, cooperativas ou organizações sociais. Esse valor conta no limite da lei como se fosse folha própria — e também precisa de controle.`,
      fonte: `${fRgf} · LRF, art. 18, §1º`,
    });
  }
  const dca = i.fiscal.dca;
  if (dca?.contratacaoTemporaria && dca.pessoalEncargos && dca.contratacaoTemporaria / dca.pessoalEncargos >= 0.05) {
    const p = (dca.contratacaoTemporaria / dca.pessoalEncargos) * 100;
    argumentos.push({
      tom: "risco",
      titulo: "Muitos contratos temporários",
      destaque: pct(p),
      texto: `Em ${dca.exercicio}, ${brl(dca.contratacaoTemporaria)} — ${pct(p)} da despesa com pessoal — foram contratos por tempo determinado. É o tipo de vínculo que mais gera erro no eSocial e cobrança na saída do trabalhador (rescisão, FGTS, INSS).`,
      fonte: `Balanço anual (DCA ${dca.exercicio}), elemento 04`,
    });
  }
  if (dca) {
    const passivo = dca.elementosPessoal
      .filter((e) => ["91", "92", "94"].includes(e.codigo))
      .reduce((s, e) => s + e.valor, 0);
    // Abaixo de R$ 50 mil é ruído de contabilidade, não sintoma de folha errada.
    if (passivo >= 50_000) {
      argumentos.push({
        tom: "risco",
        titulo: "O município paga por erros de folha do passado",
        destaque: brl(passivo),
        texto: `Em ${dca.exercicio}, ${brl(passivo)} saíram para sentenças judiciais, indenizações trabalhistas e salários de anos anteriores. É o custo visível de cálculo errado e pagamento fora do mês — o que uma folha conferida evita.`,
        fonte: `Balanço anual (DCA ${dca.exercicio}), elementos 91, 92 e 94`,
      });
    }
  }
  const mg = i.magisterio;
  if (mg && mg.confiavel && mg.abaixoDoPiso > 0) {
    argumentos.push({
      tom: "risco",
      titulo: "Professores recebendo abaixo do piso",
      destaque: pct(mg.abaixoDoPisoPct),
      texto: `${int(mg.abaixoDoPiso)} dos ${int(mg.magisterio)} profissionais do magistério informados pelo município ao MEC (${mg.ano}) recebem abaixo do piso nacional, proporcional à jornada. A diferença pode ser cobrada na Justiça com cinco anos de atrasados.`,
      fonte: `FNDE, SIOPE — remuneração do magistério, ${mg.ano}`,
    });
  }
  if (mg && mg.temporariosPct != null && mg.temporariosPct >= 15) {
    argumentos.push({
      tom: "contexto",
      titulo: `${pct(mg.temporariosPct, 0)} do magistério é temporário`,
      destaque: pct(mg.temporariosPct),
      texto: `${int(mg.temporarios)} professores com contrato temporário. Cada contratação e cada fim de contrato têm prazo para entrar no eSocial.`,
      fonte: `FNDE, SIOPE — remuneração do magistério, ${mg.ano}`,
    });
  }
  if (censo?.setorPublico && censo.publicoSemCarteira && censo.publicoSemCarteira / censo.setorPublico >= 0.25) {
    const p = (censo.publicoSemCarteira / censo.setorPublico) * 100;
    argumentos.push({
      tom: "risco",
      titulo: "Muito trabalhador público sem concurso e sem carteira",
      destaque: pct(p),
      texto: `No Censo 2022, ${int(censo.publicoSemCarteira)} dos ${int(censo.setorPublico)} moradores que trabalham no setor público (${pct(p)}) não eram concursados nem tinham carteira assinada. É o vínculo mais frágil, e o primeiro que o Tribunal de Contas examina.`,
      fonte: "IBGE, Censo 2022, tabela 10261",
    });
  }
  if (terceirizaOutros.length > 0) {
    const orgaos = [...new Set(terceirizaOutros.map((a) => ROTULO_ORGAO[a.tipoOrgao].toLowerCase()))].join(" e ");
    argumentos.push({
      tom: "oportunidade",
      interno: true,
      titulo: "Já há precedente na própria cidade",
      destaque: `${terceirizaOutros.length}`,
      texto: `${orgaos[0].toUpperCase()}${orgaos.slice(1)} já contrata serviço de folha (${nomes(terceirizaOutros)}). O processo do vizinho serve de modelo para o da prefeitura.`,
      fonte: "PNCP",
    });
  }
  const contab = cempre?.classesDoRamo.find((c) => c.codigo === "69.20-6");
  if (contab) {
    argumentos.push({
      tom: contab.unidades === 0 ? "oportunidade" : "contexto",
      interno: true,
      titulo: contab.unidades === 0 ? "Não há escritório de contabilidade na cidade" : "Concorrência local é pequena",
      destaque: int(contab.unidades ?? 0),
      texto:
        contab.unidades === 0
          ? `O IBGE não registra escritório de contabilidade no município (${cempre?.ano}). Quem atende a prefeitura vem de fora.`
          : `O IBGE registra ${int(contab.unidades ?? 0)} escritório(s) de contabilidade no município (${cempre?.ano}). Folha pública — eSocial de ente, previdência, piso do magistério — é outro ofício; o escritório local pode ser parceiro.`,
      fonte: `IBGE, CEMPRE ${cempre?.ano}, classe 69.20-6`,
    });
  }
  if (i.fundeb && i.fundeb.total > 0) {
    const minimo = i.fundeb.total * 0.7;
    argumentos.push({
      tom: "oportunidade",
      titulo: "O FUNDEB paga boa parte desta folha",
      destaque: brl(minimo),
      texto: `O FUNDEB de ${i.fundeb.exercicio} é ${brl(i.fundeb.total)}, e pelo menos 70% (${brl(minimo)}) têm de ir para o salário dos profissionais da educação${folha.despesaAnual ? ` — ${pct((minimo / folha.despesaAnual) * 100)} de toda a folha do município` : ""}. Folha da educação bem calculada é condição para o dinheiro do fundo ser bem aplicado.`,
      fonte: `FNDE, receitas do FUNDEB ${i.fundeb.exercicio}`,
    });
  }
  if (economia.participacaoPublicaMassa !== null && economia.participacaoPublicaMassa >= 30) {
    argumentos.push({
      tom: "contexto",
      titulo: "A prefeitura é a maior folha da cidade",
      destaque: pct(economia.participacaoPublicaMassa, 0),
      texto: `De todo o salário pago com carteira ou concurso no município, ${pct(economia.participacaoPublicaMassa, 0)} sai da administração pública${economia.participacaoPublicaEmprego !== null ? `, que emprega ${pct(economia.participacaoPublicaEmprego, 0)} dos trabalhadores formais` : ""}. Folha atrasada ou errada aqui é o comércio da cidade sem dinheiro no dia do pagamento.`,
      fonte: `IBGE, CEMPRE ${cempre?.ano}`,
    });
  }

  // --- simulação -----------------------------------------------------------
  const limiteDispensa = LIMITE_DISPENSA_POR_VALOR_CENTS / 100;
  const simulacao = holeriteEstimado
    ? {
        holerites: holeriteEstimado,
        limiteDispensa,
        faixas: TICKETS_SIMULACAO.map((ticket) => {
          const mensal = ticket * holeriteEstimado;
          const anual = mensal * 13; // 13 folhas: o décimo terceiro também é processado.
          return {
            ticket,
            mensal,
            anual,
            percentualDaFolha: folha.despesaAnual ? (anual / folha.despesaAnual) * 100 : null,
            cabeNaDispensa: anual <= limiteDispensa,
          };
        }),
      }
    : null;

  // --- agrupamentos --------------------------------------------------------
  const ordemCategorias: CategoriaFolha[] = ["terceirizacao", "assessoria", "mao_de_obra", "sistema", "erp", "previdencia", "consignado", "banco"];
  const porCategoria = ordemCategorias
    .map((categoria) => ({
      categoria,
      rotulo: ROTULO_CATEGORIA[categoria],
      papel: PAPEL_CATEGORIA[categoria],
      achados: achados.filter((a) => a.categoria === categoria),
    }))
    .filter((g) => g.achados.length > 0);

  const amparosMapa = new Map<string, number>();
  for (const a of achados.filter((x) => x.origem !== "informado" && ["terceirizacao", "assessoria", "mao_de_obra", "sistema"].includes(x.categoria))) {
    const chave = a.amparo ?? a.modalidade;
    amparosMapa.set(chave, (amparosMapa.get(chave) ?? 0) + 1);
  }

  const fontes = [
    i.pncp ? `PNCP — API de consultas, contratações publicadas de ${i.pncp.varredura.anoInicial} a ${i.pncp.varredura.anoFinal} (${int(i.pncp.varredura.contratacoes)} da prefeitura varridas)` : null,
    atual ? `SICONFI/Tesouro Nacional — RGF Anexo 1, ${i.fiscal.serie.map((s) => s.rotuloPeriodo).join("; ")}` : null,
    dca ? `SICONFI/Tesouro Nacional — DCA Anexo I-D, ${[dca.exercicio, i.fiscal.dcaAnterior?.exercicio].filter(Boolean).join(" e ")}` : null,
    cempre ? `IBGE — Cadastro Central de Empresas ${cempre.ano} (SIDRA 9528)` : null,
    censo ? "IBGE — Censo Demográfico 2022, trabalho e rendimento (SIDRA 10261, 9517, 10289)" : null,
    i.mercado.caged.length ? "Novo CAGED (MTE), via IPEADATA — admissões e desligamentos mensais" : null,
    mg ? `FNDE — SIOPE, remuneração do magistério ${mg.ano}` : null,
    i.fundeb ? `FNDE — receitas do FUNDEB ${i.fundeb.exercicio}` : null,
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
    magisterio: mg,
    fundeb: i.fundeb ? { ...i.fundeb, minimoRemuneracao: i.fundeb.total * 0.7 } : null,
    situacao,
    veredito,
    vereditoPrefeitura,
    lacunasPncp: motivosLacuna,
    comoConfirmar: comoConfirmar(i.uf),
    coberturaPncp,
    mediaAnualPrefeitura,
    // O prestador informado já tem cartão próprio na Parte I.
    prestadores: agruparPrestadores(achados.filter((a) => a.origem !== "informado")),
    porCategoria,
    amparos: [...amparosMapa.entries()].map(([amparo, quantidade]) => ({ amparo, quantidade })).sort((a, b) => b.quantidade - a.quantidade),
    folha,
    vinculos,
    economia,
    argumentos,
    simulacao,
    ausencias,
    fontes,
  };
}

// ---------------------------------------------------------------------------
// Coleta
// ---------------------------------------------------------------------------

export async function montarDossieFolha(
  params: { codigoIbge: string; municipio: string; uf: string; populacao: number | null },
  geradoEm = new Date(),
  opcoes: { pularPncp?: boolean; prestadoresInformados?: string[] } = {},
): Promise<DossieFolha> {
  const codigo = params.codigoIbge.replace(/\D/g, "");

  const fundebDoAno = async () => {
    for (const ano of [geradoEm.getFullYear(), geradoEm.getFullYear() - 1]) {
      const r = await getFundebReceitasOficiais(codigo, ano).catch(() => null);
      if (r?.totalReceitas) return { exercicio: ano, total: r.totalReceitas };
    }
    return null;
  };

  const [pncp, fiscal, mercado, fundeb] = await Promise.all([
    opcoes.pularPncp
      ? Promise.resolve({ ok: null as ResultadoPncpFolha | null, erro: "não consultado na prévia" })
      : buscarFolhaNoPncp(codigo, { hoje: geradoEm, prestadoresInformados: opcoes.prestadoresInformados })
          .then((ok) => ({ ok, erro: null as string | null }))
          .catch((e: unknown) => ({ ok: null, erro: e instanceof Error ? e.message : String(e) })),
    coletarFolhaFiscal(codigo, geradoEm),
    coletarMercadoTrabalho(codigo),
    fundebDoAno(),
  ]);

  return modelarDossieFolha({
    ...params,
    codigoIbge: codigo,
    geradoEm,
    pncp: pncp.ok,
    pncpErro: pncp.erro,
    fiscal,
    mercado,
    magisterio: getRemuneracaoMunicipal(codigo),
    fundeb,
  });
}
