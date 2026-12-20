import { NextResponse } from "next/server";
import { createElement, type ReactElement } from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireRole } from "@/lib/auth";
import { getSalesReport, getSalesReportPeriod } from "@/lib/reports/monthly-sales-report";
import { ReportPdfDocument } from "../report-pdf-document";

export async function GET(request: Request) {
  await requireRole(["SUPER_ADMIN"]);

  const { searchParams } = new URL(request.url);
  const period = getSalesReportPeriod({ month: searchParams.get("month"), year: searchParams.get("year") });

  const report = await getSalesReport(period);
  const document = createElement(ReportPdfDocument, { report }) as ReactElement<
    DocumentProps
  >;
  const pdfBuffer = await renderToBuffer(document);
  const pdfBytes = new Uint8Array(pdfBuffer);

  return new NextResponse(pdfBytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="shkelshoes-report-${period.key}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
