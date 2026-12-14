import type { RecurringShiftCounts, ShiftTemplateDay, ShiftTemplateRow } from "@/lib/auth/schedule-clock-database";

export type RecurringDay = ShiftTemplateDay;

export type ShiftTemplate = {
  id: string;
  name: string;
  days: RecurringDay[];
  updatedAt: string;
};

export type TemplateDraft = Omit<ShiftTemplate, "updatedAt"> & { updatedAt: string | null };

export type RecurringBatch = {
  templateId: string;
  updatedAt: string;
  employeeIds: string[];
  startsOn: string;
  endsOn: string;
  excludedDates: string[];
};

export type RecurringCounts = RecurringShiftCounts;

export function toShiftTemplate(row: Pick<ShiftTemplateRow, "id" | "name" | "days" | "updated_at">): ShiftTemplate {
  return { id: row.id, name: row.name, days: row.days, updatedAt: row.updated_at };
}
