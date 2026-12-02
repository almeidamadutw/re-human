import { unzipSync } from "fflate";

type Punch = { date: string; time: string };
type WorkbookEmployee = { code: string; sourceName: string; punches: Punch[] };

export type ParsedAttendanceWorkbook = {
  startDate: string;
  endDate: string;
  employees: WorkbookEmployee[];
  duplicateCount: number;
};

type Archive = Record<string, Uint8Array>;
type Cell = { address: string; element: Element };
type Row = Map<number, Cell>;
type CellValue = { kind: "text" | "number"; value: string };

const workbookPath = "xl/workbook.xml";
const linksPath = "xl/_rels/workbook.xml.rels";
const maxUploadBytes = 8 * 1024 * 1024;
const maxXmlBytes = 8 * 1024 * 1024;
const maxZipEntries = 512;
const maxBlocks = 1_000;
const maxRow = 2 * maxBlocks + 4;
const maxColumn = 64;
const maxRawPunches = 50_000;
const maxDistinctPunches = 10_000;
const dayMillis = 24 * 60 * 60 * 1_000;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const metadataError = "A estrutura interna do XLSX está incompleta ou inválida.";

function readArchive(bytes: Uint8Array, needed: string[]): Archive {
  let entries = 0;
  let xmlBytes = 0;
  let formatError: Error | undefined;
  const selected = new Set<string>();

  try {
    return unzipSync(bytes, {
      filter(file) {
        if (++entries > maxZipEntries) {
          formatError = new Error("O XLSX tem arquivos internos demais para ser importado.");
          throw formatError;
        }
        if (!needed.includes(file.name)) return false;
        if (selected.has(file.name)) {
          formatError = new Error(metadataError);
          throw formatError;
        }
        selected.add(file.name);
        xmlBytes += file.originalSize;
        if (xmlBytes > maxXmlBytes) {
          formatError = new Error("A aba Registros é grande demais. Exporte um arquivo menor.");
          throw formatError;
        }
        return true;
      },
    });
  } catch {
    throw formatError ?? new Error("Não consegui abrir o XLSX. Exporte o relatório novamente.");
  }
}

function child(element: Element, name: string): Element | undefined {
  return Array.from(element.children).find((entry) => entry.localName === name);
}

function children(element: Element, name: string): Element[] {
  return Array.from(element.children).filter((entry) => entry.localName === name);
}

function readXml(parts: Archive, path: string, rootName: string): Element {
  if (!Object.hasOwn(parts, path)) throw new Error(metadataError);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(parts[path]);
  } catch {
    throw new Error(metadataError);
  }
  // Office exports use plain XML. DTDs and their entities are outside this format.
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(text)) throw new Error(metadataError);
  const root = new DOMParser().parseFromString(text, "application/xml").documentElement;
  if (root.localName !== rootName || root.getElementsByTagNameNS("*", "parsererror").length) {
    throw new Error(metadataError);
  }
  return root;
}

function readPartPath(relationship: Element): string {
  const target = relationship.getAttribute("Target");
  if (!target || relationship.getAttribute("TargetMode") === "External" ||
    !/^\/?(?:[\w.-]+\/)*[\w.-]+\.xml$/.test(target) || target.split("/").includes("..")) {
    throw new Error(metadataError);
  }
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  if (!path.startsWith("xl/")) throw new Error(metadataError);
  return path;
}

function readSheetPaths(bytes: Uint8Array) {
  const metadata = readArchive(bytes, [workbookPath, linksPath]);
  const workbook = readXml(metadata, workbookPath, "workbook");
  const sheets = child(workbook, "sheets");
  const matching = sheets ? children(sheets, "sheet").filter((sheet) => sheet.getAttribute("name") === "Registros") : [];
  if (matching.length !== 1) throw new Error('Use o relatório do relógio com uma aba chamada "Registros".');

  const sheetId = Array.from(matching[0].attributes).find(
    ({ localName, namespaceURI }) => localName === "id" && namespaceURI?.endsWith("/relationships"),
  )?.value;
  const relationships = children(readXml(metadata, linksPath, "Relationships"), "Relationship");
  const worksheetLinks = relationships.filter((link) =>
    link.getAttribute("Id") === sheetId && link.getAttribute("Type")?.endsWith("/worksheet"),
  );
  const stringLinks = relationships.filter((link) => link.getAttribute("Type")?.endsWith("/sharedStrings"));

  if (!sheetId || worksheetLinks.length !== 1 || stringLinks.length > 1) throw new Error(metadataError);
  return {
    sheet: readPartPath(worksheetLinks[0]),
    strings: stringLinks[0] ? readPartPath(stringLinks[0]) : undefined,
  };
}

function readRichText(element: Element) {
  const text = Array.from(element.children).map((part) =>
    (part.localName === "t" ? part : part.localName === "r" ? child(part, "t") : undefined)?.textContent ?? "",
  ).join("");
  return decodeExcelText(text);
}

function decodeExcelText(value: string) {
  return value.replace(/_x([0-9a-f]{4})_/gi, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16)));
}

function readCell(cell: Cell | undefined, strings: string[]): CellValue | null {
  if (!cell) return null;
  const { address, element } = cell;
  const raw = child(element, "v")?.textContent;
  const inline = child(element, "is");

  if (child(element, "f")) throw new Error(`A célula ${address} contém fórmula. Use um relatório com valores exportados.`);
  if (!inline && !raw) return null;

  const type = element.getAttribute("t") ?? "n";
  if (type === "n" && raw && !inline) return { kind: "number", value: raw.trim() };
  if (type === "str" && raw && !inline) return { kind: "text", value: decodeExcelText(raw) };
  if (type === "inlineStr" && inline && !raw) return { kind: "text", value: readRichText(inline) };
  if (type === "s" && raw && /^\d+$/.test(raw) && !inline) {
    const value = strings[Number(raw)];
    if (value !== undefined) return { kind: "text", value };
  }
  throw new Error(`A célula ${address} contém um valor que o relatório de ponto não reconhece.`);
}

function readRows(sheet: Element) {
  const sheetData = child(sheet, "sheetData");
  if (!sheetData) throw new Error(metadataError);
  const rows = new Map<number, Row>();

  for (const row of children(sheetData, "row")) {
    const index = Number(row.getAttribute("r"));
    if (!Number.isInteger(index) || index < 1 || rows.has(index)) throw new Error(metadataError);
    const cells: Row = new Map();

    for (const element of children(row, "c")) {
      if (!child(element, "v") && !child(element, "is") && !child(element, "f")) continue;
      const address = element.getAttribute("r") ?? "";
      const parts = /^([A-Z]{1,3})([1-9]\d*)$/.exec(address);
      if (!parts || Number(parts[2]) !== index) throw new Error(metadataError);
      const column = Array.from(parts[1]).reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);
      if (index > maxRow || column > maxColumn) {
        throw new Error("A aba Registros excede o limite de linhas ou colunas. Exporte um arquivo menor.");
      }
      if (cells.has(column)) throw new Error(metadataError);
      cells.set(column, { address, element });
    }
    if (cells.size > 0) rows.set(index, cells);
  }
  return rows;
}

function normalizeLabel(text: string | undefined) {
  return (text ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase().replace(/:$/, "").trim();
}

function cellText(row: Row | undefined, column: number, strings: string[]) {
  return readCell(row?.get(column), strings)?.value.trim() ?? "";
}

function calendarDate(year: number, month: number, day: number): Date | null {
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() + 1 === month && date.getUTCDate() === day ? date : null;
}

function readPeriod(value: string): Date[] {
  const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s*[~～]\s*(?:(\d{4})[/-])?(\d{1,2})[/-](\d{1,2})$/.exec(value);
  if (!match) throw new Error("O período da aba Registros é inválido. Confira a célula C3 do relatório.");

  const [, firstYear, firstMonth, firstDay, lastYear, lastMonth, lastDay] = match;
  const year = Number(firstYear);
  const inferredYear = Number(lastMonth) < Number(firstMonth) ? year + 1 : year;
  const start = calendarDate(year, Number(firstMonth), Number(firstDay));
  const end = calendarDate(lastYear ? Number(lastYear) : inferredYear, Number(lastMonth), Number(lastDay));
  if (!start || !end || end.getTime() < start.getTime()) {
    throw new Error("As datas do período na célula C3 são inválidas.");
  }
  const dayCount = (end.getTime() - start.getTime()) / dayMillis + 1;
  if (dayCount > 31) throw new Error("O relatório precisa cobrir até 31 dias.");
  return Array.from({ length: dayCount }, (_, offset) => new Date(start.getTime() + offset * dayMillis));
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function readDayColumns(row: Row | undefined, dates: Date[], strings: string[]) {
  const headers: { column: number; day: number }[] = [];
  const columns = Array.from(row?.entries() ?? []).sort(([a], [b]) => a - b);
  for (const [column, cell] of columns) {
    const value = readCell(cell, strings)?.value.trim();
    if (!value) continue;
    const day = Number(value);
    if (!/^\d+(?:\.0+)?$/.test(value) || !Number.isInteger(day) || day < 1 || day > 31 || column > 31) {
      throw new Error(`O dia na célula ${cell.address} é inválido. Confira o cabeçalho da aba Registros.`);
    }
    headers.push({ column, day });
  }
  if (headers.length === 0) throw new Error("Não encontrei o cabeçalho de dias na linha 4.");

  // A sequence covering the exact period identifies both dates even when a day number repeats.
  const usesPeriodOrder = headers.length === dates.length &&
    headers.every(({ day }, index) => day === dates[index].getUTCDate());

  if (!usesPeriodOrder && new Set(headers.map(({ day }) => day)).size !== headers.length) {
    throw new Error("O cabeçalho repete dias que não correspondem à ordem do período informado.");
  }

  return new Map(headers.map(({ column, day }, index) => [
    column,
    usesPeriodOrder ? [isoDate(dates[index])] : dates.filter((date) => date.getUTCDate() === day).map(isoDate),
  ]));
}

function readEmployee(row: Row, index: number, strings: string[]) {
  const label = normalizeLabel(cellText(row, 1, strings));
  if (!["no", "nº", "n°"].includes(label) || normalizeLabel(cellText(row, 9, strings)) !== "nome") {
    throw new Error(`Não encontrei os campos No. e Nome no bloco da linha ${index}. Confira o relatório.`);
  }
  const value = readCell(row.get(3), strings);
  let code = value?.value.trim() ?? "";
  if (value?.kind === "number" && /^\d+(?:\.0+)?$/.test(code) && Number.isSafeInteger(Number(code))) {
    code = String(Number(code));
  }
  const sourceName = cellText(row, 11, strings);
  if (!/^\d{1,32}$/.test(code) || (value?.kind === "number" && !Number.isSafeInteger(Number(code)))) {
    throw new Error(`O código do colaborador na célula C${index} deve ter de 1 a 32 dígitos.`);
  }
  if (!sourceName || sourceName.length > 160 || /[\u0000-\u001f]/.test(sourceName)) {
    throw new Error(`O nome do colaborador na célula K${index} é inválido.`);
  }
  return { code, sourceName };
}

export async function parseAttendanceWorkbook(file: File): Promise<ParsedAttendanceWorkbook> {
  if (!/\.xlsx$/i.test(file.name) || file.size === 0) {
    throw new Error("Selecione um arquivo .xlsx exportado pelo relógio de ponto.");
  }
  if (file.size > maxUploadBytes) throw new Error("O arquivo deve ter até 8 MB.");

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new Error("Não consegui ler o arquivo. Tente selecioná-lo novamente.");
  }
  if (bytes.length < 22 || new DataView(bytes.buffer).getUint32(0, true) !== 0x04034b50) {
    throw new Error("O arquivo selecionado não é um XLSX válido.");
  }

  const paths = readSheetPaths(bytes);
  const content = readArchive(bytes, paths.strings ? [paths.sheet, paths.strings] : [paths.sheet]);
  const strings = paths.strings ? children(readXml(content, paths.strings, "sst"), "si").map(readRichText) : [];
  const rows = readRows(readXml(content, paths.sheet, "worksheet"));
  if (normalizeLabel(cellText(rows.get(1), 1, strings)) !== "lista de registros" ||
    normalizeLabel(cellText(rows.get(3), 1, strings)) !== "periodo") {
    throw new Error('A aba Registros não corresponde ao modelo "Lista de registros" do relógio de ponto.');
  }

  const period = readPeriod(cellText(rows.get(3), 3, strings));
  const dayColumns = readDayColumns(rows.get(4), period, strings);
  const employees = new Map<string, WorkbookEmployee & { seen: Set<string> }>();
  const lastRow = Math.max(4, ...rows.keys());
  let hitCount = 0;
  let duplicateCount = 0;

  for (let index = 5; index <= lastRow; index++) {
    const row = rows.get(index);
    if (!row) continue;
    const { code, sourceName } = readEmployee(row, index, strings);
    const employee = employees.get(code) ?? { code, sourceName, punches: [], seen: new Set<string>() };
    if (employee.sourceName !== sourceName) {
      throw new Error(`O código na célula C${index} aparece com nomes diferentes. Revise o relatório.`);
    }
    employees.set(code, employee);

    for (const [column, cell] of rows.get(index + 1) ?? []) {
      const value = readCell(cell, strings);
      if (!value?.value.trim()) continue;
      const dates = dayColumns.get(column);
      if (!dates?.length) throw new Error(`A marcação em ${cell.address} não tem um dia válido dentro do período.`);
      if (dates.length > 1) throw new Error(`O dia de ${cell.address} aparece em dois meses do período. Exporte os meses separadamente.`);
      if (value.kind !== "text" || value.value.length > 4_096) {
        throw new Error(`Horário inválido em ${cell.address}. Use horários no formato HH:mm ou HH:mm:ss.`);
      }
      const [date] = dates;
      const times = value.value.split(/\r\n|\r|\n/).map((line) => line.trim()).filter(Boolean);
      for (const time of times) {
        if (!timePattern.test(time)) {
          throw new Error(`Horário inválido em ${cell.address}. Use horários no formato HH:mm ou HH:mm:ss.`);
        }
        if (++hitCount > maxRawPunches) throw new Error("O arquivo contém mais de 50.000 linhas de horário. Exporte um período menor.");
        const normalizedTime = time.length === 5 ? `${time}:00` : time;
        const key = `${date}T${normalizedTime}`;
        if (employee.seen.has(key)) {
          duplicateCount++;
          continue;
        }
        if (hitCount - duplicateCount > maxDistinctPunches) {
          throw new Error("O arquivo contém mais de 10.000 marcações distintas. Exporte um período menor.");
        }
        employee.seen.add(key);
        employee.punches.push({ date, time });
      }
    }
    index++;
  }

  if (employees.size === 0) throw new Error("Não encontrei colaboradores na aba Registros.");
  return {
    startDate: isoDate(period[0]),
    endDate: isoDate(period[period.length - 1]),
    employees: Array.from(employees.values(), ({ code, sourceName, punches }) => ({
      code,
      sourceName,
      punches: punches.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)),
    })),
    duplicateCount,
  };
}
