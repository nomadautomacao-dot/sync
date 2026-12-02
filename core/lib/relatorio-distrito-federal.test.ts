import { describe, expect, it } from "vitest";

import { getFundebReceitasOficiais, getFundebVaatContext } from "./fundeb-fnde";
import { ehDistritoFederal, idEnteSiconfi } from "./distrito-federal";
import { getInepCensoMunicipalHistory, getInepCensoMunicipalRecord } from "./inep-censo";
import { getPonderacaoMunicipal } from "./fundeb-ponderacao";
import { adaptarAoDistritoFederal, sobrasMunicipais } from "./relatorio-distrito-federal";

describe("o Distrito Federal nas fontes", () => {
  it("lê a receita do FNDE, que lista o DF como estado (código 53)", async () => {
    const r = await getFundebReceitasOficiais("5300108", 2026);
    expect(r?.totalReceitas).toBeCloseTo(3_628_288_213.57, 2);
    expect(r?.complementacaoVAAT).toBe(0);
  });

  it("lê a habilitação ao VAAT do DF", async () => {
    const v = await getFundebVaatContext("5300108", 2026);
    expect(v?.habilitacao).toMatch(/^Habilitado/);
  });

  it("a rede do DF é a pública do Inep — a distrital é 'estadual' e não há municipal", () => {
    const c = getInepCensoMunicipalRecord("5300108")!;
    expect(c.matriculasMunicipaisTotal).toBe(c.matriculasPublicasTotal);
    expect(c.matriculasMunicipaisTotal).toBeGreaterThan(400_000);
    expect(c.ensinoMedioMunicipal).toBeGreaterThan(70_000);
    // Infraestrutura só existe para a rede municipal: zerada, diria "0% com água".
    expect(c.escolasComAguaPotavel).toBeUndefined();
    expect(getInepCensoMunicipalHistory("5300108")).toHaveLength(4);
  });

  it("a matrícula ponderada do FNDE traz a rede distrital", () => {
    expect(getPonderacaoMunicipal("5300108")?.matriculas).toBeGreaterThan(400_000);
  });

  it("o Siconfi publica o DF com id_ente 53; município segue com o próprio código", () => {
    expect(idEnteSiconfi("5300108")).toBe("53");
    expect(idEnteSiconfi("2930907")).toBe("2930907");
    expect(ehDistritoFederal(5300108)).toBe(true);
    expect(ehDistritoFederal("5208707")).toBe(false);
  });
});

describe("adaptarAoDistritoFederal", () => {
  it("troca o sujeito do texto", () => {
    const html = adaptarAoDistritoFederal("<p>O município recebe pelo fundo estadual; a rede municipal tem 684 escolas.</p>");
    expect(html).toBe("<p>O Distrito Federal recebe pelo fundo do Distrito Federal; a rede distrital tem 684 escolas.</p>");
  });

  it("mantém o plural, que fala das outras redes", () => {
    const frase = "<p>o que as redes municipais do país fizeram e a mediana dos municípios atendidos</p>";
    expect(adaptarAoDistritoFederal(frase)).toBe(frase);
  });

  it("não mexe em atributo nem em CSS", () => {
    const html = '<style>.rede municipal{}</style><svg aria-label="rede municipal"></svg>';
    expect(adaptarAoDistritoFederal(html)).toBe(html);
  });

  it("aponta o que sobrou", () => {
    expect(sobrasMunicipais("A prefeitura deve conferir.")).toHaveLength(1);
    expect(sobrasMunicipais("O Distrito Federal deve conferir.")).toEqual([]);
  });
});
