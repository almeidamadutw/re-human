"use client";

import { useState } from "react";
import { DocumentScreen } from "@/features/documents/document-screen";
import type { DocumentEntry } from "@/features/documents/types";
import { OccurrenceScreen } from "@/features/occurrences/occurrence-screen";
import type { OccurrenceEntry } from "@/features/occurrences/types";
import { VacationScreen } from "@/features/vacations/vacation-screen";
import type { VacationBalanceEntry, VacationEntry } from "@/features/vacations/types";
import type { Role } from "@/features/dashboard/modules";
import { demoStaff, getDemoProfile } from "./demo";

const employees = demoStaff.filter(person => person.role === "colaborador" && person.active).map(({ id, fullName }) => ({ id, name: fullName }));
const person = getDemoProfile("colaborador");
const hr = getDemoProfile("rh");
const employeeName = (id: string) => employees.find(row => row.id === id)?.name ?? person.fullName;
const done = { ok: true, message: "Simulação concluída. As alterações ficam nesta tela." };
type Props = { role: Role; today: string };

// All state stays in this simulation. No server actions, document fetches
// or links to the operational area are passed into the screens.
export function DemoVacations({ role, today }: Props) {
  const [balances, setBalances] = useState<VacationBalanceEntry[]>([]);
  const actor = getDemoProfile(role).fullName;
  const [entries, setEntries] = useState<VacationEntry[]>([{
    id: "periodo", employeeId: person.id, employeeName: person.fullName, startDate: today, endDate: today,
    status: "pendente", note: null, createdAt: today + "T12:00:00Z", createdByName: person.fullName,
    decidedAt: null, decidedByName: null, decisionNote: null,
    cancelledAt: null, cancelledByName: null, cancellationNote: null,
  }]);

  return <VacationScreen preview role={role} employees={employees} entries={entries} balances={balances} today={today}
    ownRecordId={role === "colaborador" ? person.id : undefined}
    onSaveBalance={role === "rh" ? async input => {
      const row = { ...input, updatedAt: new Date().toISOString(), updatedByName: actor };
      setBalances(current => [row, ...current.filter(item => item.employeeId !== input.employeeId)]);
      return done;
    } : undefined}
    onCreate={async input => {
      const row: VacationEntry = {
        ...input, employeeName: employeeName(input.employeeId), status: role === "rh" ? "aprovada" : "pendente",
        createdAt: new Date().toISOString(), createdByName: actor,
        decidedAt: null, decidedByName: null, decisionNote: null,
        cancelledAt: null, cancelledByName: null, cancellationNote: null,
      };
      setEntries(current => [row, ...current]);
      return done;
    }}
    onUpdate={async ({ id, status, note }) => {
      const now = new Date().toISOString();
      const change = status === "cancelada"
        ? { cancelledAt: now, cancelledByName: actor, cancellationNote: note }
        : { decidedAt: now, decidedByName: actor, decisionNote: note };
      setEntries(current => current.map(row => row.id === id ? { ...row, status, ...change } : row));
      return done;
    }} />;
}

export function DemoOccurrences({ role, today }: Props) {
  const initial: OccurrenceEntry = {
    id: "ocorrencia", employeeId: person.id, employeeName: person.fullName,
    type: "outro", date: today, minutes: null, note: "Registro de teste",
    status: "aguardando_justificativa", createdAt: today + "T12:00:00Z", createdByName: hr.fullName,
    justification: null, submittedAt: null, submittedByName: null,
    decidedAt: null, decidedByName: null, decisionNote: null,
    cancelledAt: null, cancelledByName: null, cancellationNote: null, cancelledFromStatus: null,
  };
  const [entries, setEntries] = useState([initial]);
  const actor = getDemoProfile(role).fullName;

  return <OccurrenceScreen preview role={role} entries={entries} employees={employees}
    onCreate={role === "rh" ? async input => {
      const row = { ...initial, ...input, employeeName: employeeName(input.employeeId), createdAt: new Date().toISOString() };
      setEntries(current => [row, ...current]);
      return done;
    } : undefined}
    onUpdate={async ({ id, status, expectedStatus, note }) => {
      const now = new Date().toISOString();
      const change = status === "cancelada"
        ? { cancelledAt: now, cancelledByName: actor, cancellationNote: note, cancelledFromStatus: expectedStatus }
        : status === "em_analise"
          ? { submittedAt: now, submittedByName: actor, justification: note }
          : { decidedAt: now, decidedByName: actor, decisionNote: note };
      setEntries(current => current.map(row => row.id === id ? { ...row, ...change, status } : row));
      return done;
    }} />;
}

export function DemoDocuments({ role, today }: Props) {
  const [entries, setEntries] = useState<DocumentEntry[]>([{
    id: "documento", employeeId: person.id, employeeName: person.fullName,
    title: "Termo de exemplo", category: "termo", fileName: "Exemplo.pdf", mimeType: "application/pdf",
    sizeBytes: 4096, createdByName: hr.fullName, availableAt: today + "T12:00:00Z",
  }]);
  return <DocumentScreen preview role={role} entries={entries} employees={employees}
    onPrepare={role === "rh" ? async input => {
      const row = { ...input, employeeName: employeeName(input.employeeId), createdByName: hr.fullName,
        availableAt: new Date().toISOString() };
      setEntries(current => [row, ...current]);
      return { ok: true, ready: true };
    } : undefined}
    onFinalize={async () => done} />;
}
