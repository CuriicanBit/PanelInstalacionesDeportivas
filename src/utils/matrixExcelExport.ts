import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { AttendanceRecord, DashboardFilters, MainFacility, UserType } from '../types';

const MONTHS_ES_LOWER = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function colToLetter(col: number): string {
  let letter = '';
  let n = col;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function formatHourBlock(hour: number): string {
  const start = String(hour).padStart(2, '0');
  const end = String(hour + 1).padStart(2, '0');
  return `${start}:00 - ${end}:00`;
}

function parseDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export interface MatrixPivotData {
  hours: number[];
  months: {
    key: string;
    label: string;
    hourTotals: Record<number, number>;
    monthTotal: number;
    days: {
      day: number;
      hourCounts: Record<number, number>;
      dayTotal: number;
    }[];
  }[];
  grandHourTotals: Record<number, number>;
  grandTotal: number;
}

export function buildMatrixPivotData(records: AttendanceRecord[]): MatrixPivotData {
  const hourSet = new Set<number>();
  const yearSet = new Set<number>();
  const monthMap = new Map<
    string,
    {
      year: number;
      month: number;
      days: Map<number, Record<number, number>>;
    }
  >();

  for (const r of records) {
    const parts = parseDateParts(r.date);
    if (!parts) continue;
    if (typeof r.hour !== 'number' || Number.isNaN(r.hour) || r.hour < 0 || r.hour > 23) continue;

    hourSet.add(r.hour);
    yearSet.add(parts.year);

    const monthKey = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
    let monthEntry = monthMap.get(monthKey);
    if (!monthEntry) {
      monthEntry = { year: parts.year, month: parts.month, days: new Map() };
      monthMap.set(monthKey, monthEntry);
    }

    let dayCounts = monthEntry.days.get(parts.day);
    if (!dayCounts) {
      dayCounts = {};
      monthEntry.days.set(parts.day, dayCounts);
    }

    dayCounts[r.hour] = (dayCounts[r.hour] || 0) + 1;
  }

  const hours = Array.from(hourSet).sort((a, b) => a - b);
  const includeYear = yearSet.size > 1;
  const sortedMonthKeys = Array.from(monthMap.keys()).sort();

  const grandHourTotals: Record<number, number> = {};
  for (const h of hours) {
    grandHourTotals[h] = 0;
  }
  let grandTotal = 0;

  const months = sortedMonthKeys.map((key) => {
    const entry = monthMap.get(key)!;
    const baseName = MONTHS_ES_LOWER[entry.month - 1];
    const label = includeYear ? `${baseName} ${entry.year}` : baseName;

    const hourTotals: Record<number, number> = {};
    for (const h of hours) {
      hourTotals[h] = 0;
    }
    let monthTotal = 0;

    const sortedDays = Array.from(entry.days.keys()).sort((a, b) => a - b);
    const days = sortedDays.map((day) => {
      const hourCounts = entry.days.get(day)!;
      let dayTotal = 0;
      for (const h of hours) {
        const c = hourCounts[h] || 0;
        dayTotal += c;
        hourTotals[h] += c;
      }
      monthTotal += dayTotal;
      return { day, hourCounts, dayTotal };
    });

    for (const h of hours) {
      grandHourTotals[h] += hourTotals[h];
    }
    grandTotal += monthTotal;

    return { key, label, hourTotals, monthTotal, days };
  });

  return { hours, months, grandHourTotals, grandTotal };
}

function sanitizeFileSegment(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportPivotMatrixToExcel(
  records: AttendanceRecord[],
  options: {
    userType: UserType;
    facility: MainFacility | 'Todos';
    filters: DashboardFilters;
  }
): Promise<boolean> {
  const scoped = records.filter((r) => {
    if (r.userType !== options.userType) return false;
    if (options.facility !== 'Todos' && r.facility !== options.facility) return false;
    return true;
  });

  const pivot = buildMatrixPivotData(scoped);
  if (pivot.months.length === 0 || pivot.hours.length === 0) {
    return false;
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Universidad Autónoma de Chile - Sede Talca';
  wb.created = new Date();

  const sheetTitle =
    options.userType === 'Familiar de Funcionario'
      ? 'Familiares'
      : options.userType;

  const ws = wb.addWorksheet(sheetTitle, {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1, showGridLines: true }],
    properties: {
      defaultRowHeight: 16.5,
      outlineLevelRow: 1,
      outlineProperties: {
        summaryBelow: false,
        summaryRight: false,
      },
    },
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
      horizontalDpi: 300,
      verticalDpi: 300,
      printTitlesRow: '1:1',
    },
  });

  const HEADER_FILL = 'FFD9E9F7';
  const HEADER_BORDER = 'FF6FA8DC';
  const MONTH_BORDER = 'FF8EB4E3';
  const TOTAL_FILL = 'FFD9E9F7';
  const FONT_NAME = 'Calibri';
  const NUM_FORMAT = '#,##0;-#,##0;""';

  const totalCols = pivot.hours.length + 2; // Col A + hour columns + Total general
  const lastHourColLetter = colToLetter(pivot.hours.length + 1);
  const totalColLetter = colToLetter(totalCols);

  // Column widths
  ws.getColumn(1).width = 18;
  for (let i = 0; i < pivot.hours.length; i++) {
    ws.getColumn(i + 2).width = 14;
  }
  ws.getColumn(totalCols).width = 15;

  // Row 1: Header row (Excel PivotTable blue style)
  const headerValues = [
    'Etiquetas de fila',
    ...pivot.hours.map((h) => formatHourBlock(h)),
    'Total general',
  ];
  const headerRow = ws.addRow(headerValues);
  headerRow.height = 19;

  for (let c = 1; c <= totalCols; c++) {
    const cell = headerRow.getCell(c);
    cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.border = {
      top: { style: 'thin', color: { argb: HEADER_BORDER } },
      bottom: { style: 'thin', color: { argb: HEADER_BORDER } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: c === 1 ? 'left' : 'right',
    };
  }

  const monthRowIndices: number[] = [];

  for (const month of pivot.months) {
    const monthRowIdx = ws.rowCount + 1;
    const firstDayRowIdx = monthRowIdx + 1;
    const lastDayRowIdx = monthRowIdx + month.days.length;
    monthRowIndices.push(monthRowIdx);

    // Month subtotal row (formulas summing its day rows beneath)
    const monthRow = ws.addRow([month.label]);
    monthRow.height = 17.5;
    monthRow.outlineLevel = 0;

    const labelCell = monthRow.getCell(1);
    labelCell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
    labelCell.alignment = { vertical: 'middle', horizontal: 'left' };
    labelCell.border = {
      top: { style: 'thin', color: { argb: MONTH_BORDER } },
      bottom: { style: 'thin', color: { argb: MONTH_BORDER } },
    };

    for (let i = 0; i < pivot.hours.length; i++) {
      const h = pivot.hours[i];
      const colIdx = i + 2;
      const colLetter = colToLetter(colIdx);
      const cell = monthRow.getCell(colIdx);
      cell.value = {
        formula: `SUM(${colLetter}${firstDayRowIdx}:${colLetter}${lastDayRowIdx})`,
        result: month.hourTotals[h],
      };
      cell.numFmt = NUM_FORMAT;
      cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.border = {
        top: { style: 'thin', color: { argb: MONTH_BORDER } },
        bottom: { style: 'thin', color: { argb: MONTH_BORDER } },
      };
    }

    const monthTotalCell = monthRow.getCell(totalCols);
    monthTotalCell.value = {
      formula: `SUM(B${monthRowIdx}:${lastHourColLetter}${monthRowIdx})`,
      result: month.monthTotal,
    };
    monthTotalCell.numFmt = '#,##0';
    monthTotalCell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
    monthTotalCell.alignment = { vertical: 'middle', horizontal: 'right' };
    monthTotalCell.border = {
      top: { style: 'thin', color: { argb: MONTH_BORDER } },
      bottom: { style: 'thin', color: { argb: MONTH_BORDER } },
    };

    // Day rows under the month
    for (const dayEntry of month.days) {
      const dayRowIdx = ws.rowCount + 1;
      const values: (number | null)[] = [
        dayEntry.day,
        ...pivot.hours.map((h) => {
          const count = dayEntry.hourCounts[h] || 0;
          return count > 0 ? count : null;
        }),
      ];
      const dayRow = ws.addRow(values);
      dayRow.height = 16;
      dayRow.outlineLevel = 1;

      const dayLabelCell = dayRow.getCell(1);
      dayLabelCell.font = { name: FONT_NAME, size: 11, color: { argb: 'FF000000' } };
      dayLabelCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      for (let i = 0; i < pivot.hours.length; i++) {
        const cell = dayRow.getCell(i + 2);
        cell.font = { name: FONT_NAME, size: 11, color: { argb: 'FF000000' } };
        cell.numFmt = '#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }

      const dayTotalCell = dayRow.getCell(totalCols);
      dayTotalCell.value = {
        formula: `SUM(B${dayRowIdx}:${lastHourColLetter}${dayRowIdx})`,
        result: dayEntry.dayTotal,
      };
      dayTotalCell.numFmt = '#,##0';
      dayTotalCell.font = { name: FONT_NAME, size: 11, color: { argb: 'FF000000' } };
      dayTotalCell.alignment = { vertical: 'middle', horizontal: 'right' };
    }
  }

  // Bottom Grand Total Row
  const grandRowIdx = ws.rowCount + 1;
  const grandRow = ws.addRow(['Total general']);
  grandRow.height = 19;

  const grandLabel = grandRow.getCell(1);
  grandLabel.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
  grandLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
  grandLabel.alignment = { vertical: 'middle', horizontal: 'left' };
  grandLabel.border = {
    top: { style: 'thin', color: { argb: HEADER_BORDER } },
    bottom: { style: 'medium', color: { argb: HEADER_BORDER } },
  };

  for (let i = 0; i < pivot.hours.length; i++) {
    const h = pivot.hours[i];
    const colIdx = i + 2;
    const colLetter = colToLetter(colIdx);
    const refs = monthRowIndices.map((rIdx) => `${colLetter}${rIdx}`).join(',');
    const cell = grandRow.getCell(colIdx);
    cell.value = {
      formula: `SUM(${refs})`,
      result: pivot.grandHourTotals[h],
    };
    cell.numFmt = NUM_FORMAT;
    cell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.alignment = { vertical: 'middle', horizontal: 'right' };
    cell.border = {
      top: { style: 'thin', color: { argb: HEADER_BORDER } },
      bottom: { style: 'medium', color: { argb: HEADER_BORDER } },
    };
  }

  const grandTotalCell = grandRow.getCell(totalCols);
  grandTotalCell.value = {
    formula: `SUM(B${grandRowIdx}:${lastHourColLetter}${grandRowIdx})`,
    result: pivot.grandTotal,
  };
  grandTotalCell.numFmt = '#,##0';
  grandTotalCell.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF000000' } };
  grandTotalCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
  grandTotalCell.alignment = { vertical: 'middle', horizontal: 'right' };
  grandTotalCell.border = {
    top: { style: 'thin', color: { argb: HEADER_BORDER } },
    bottom: { style: 'medium', color: { argb: HEADER_BORDER } },
  };

  // Suppress Excel column reference lint warning if unused
  void totalColLetter;

  const facilitySuffix =
    options.facility === 'Todos'
      ? 'Todos'
      : sanitizeFileSegment(options.facility);
  const typeSuffix = sanitizeFileSegment(sheetTitle);
  const filename = `Matriz_Horaria_${typeSuffix}_${facilitySuffix}_${options.filters.startDate}_al_${options.filters.endDate}.xlsx`;

  const rawBuffer = await wb.xlsx.writeBuffer();
  const sanitizedBuffer = await fixExcelJsWorksheetXml(rawBuffer);
  const blob = new Blob([sanitizedBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, filename);
  return true;
}

/**
 * Repairs known OOXML schema violations emitted by exceljs in worksheet XML:
 * 1. <sheetPr> outputs <pageSetUpPr> before <outlinePr>, violating ECMA-376 CT_SheetPr order
 *    (<outlinePr> must precede <pageSetUpPr>) and causing Excel to reject sheet1.xml on open.
 * 2. Expanded outline rows receive an erroneous collapsed="1" attribute.
 * 3. <pageSetup> may contain uint32-max DPI values (4294967295).
 */
export async function fixExcelJsWorksheetXml(rawBuffer: ArrayBuffer | Uint8Array): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(rawBuffer);
  const worksheetFiles = Object.keys(zip.files).filter((name) =>
    /^xl\/worksheets\/sheet\d+\.xml$/.test(name)
  );

  for (const fileName of worksheetFiles) {
    const file = zip.file(fileName);
    if (!file) continue;
    let xml = await file.async('string');

    // 1. Ensure <outlinePr> precedes <pageSetUpPr> inside <sheetPr>
    xml = xml.replace(
      /<sheetPr>([\s\S]*?)<\/sheetPr>/g,
      (_match, inner: string) => {
        const pageSetUpPrMatch = inner.match(/<pageSetUpPr\b[^>]*\/>/);
        const outlinePrMatch = inner.match(/<outlinePr\b[^>]*\/>/);
        if (pageSetUpPrMatch && outlinePrMatch) {
          const rest = inner
            .replace(pageSetUpPrMatch[0], '')
            .replace(outlinePrMatch[0], '');
          return `<sheetPr>${rest}${outlinePrMatch[0]}${pageSetUpPrMatch[0]}</sheetPr>`;
        }
        return `<sheetPr>${inner}</sheetPr>`;
      }
    );

    // 2. Remove erroneous collapsed="1" on expanded day rows
    xml = xml.replace(/(<row\b[^>]*?)\s+collapsed="1"([^>]*>)/g, '$1$2');

    // 3. Ensure valid DPI and dyDescent values
    xml = xml
      .replace(/horizontalDpi="4294967295"/g, 'horizontalDpi="300"')
      .replace(/verticalDpi="4294967295"/g, 'verticalDpi="300"')
      .replace(/x14ac:dyDescent="55"/g, 'x14ac:dyDescent="0.25"');

    // 4. Clean sheetFormatPr outlineLevelRow attribute if missing or 0
    xml = xml.replace(
      /(<sheetFormatPr\b[^>]*?)outlineLevelRow="0"/,
      '$1outlineLevelRow="1"'
    );

    zip.file(fileName, xml);
  }

  return await zip.generateAsync({
    type: 'arraybuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
