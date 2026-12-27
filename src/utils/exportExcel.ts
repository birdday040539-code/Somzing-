import * as XLSX from 'xlsx';

export interface ExcelSheetInput {
  sheetName: string;
  rows: Array<Record<string, string | number>>;
}

export function exportSheetsToExcel(filename: string, sheets: ExcelSheetInput[]): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeRows = sheet.rows.length > 0 ? sheet.rows : [{'หมายเหตุ': 'ไม่มีข้อมูลในช่วงวันที่ที่เลือก'}];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    // Clean sheet name for Excel 31-char limit
    const cleanName = sheet.sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Report';
    XLSX.utils.book_append_sheet(wb, ws, cleanName);
  }
  const safeFilename = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, safeFilename);
}
