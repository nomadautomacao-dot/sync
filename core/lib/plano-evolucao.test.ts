import { describe, expect, it } from "vitest";

import { montarPlanoEvolucao } from "./plano-evolucao";
import { generatePlanoEvolucaoHtml } from "./plano-evolucao-template";
import type { RelatorioSnapshot } from "./relatorio-snapshot";

/**
 * O plano e o levantamento saem da mesma coleta e precisam dizer os mesmos
 * números: a prefeitura recebe os dois juntos. Os dados abaixo são os da
 * emissão de 12/11/2026 (Censo 2027 a 6,4 meses, 53% de um ano).
 */
const CALENDARIO = {
  fase: "encerrado", emitidoEm: "2026-11-12", censoDaMatricula: 2027, receitaDaMatricula: 2028,
  dataDeReferencia: "2027-05-26", mesesAteReferencia: 6.4, fracaoDoPrimeiroCiclo: 0.53,
  censoDaDeclaracao: 2027, receitaDaDeclaracao: 2028, fimDaRetificacao: "2026-10-23", retificacaoEstimada: false,
  titulo: "Censo 2026 encerrado: o trabalho mira o Censo 2027", acoes: [],
};

interface Fixture {
  ident: { municipioNome: string; uf: string; codigoIBGE: string; exercicio: number };
  receita: number;
  parcelas: Array<{ chave: string; valor: number }>;
  vaat: { proprio: number; minimo: number; complementacao: number; habilitacao: string };
  pond: { matriculas: number; ponderadaVaat: number; especial: number; aee: number; creche?: object; aeeOportunidade?: object };
  reprovadas: string[];
  contribuicao: Array<[number, number]>;
}

function snapshot(f: Fixture, semCalendario = false): RelatorioSnapshot {
  const parcelas = f.parcelas.map((p) => ({ ...p, titulo: p.chave, regra: "", pagina: 4, natureza: "referencia" }));
  return {
    current: {
      relatorio: {
        identificacao: f.ident,
        receitas: { totalReceitas: f.receita },
        projecao: { parcelas, otimista: { tresAnos: { parcelas } } },
      },
      payload: {
        fiscal: { historico_repasses: f.contribuicao.map(([ano, v]) => ({ ano, contribuicao_estados_municipios: v })) },
        relatorio_dirigido_base: {
          cenarioEstruturacao: semCalendario ? {} : { calendario: CALENDARIO },
          vaat: f.vaat,
          ponderacao: {
            matriculas: f.pond.matriculas,
            ponderadaVaat: f.pond.ponderadaVaat,
            segmentos: [
              { nome: "Educação Especial - Demais segmentos Urbano", matriculas: f.pond.especial },
              { nome: "Atendimento Educacional Especializado Urbano", matriculas: f.pond.aee },
            ],
            oportunidades: [f.pond.creche, f.pond.aeeOportunidade].filter(Boolean),
          },
          vaar: { reprovadas: f.reprovadas },
        },
      },
    },
    qualidade: { snapshotId: "teste" },
  } as unknown as RelatorioSnapshot;
}

const CANEDO: Fixture = {
  ident: { municipioNome: "Senador Canedo", uf: "GO", codigoIBGE: "5220454", exercicio: 2026 },
  receita: 200_722_290.59,
  parcelas: [{ chave: "vaar", valor: 17_755_425.12 }],
  vaat: { proprio: 10_511.38, minimo: 10_192.38, complementacao: 0, habilitacao: "Habilitado para o cálculo do VAAT" },
  pond: { matriculas: 25_873, ponderadaVaat: 31_785.88, especial: 1_194, aee: 930 },
  reprovadas: ["II", "III"],
  contribuicao: [[2023, 155_972_931], [2024, 167_112_993], [2025, 195_771_701], [2026, 200_722_291]],
};

const SERRA: Fixture = {
  ident: { municipioNome: "Serra do Ramalho", uf: "BA", codigoIBGE: "2930154", exercicio: 2026 },
  receita: 88_107_810.51,
  parcelas: [{ chave: "vaar", valor: 4_760_160.48 }, { chave: "lacunas", valor: 1_136_410.57 }],
  vaat: { proprio: 7_764.61, minimo: 10_192.38, complementacao: 26_041_658.3, habilitacao: "Habilitado para o cálculo do VAAT" },
  pond: {
    matriculas: 7_673, ponderadaVaat: 10_537.89, especial: 595, aee: 329,
    creche: { chave: "creche-integral", indicador: 0.178, mediana: 0.685, matriculasAteMediana: 371.65 },
  },
  reprovadas: ["III"],
  contribuicao: [[2023, 36_122_113], [2024, 39_274_458], [2025, 44_683_876], [2026, 44_660_901]],
};

const trabalho = (c: { matriculas: number; fixas: number }) => c.matriculas + c.fixas;

describe("plano de evolução", () => {
  it("bate com o levantamento: próximo ciclo e três ciclos são os mesmos números", () => {
    const canedo = montarPlanoEvolucao(snapshot(CANEDO));
    const serra = montarPlanoEvolucao(snapshot(SERRA));

    // Desde 30/11/2026 o próximo Censo vai no ritmo de alta performance (o
    // melhor ano de Senhor do Bonfim, 34% da rede) e os seguintes no ritmo
    // mediano dos casos — a mesma regra de `fundeb-comparative.ts`.
    expect(trabalho(canedo.ciclos[0])).toBeCloseTo(53_365_912.02, -3);
    expect(trabalho(canedo.ciclos[2])).toBeCloseTo(111_143_448.4, -3);
    expect(trabalho(serra.ciclos[0])).toBeCloseTo(19_366_856.95, -3);
    expect(trabalho(serra.ciclos[2])).toBeCloseTo(36_378_372.29, -3);
  });

  it("Senador Canedo está perto do piso e cruza já no próximo Censo", () => {
    const p = montarPlanoEvolucao(snapshot(CANEDO));

    expect(p.posicao).toBe("perto");
    expect(p.distanciaAoPiso).toBeCloseTo(2_658, -1);
    expect(p.censoDoCruzamento).toBe(2027);
    expect(p.ciclos[0].via).toBe("entra");
    expect(p.ciclos[2].via).toBe("entra");
    // Receita de hoje + evolução do fundo (+8,8% ao ano, dois anos) + trabalho.
    expect(p.ciclos[0].receitaProjetada / 1e6).toBeCloseTo(290.85, 0);
  });

  it("Serra do Ramalho já está na faixa, e a creche parcial não conta duas vezes", () => {
    const p = montarPlanoEvolucao(snapshot(SERRA));

    expect(p.posicao).toBe("na-faixa");
    expect(p.distanciaAoPiso).toBeNull();
    // A creche declarada parcial já é a lacuna de declaração do levantamento.
    expect(p.frentes.map((f) => f.chave)).not.toContain("creche");
    // A média do total diria 22,5% ao ano (entrada no VAAT em 2024); a redistribuição, 7,3%.
    expect(p.evolucao!.taxa).toBeCloseTo(0.073, 2);
  });

  it("as frentes fecham com o ritmo, e o AEE entra inteiro no próximo Censo", () => {
    for (const f of [CANEDO, SERRA]) {
      const p = montarPlanoEvolucao(snapshot(f));
      const total = p.frentes.reduce((s, x) => s + x.equivalentes, 0);
      const proximo = p.frentes.reduce((s, x) => s + x.noProximoCenso, 0);
      const aee = p.frentes.find((x) => x.chave === "aee")!;

      expect(total).toBeCloseTo(p.ciclos[2].equivalentes, 6);
      expect(proximo).toBeCloseTo(p.ciclos[0].equivalentes, 6);
      expect(aee.noProximoCenso).toBeCloseTo(aee.equivalentes, 6);
      // A EJA fecha a conta e é sempre a última frente.
      expect(p.frentes[p.frentes.length - 1].chave).toBe("eja");
    }
  });

  it("o AEE que a lacuna de declaração já conta não volta como frente de matrícula", () => {
    // Camaçari/BA: 1.040 alunos sem AEE; 428 deles fecham a lacuna até a mediana nacional.
    const camacari: Fixture = {
      ident: { municipioNome: "Camaçari", uf: "BA", codigoIBGE: "2905701", exercicio: 2026 },
      receita: 253_693_569.35,
      parcelas: [{ chave: "vaar", valor: 21_633_321.92 }, { chave: "lacunas", valor: 4_230_424.8 }],
      vaat: { proprio: 13_600.62, minimo: 10_192.38, complementacao: 0, habilitacao: "Habilitado para o cálculo do VAAT" },
      pond: {
        matriculas: 35_901, ponderadaVaat: 42_583.85, especial: 1_338, aee: 298,
        aeeOportunidade: { chave: "aee", matriculasAteMediana: 428.34 },
      },
      reprovadas: ["III"],
      contribuicao: [[2023, 160_497_727], [2024, 168_809_488], [2025, 182_134_375], [2026, 182_550_117]],
    };
    const p = montarPlanoEvolucao(snapshot(camacari));
    const aee = p.frentes.find((f) => f.chave === "aee")!;

    expect(p.posicao).toBe("fundo");
    expect(aee.equivalentes).toBeCloseTo((1_040 - 428.34) * 1.4, 1);
    expect(aee.meta).toContain("428 já contados na declaração");
    // O total não muda: a EJA absorve o que o AEE deixou de contar.
    expect(p.frentes.reduce((s, f) => s + f.equivalentes, 0)).toBeCloseTo(p.ciclos[2].equivalentes, 6);
  });

  it("no DF matrícula não vira receita: o fundo é todo do GDF", () => {
    // Até 2026-12-16 o plano do DF prometia R$ 429 mi de matrícula e fechava a
    // conta com 113 mil matrículas de EJA.
    const brasilia: Fixture = {
      ident: { municipioNome: "Brasília", uf: "DF", codigoIBGE: "5300108", exercicio: 2026 },
      receita: 3_628_288_213.57,
      parcelas: [],
      vaat: { proprio: 0, minimo: 10_192.38, complementacao: 0, habilitacao: "Habilitado para o cálculo do VAAT" },
      pond: { matriculas: 416_666, ponderadaVaat: 0, especial: 21_431, aee: 10_087 },
      reprovadas: [],
      contribuicao: [[2025, 3_351_100_000], [2026, 3_628_288_213.57]],
    };
    const p = montarPlanoEvolucao(snapshot(brasilia));

    expect(p.fundoExclusivo).toBe(true);
    for (const c of p.ciclos) {
      expect(c.matriculas).toBe(0);
      expect(c.receitaProjetada).toBeCloseTo(p.receita + c.evolucaoDoFundo, 2);
    }
    // Sem a EJA que fechava a conta: a meta é o que a rede já teve.
    const eja = p.frentes.find((f) => f.chave === "eja");
    if (eja) expect(eja.meta).toMatch(/o que a rede já teve/);
    expect(p.frentes.every((f) => f.equivalentes === 0)).toBe(true);

    const html = generatePlanoEvolucaoHtml(p);
    expect(html).toContain("beneficiário só");
    expect(html).not.toMatch(/vira receita em \d{4}/);
    expect(html.match(/data-frente=/g)?.length ?? 0).toBe(p.frentes.length);
  });

  it("sem calendário do Censo, recusa em vez de datar metas no escuro", () => {
    expect(() => montarPlanoEvolucao(snapshot(CANEDO, true))).toThrow(/calendário do Censo/);
  });
});
