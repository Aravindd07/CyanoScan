import type { ReportLogRow } from '@/api/contracts';
import { triggerBlobDownload } from './utils';

function sanitizePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a valid single/multi-page PDF 1.4 document with CyanoScan screening log rows,
 * GPS coordinates, timestamps, and honest-scope ELISA/LC-MS confirmation notes.
 */
export function buildScreeningReportPdf(params: {
  title: string;
  dateRangeLabel: string;
  stationLabel: string;
  rows: ReportLogRow[];
}): Blob {
  const { title, dateRangeLabel, stationLabel, rows } = params;
  const linesPerPage = 40;
  const headerLines = [
    `CYANOSCAN SCREENING REPORT - ${title}`,
    `Station Scope: ${stationLabel} | Date Range: ${dateRangeLabel}`,
    `Generated: ${new Date().toISOString()}`,
    'Scope Note: Optical pressure-pulse screening flags gas-vesicle cyanobacteria',
    'as potential toxin producers. Confirm flagged cycles with ELISA or LC-MS.',
    '--------------------------------------------------------------------------------',
    'Timestamp (UTC)      | Station  | Cycle       | GPS (Lat, Lng)     | cells/mL | Flag%',
    '--------------------------------------------------------------------------------------',
  ];

  const rowLines = rows.map((r) => {
    const ts = r.timestamp.slice(0, 19).replace('T', ' ');
    const st = r.stationId.padEnd(8).slice(0, 8);
    const cy = r.cycleId.padEnd(11).slice(0, 11);
    const gps = `${r.latitude.toFixed(4)},${r.longitude.toFixed(4)}`.padEnd(18).slice(0, 18);
    const cells = String(Math.round(r.cellsPerMl)).padStart(8);
    const frac = `${r.toxicFractionPct.toFixed(1)}%`.padStart(5);
    return `${ts} | ${st} | ${cy} | ${gps} | ${cells} | ${frac} [${r.riskLevel}]`;
  });

  const allLines = [...headerLines, ...(rowLines.length ? rowLines : ['No records in range.'])];
  const pages: string[][] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }

  const objects: string[] = [];
  const pageObjIds: number[] = [];
  const contentObjIds: number[] = [];

  // Object 1: Catalog, Object 2: Pages, Object 3: Font
  let nextObjId = 4;
  for (let p = 0; p < pages.length; p++) {
    pageObjIds.push(nextObjId++);
    contentObjIds.push(nextObjId++);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj`,
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj');

  pages.forEach((lines, index) => {
    const pageId = pageObjIds[index];
    const contentId = contentObjIds[index];
    const streamCommands = [
      'BT',
      '/F1 9 Tf',
      '40 760 Td',
      '15 TL',
      ...lines.map((line, lineIdx) => `${lineIdx === 0 ? '' : 'T* '}(${sanitizePdfText(line)}) Tj`),
      'ET',
    ].join('\n');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${streamCommands.length} >>\nstream\n${streamCommands}\nendstream\nendobj`,
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadReportPdf(params: {
  filename: string;
  title: string;
  dateRangeLabel: string;
  stationLabel: string;
  rows: ReportLogRow[];
}) {
  const blob = buildScreeningReportPdf(params);
  triggerBlobDownload(blob, params.filename);
}
