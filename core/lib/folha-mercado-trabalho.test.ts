import { describe, expect, it } from "vitest";

import { lerCaged, lerCempre, lerCensoTrabalho, valorSidra } from "./folha-mercado-trabalho";

const linha = (D2C: string, D4N: string, V: string, D4C = "") => ({ D2C, D3N: "2024", D4N, D4C, V });

describe("valorSidra", () => {
  it("separa o zero do sigilo", () => {
    expect(valorSidra("-")).toBe(0);
    expect(valorSidra("X")).toBeNull();
    expect(valorSidra("...")).toBeNull();
    expect(valorSidra("1448")).toBe(1448);
  });
});

describe("lerCempre", () => {
  // Serra do Ramalho/BA, CEMPRE 2024 — valores reais.
  const linhas = [
    linha("706", "Total", "648"),
    linha("708", "Total", "2166"),
    linha("662", "Total", "73555"),
    linha("708", "G Comércio; reparação de veículos automotores e motocicletas", "331"),
    linha("708", "O Administração pública, defesa e seguridade social", "1448"),
    linha("662", "O Administração pública, defesa e seguridade social", "55561"),
    linha("708", "84 Administração pública, defesa e seguridade social", "1448"),
    linha("706", "69.20-6 Atividades de contabilidade, consultoria e auditoria contábil e tributária", "1"),
    linha("708", "69.20-6 Atividades de contabilidade, consultoria e auditoria contábil e tributária", "X"),
  ];

  it("acha a administração pública e a ordena como a maior empregadora", () => {
    const c = lerCempre(linhas);
    expect(c.ano).toBe(2024);
    expect(c.assalariados).toBe(2166);
    expect(c.administracaoPublica).toMatchObject({ letra: "O", assalariados: 1448, salariosMil: 55561 });
    expect(c.secoes[0].letra).toBe("O");
    expect(c.secoes.some((s) => s.nome.startsWith("Administração") && s.letra !== "O")).toBe(false);
  });

  it("conta os escritórios de contabilidade e zera as classes ausentes", () => {
    const c = lerCempre(linhas);
    expect(c.classesDoRamo.find((x) => x.codigo === "69.20-6")).toMatchObject({ unidades: 1, assalariados: null });
    expect(c.classesDoRamo.find((x) => x.codigo === "78.30-2")).toMatchObject({ unidades: 0 });
  });
});

describe("lerCensoTrabalho", () => {
  it("monta posição, desocupação e informalidade", () => {
    const posicao = [
      { D4C: "96165", V: "10840" },
      { D4C: "31727", V: "2301" },
      { D4C: "79370", V: "1071" },
      { D4C: "79373", V: "1126" },
      { D4C: "31723", V: "2901" },
      { D4C: "79368", V: "483" },
      { D4C: "45937", V: "2907" },
      { D4C: "31731", V: "213" },
    ];
    const forca = [
      { D4C: "32386", V: "11906" },
      { D4C: "32446", V: "1066" },
    ];
    const rendimento = [{ D2C: "13536", V: "1412.19" }];
    const c = lerCensoTrabalho(posicao, forca, rendimento);
    expect(c.estatutarios).toBe(1071);
    expect(c.publicoSemCarteira).toBe(1126);
    expect(c.taxaDesocupacao).toBeCloseTo(8.95, 1);
    expect(c.informalidade).toBeCloseTo(((2901 + 1126 + 2907 + 213 + 483) / 10840) * 100, 5);
    expect(c.rendimentoMedio).toBe(1412.19);
  });
});

describe("lerCaged", () => {
  it("casa cada par com a competência e calcula o saldo", () => {
    const s = lerCaged({ competencias: ["2026-07", "2026-08"], municipios: { "2930154": [[29, 46], [61, 39]] } }, "2930154");
    expect(s).toEqual([
      { competencia: "2026-07", admissoes: 29, desligamentos: 46, saldo: -17 },
      { competencia: "2026-08", admissoes: 61, desligamentos: 39, saldo: 22 },
    ]);
    expect(lerCaged({ competencias: [], municipios: {} }, "1")).toEqual([]);
  });
});
