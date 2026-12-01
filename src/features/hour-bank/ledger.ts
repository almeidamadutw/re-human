export type LedgerEntry = {
  employeeId: string;
  date: string;
  label: string;
  minutes: number;
};

export type LedgerMember = {
  id: string;
  name: string;
  openingMinutes: number;
};

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long", year: "numeric", timeZone: "UTC",
});

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC",
});

export function monthLabel(month: string) {
  return monthFormatter.format(new Date(`${month}-01T12:00:00Z`));
}

export function dateLabel(date: string) {
  return dateFormatter.format(new Date(`${date}T12:00:00Z`));
}

export function formatMinutes(minutes: number) {
  const absolute = Math.abs(minutes);
  const sign = minutes < 0 ? "−" : minutes > 0 ? "+" : "";
  const hours = Math.floor(absolute / 60);
  const remainder = String(absolute % 60).padStart(2, "0");
  return `${sign}${hours} h ${remainder} min`;
}

export function summarizeLedger(month: string, members: LedgerMember[], entries: LedgerEntry[]) {
  const memberIds = new Set(members.map((member) => member.id));
  let previous = members.reduce((total, member) => total + member.openingMinutes, 0);
  let credits = 0;
  let debits = 0;
  const movements: LedgerEntry[] = [];

  for (const entry of entries) {
    if (!memberIds.has(entry.employeeId)) continue;
    const entryMonth = entry.date.slice(0, 7);

    if (entryMonth < month) previous += entry.minutes;
    if (entryMonth === month) {
      movements.push(entry);
      if (entry.minutes > 0) credits += entry.minutes;
      else debits += entry.minutes;
    }
  }

  movements.sort((first, second) => second.date.localeCompare(first.date));

  return { previous, credits, debits, closing: previous + credits + debits, movements };
}
