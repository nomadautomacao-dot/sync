import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { montarDossieMaoDeObra } from "@/core/lib/dossie-mao-de-obra";
import { generateDossieMaoDeObraPdf } from "@/core/lib/dossie-mao-de-obra-pdf";
import { generateDossieMaoDeObraHtml } from "@/core/lib/dossie-mao-de-obra-template";
import { buildGoviaMunicipioCompleto } from "@/core/lib/govia-compat";
import { markGoviaMunicipioAccess } from "@/core/lib/govia-storage";
import { registrarErro } from "@/core/lib/structured-log";

/**
 * Dossiê da Mão de Obra — o levantamento para a terceirização de mão de obra:
 * quem fornece postos de apoio à prefeitura e até quando, quanto ela já gasta
 * com trabalho fora do quadro efetivo, quanto cabe na LRF e onde estão os
 * postos.
 *
 * Usa a mesma varredura do PNCP do Dossiê da Folha — lenta na primeira emissão
 * de uma cidade, cacheada em disco depois. O `GET` de prévia não dispara o
 * PNCP: devolve o gasto fora do quadro e a posição na LRF, do SICONFI.
 */
export const maxDuration = 900;

interface DossieRequest {
  codigo_ibge?: string;
  nome?: string;
  uf?: string;
  response_format?: "pdf" | "bundle";
  /** "prefeitura" (padrão) vai ao gestor; "equipe" leva fornecedor, vencimento, capital de giro e roteiro. */
  versao?: "prefeitura" | "equipe";
  /** CNPJs de empresas que a equipe sabe que fornecem mão de obra à prefeitura e o PNCP não mostra. */
  prestadores_informados?: string[];
}

function slug(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

async function carregarLogo(): Promise<string | null> {
  try {
    const arquivo = path.join(process.cwd(), "public", "global-sync-icon.png");
    return `data:image/png;base64,${(await readFile(arquivo)).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const codigo = request.nextUrl.searchParams.get("codigo_ibge")?.trim();
  if (!codigo) {
    return NextResponse.json({ error: "Informe codigo_ibge." }, { status: 400 });
  }
  const d = await montarDossieMaoDeObra(
    { codigoIbge: codigo, municipio: "", uf: "", populacao: null },
    new Date(),
    { pularPncp: true },
  );
  return NextResponse.json({
    gastoForaDoQuadro: d.gasto?.total ?? null,
    temporarios: d.gasto?.temporarios ?? null,
    percentualRcl: d.lrf.percentualRcl,
    situacaoLrf: d.lrf.situacao,
    postosNaFolga: d.simulacao.postosNaFolga,
    // Capa, sumário, sete partes e anexo: ~12 folhas; cada ~8 contratos somam uma.
    paginasEstimadas: 12,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as DossieRequest;
    if (!body.codigo_ibge?.trim() && !(body.nome?.trim() && body.uf?.trim())) {
      return NextResponse.json({ error: "Informe codigo_ibge ou o par nome/uf para gerar o dossiê." }, { status: 400 });
    }

    const municipio = await buildGoviaMunicipioCompleto({ codigo_ibge: body.codigo_ibge, nome: body.nome, uf: body.uf });
    if (!municipio) {
      return NextResponse.json({ error: "Município não encontrado." }, { status: 404 });
    }
    const basicos = municipio.payload.dados_basicos;
    const geradoEm = new Date();
    const dossie = await montarDossieMaoDeObra(
      {
        codigoIbge: basicos.codigo_ibge,
        municipio: basicos.nome,
        uf: basicos.uf,
        populacao: null,
      },
      geradoEm,
      {
        prestadoresInformados: (body.prestadores_informados ?? [])
          .map((c) => String(c).replace(/\D/g, ""))
          .filter((c) => c.length === 14),
      },
    );
    const publico = body.versao === "equipe" ? "equipe" : "prefeitura";

    // Sem o SICONFI e sem o PNCP o documento não responde nenhuma das
    // perguntas que o justificam: quem fornece, quanto se gasta, quanto cabe.
    if (!dossie.fiscal.atual && !dossie.fiscal.dca && !dossie.pncp) {
      return NextResponse.json(
        {
          error:
            "Nem o SICONFI nem o PNCP responderam nesta emissão — sem o gasto com pessoal e sem a busca de contratos, o dossiê sairia vazio. Tente novamente em alguns minutos.",
        },
        { status: 503 },
      );
    }

    await markGoviaMunicipioAccess({
      codigo_ibge: basicos.codigo_ibge,
      nome: basicos.nome,
      uf: basicos.uf,
      regiao: basicos.regiao,
    });

    const html = generateDossieMaoDeObraHtml({ dossie, geradoEm, publico, logoDataUri: await carregarLogo() });
    const { pdfBuffer, filename, paginas } = await generateDossieMaoDeObraPdf(
      html,
      `${slug(basicos.nome)}_${slug(basicos.uf)}`,
      dossie.contratos.length,
      publico,
    );

    if (body.response_format === "bundle") {
      return NextResponse.json(
        {
          schemaVersion: 1,
          fileName: filename,
          mimeType: "application/pdf",
          pdfBase64: pdfBuffer.toString("base64"),
          archive: {
            schemaVersion: 1,
            generationId: randomUUID(),
            reportType: "dossie_mao_de_obra",
            generatedAt: geradoEm.toISOString(),
            exercise: geradoEm.getFullYear(),
            municipality: { name: basicos.nome, uf: basicos.uf, codigoIbge: basicos.codigo_ibge },
            data: { primary: municipio, context: { dossie, paginas, publico } },
          },
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename=${filename}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    registrarErro("Dossiê da Mão de Obra", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao gerar o dossiê." },
      { status: 500 },
    );
  }
}
