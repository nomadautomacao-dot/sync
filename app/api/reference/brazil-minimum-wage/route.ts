import { NextResponse } from "next/server";

import { SALARIO_MINIMO } from "@/core/domain/salario-minimo";

export async function GET() {
  return NextResponse.json({
    country: "Brasil",
    currency: "BRL",
    value: SALARIO_MINIMO.valor,
    effectiveDate: SALARIO_MINIMO.vigenciaInicio,
    sourceLabel: SALARIO_MINIMO.ato,
    sourceUrl: SALARIO_MINIMO.url,
    supportUrl:
      "https://www.gov.br/esocial/pt-br/noticias/novo-salario-minimo-2026-veja-como-registrar-o-reajuste-no-esocial-domestico",
  });
}
