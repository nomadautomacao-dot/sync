import {
  normalizar,
  varrerSegmentoNoPncp,
  type PerfilFornecedor,
  type ResultadoPncpFolha,
  type SegmentoVarredura,
} from "./pncp-folha";

/**
 * Terceirização de mão de obra no PNCP — quem já fornece postos de trabalho à
 * prefeitura.
 *
 * A coleta é a mesma do Dossiê da Folha (`varrerSegmentoNoPncp`): toda
 * contratação do Executivo municipal desde 2023, os contratos em janelas curtas
 * e o CNAE do fornecedor. O que muda é a leitura do objeto. Aqui conta o
 * serviço **com dedicação exclusiva de mão de obra**, em que a empresa contrata
 * os trabalhadores e os põe em postos da prefeitura — e não o serviço em que a
 * mão de obra vem embutida (a manutenção "com fornecimento de materiais e mão
 * de obra", a dedetização, a digitalização), que é outro negócio.
 *
 * Os objetos dos testes são reais. Categoria nova entra com objeto real.
 */

export type CategoriaMaoDeObra = "dedicacao_exclusiva" | "limpeza" | "vigilancia";

export const ROTULO_MAO_DE_OBRA: Record<CategoriaMaoDeObra, string> = {
  dedicacao_exclusiva: "Postos de apoio com dedicação exclusiva",
  limpeza: "Limpeza e conservação predial",
  vigilancia: "Vigilância e portaria",
};

// A mão de obra é o objeto: a prefeitura compra postos, não um resultado.
const RE_POSTOS =
  /dedicacao exclusiva|(locacao|fornecimento|terceirizacao|cessao|intermediacao|agenciamento)( e [a-z]+)?(, [a-z]+)*( e [a-z]+)? de mao[- ]de[- ]obra|mao[- ]de[- ]obra terceirizad|servicos terceirizados|atividades auxiliares|servicos auxiliares|postos? de trabalho|terceirizacao de servicos (continuos|auxiliares|de apoio)/;
// A mão de obra vem embutida num serviço com resultado próprio.
const RE_EMBUTIDA =
  /(materiais|insumos|equipamentos|pecas|ferramentas)[^.;]{0,60}(e|,) mao[- ]de[- ]obra|mao[- ]de[- ]obra (e|,) (materiais|insumos|pecas)|incluindo (toda a )?mao[- ]de[- ]obra|com (o )?fornecimento de mao[- ]de[- ]obra e (todos os )?insumos|mao[- ]de[- ]obra (qualificada|especializada)|mao[- ]de[- ]obra para (a )?(realizacao de )?(manutencao|reforma|obra|instalacao|construcao)|treinamento de mao/;
// Limpeza que não é de prédio: cidade, fossa, caixa d'água, piso, piscina.
const RE_LIMPEZA_FORA =
  /limpeza (publica|urbana|de vias|de fossa|de caixa|de piso|de canais|de pocos?|de terreno|da area|lateral|de bueiro)|reservatorio|piscina|fossa|caixa de gordura|ar[- ]condicionad|desassoreamento|coleta|residuo|capina|rocagem|materiais de limpeza|material de limpeza/;
const RE_LIMPEZA_PREDIAL = /limpeza e conservacao|limpeza, conservacao|conservacao e limpeza|asseio|limpeza predial|higienizacao predial/;
// "Portaria" sozinha é ato normativo ("conforme Portaria SPHAN nº 7"): só conta o posto.
const RE_VIGILANCIA =
  /vigilancia (patrimonial|armada|desarmada|desarmada e armada)|vigilancia eletronica, com fornecimento de mao|servicos? de (vigia|vigilancia e portaria|portaria)|\bporteiros?\b|postos? de vigilancia/;
const RE_NAO_SERVICO =
  /^(\[[^\]]*\] - )?(aquisicao|compra)\b|\baquisicao de (?!servic)|fornecimento de (materia|equipament|generos|produto)|obra de|construc|reforma|paviment|transporte escolar|locacao de (veicul|maquin|onibus|caminh|imove|software)|agente de integracao|estagio|ar[- ]condicionad|veicul|viari|logradour|espetacul|apresentacao|pragas|dedetiz|digitaliz|acervo|software|e-?social|assessoria|consultoria/;

export function classificarMaoDeObra(objeto: string): CategoriaMaoDeObra | null {
  const t = normalizar(objeto);
  if (RE_NAO_SERVICO.test(t) || RE_EMBUTIDA.test(t)) return null;
  // O edital que diz o que não é: "sem dedicação exclusiva de mão de obra e sem
  // caracterização de serviço continuado" (segurança de eventos, sob demanda).
  if (/sem dedicacao exclusiva|sem caracterizacao de servico continuado/.test(t)) return null;
  if (RE_VIGILANCIA.test(t)) return "vigilancia";
  if (RE_LIMPEZA_PREDIAL.test(t) && !RE_LIMPEZA_FORA.test(t)) return "limpeza";
  if (RE_POSTOS.test(t)) return "dedicacao_exclusiva";
  return null;
}

// ---------------------------------------------------------------------------
// O fornecedor — a régua do segmento é o CNAE
// ---------------------------------------------------------------------------

/** As atividades de quem fornece mão de obra a terceiros. */
export const CNAES_MAO_DE_OBRA: Record<string, string> = {
  "7810800": "Seleção e agenciamento de mão de obra",
  "7820500": "Locação de mão de obra temporária",
  "7830200": "Fornecimento e gestão de recursos humanos para terceiros",
  "8111700": "Serviços combinados para apoio a edifícios",
  "8121400": "Limpeza em prédios e em domicílios",
  "8011101": "Vigilância e segurança privada",
  "8011102": "Segurança pessoal privada",
};

/** Forte: a atividade principal é do segmento. Médio: duas ou mais secundárias. */
export function forcaMaoDeObra(perfil: PerfilFornecedor | null | undefined): "forte" | "medio" | null {
  if (!perfil) return null;
  if (perfil.cnaePrincipal && CNAES_MAO_DE_OBRA[perfil.cnaePrincipal]) return "forte";
  const n = (perfil.secundarios ?? []).filter((c) => CNAES_MAO_DE_OBRA[c]).length;
  return n >= 2 ? "medio" : null;
}

export const SEGMENTO_MAO_DE_OBRA: SegmentoVarredura<CategoriaMaoDeObra> = {
  classificar: classificarMaoDeObra,
  // Contrato de objeto vago ("prestação de serviços", "serviços gerais") só
  // entra se quem o assina é empresa de mão de obra pelo CNAE principal.
  precisaPerfil: (objeto) => {
    const t = normalizar(objeto);
    return /servic|apoio|mao de obra/.test(t) && !RE_NAO_SERVICO.test(t) && !RE_EMBUTIDA.test(t) && !RE_LIMPEZA_FORA.test(t);
  },
  categoriaPorPerfil: (perfil) => (forcaMaoDeObra(perfil) === "forte" ? "dedicacao_exclusiva" : null),
  informado: {
    categoria: "dedicacao_exclusiva",
    objeto: "Fornecimento de mão de obra à prefeitura, informado pela equipe da Global. O contrato não está publicado no PNCP.",
  },
};

export type ResultadoPncpMaoDeObra = ResultadoPncpFolha<CategoriaMaoDeObra>;

export function buscarMaoDeObraNoPncp(
  codigoIbge: string,
  opcoes: { hoje?: Date; prestadoresInformados?: string[] } = {},
): Promise<ResultadoPncpMaoDeObra> {
  return varrerSegmentoNoPncp(codigoIbge, SEGMENTO_MAO_DE_OBRA, opcoes);
}
