import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateHourBank } from "../src/features/hour-bank/calculation-v1.ts";
import { summarizeLedger } from "../src/features/hour-bank/ledger.ts";

const employeeId = "colaborador";

function shift(date, overrides = {}) {
  return { employeeId, date, startsAt: "09:00", endsAt: "18:00", breakStartsAt: "12:00", breakEndsAt: "13:00", ...overrides };
}

function punches(date, ...times) {
  return times.map((time) => ({ employeeId, date, time }));
}

function request(date, overrides = {}) {
  return {
    id: date,
    date,
    employeeId,
    type: "compensacao",
    minutes: 60,
    decidedAt: "2026-12-09T15:00:00Z",
    adjustment: null,
    ...overrides,
  };
}

function calculate(overrides) {
  return calculateHourBank({ month: "2026-12", today: "2026-12-10", shifts: [], punches: [], requests: [], ...overrides });
}

test("neutraliza dias escalados em férias aprovadas e separa batidas de férias para conferência", () => {
  const dayOff = "2026-12-02";
  const punched = "2026-12-03";
  const after = "2026-12-04";
  const { days, entries, issues } = calculate({
    vacations: [{ employeeId, startDate: dayOff, endDate: punched }],
    shifts: [shift(dayOff), shift(punched), shift(after)],
    requests: [request(dayOff, { minutes: 480 })],
    punches: punches(punched, "09:00", "12:00", "13:00", "18:00"),
  });
  assert.deepEqual(entries, []);
  assert.deepEqual(days.map(({ date, vacationApproved, expectedMinutes, compensatedMinutes }) =>
    [date, vacationApproved, expectedMinutes, compensatedMinutes],
  ), [[dayOff, true, 0, 0]]);
  assert.deepEqual(issues.map(({ date, code }) => [date, code]), [
    [after, "missing-punches"], [punched, "vacation-punches"],
  ]);
});

test("debita somente o déficit observado e discrimina a parte compensada uma vez", () => {
  const first = "2026-12-02";
  const second = "2026-12-03";
  const third = "2026-12-04";
  const duplicate = request(second, { minutes: 45 });
  const { days, entries, issues } = calculate({
    shifts: [shift(first), shift(second), shift(third)],
    punches: [
      ...punches(first, "08:30", "12:00", "13:00", "18:00"),
      ...punches(second, "09:00", "12:00", "13:00", "17:00"),
      ...punches(third, "09:00", "12:00", "13:00", "18:00"),
    ],
    requests: [request(first), duplicate, duplicate, request(third)],
  });

  assert.deepEqual(issues, []);
  assert.deepEqual(days.map(({ workedMinutes, expectedMinutes, compensatedMinutes }) =>
    [workedMinutes, expectedMinutes, compensatedMinutes]), [[480, 480, 0], [420, 480, 45], [510, 480, 0]]);
  assert.deepEqual(entries.map(({ date, minutes }) => [date, minutes]), [[second, -15], [second, -45], [first, 30]]);
});

test("compensação integral apura ausência aprovada e ausência parcial exige conferência", () => {
  const first = "2026-12-02";
  const second = "2026-12-03";
  const { days, entries, issues } = calculate({
    shifts: [shift(first), shift(second)],
    requests: [request(first, { minutes: 600 }), request(second, { minutes: 120 })],
  });

  assert.deepEqual(days.map(({ workedMinutes, approvedCompensationMinutes, compensatedMinutes }) =>
    [workedMinutes, approvedCompensationMinutes, compensatedMinutes]), [[0, 600, 480]]);
  assert.deepEqual(entries.map(({ date, minutes }) => [date, minutes]), [[first, -480]]);
  assert.deepEqual(issues.map(({ date, code }) => [date, code]), [[second, "missing-punches"]]);
});

test("mantém jornadas sem escala, com batidas incompletas ou ajuste antigo fora do saldo", () => {
  const first = "2026-12-02";
  const second = "2026-12-03";
  const third = "2026-12-04";
  const fourth = "2026-12-05";
  const { days, entries, issues } = calculate({
    shifts: [shift(first), shift(second), shift(third)],
    punches: [
      ...punches(first, "09:00", "12:00", "18:00"),
      ...punches(second, "09:00", "18:00"),
      ...punches(third, "09:00", "12:00", "13:00", "18:00"),
      ...punches(fourth, "09:00", "18:00"),
    ],
    requests: [request(third, { type: "ajuste-ponto", minutes: null })],
  });

  assert.deepEqual(days, []);
  assert.deepEqual(entries, []);
  assert.deepEqual(issues.map(({ code }) => code), ["missing-shift", "legacy-adjustment", "missing-break", "incomplete-punches"]);
});

test("reaplica os ajustes em ordem e preserva as batidas originais, inclusive quando o relógio já trouxe a nova", () => {
  const date = "2026-12-02";
  const recorded = punches(date, "09:00:10", "12:00", "13:00", "17:30", "18:30");
  const replace = request(date, {
    id: "replacement",
    type: "ajuste-ponto",
    minutes: null,
    decidedAt: "2026-12-09T15:00:00Z",
    adjustment: { kind: "substituir", originalTime: "17:30:00", newTime: "18:30:00" },
  });
  const remove = request(date, {
    id: "removal",
    type: "ajuste-ponto",
    minutes: null,
    decidedAt: "2026-12-09T15:01:00Z",
    adjustment: { kind: "remover", originalTime: "09:00:10", newTime: null },
  });
  const add = request(date, {
    id: "addition",
    type: "ajuste-ponto",
    minutes: null,
    decidedAt: "2026-12-09T15:02:00Z",
    adjustment: { kind: "adicionar", originalTime: null, newTime: "08:59:59" },
  });

  const result = calculate({ shifts: [shift(date)], punches: recorded, requests: [add, replace, remove] });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.days.map(({ adjusted, workedMinutes }) => [adjusted, workedMinutes]), [[true, 510]]);
  assert.deepEqual(result.entries.map(({ minutes }) => minutes), [30]);
  assert.deepEqual(recorded.map(({ time }) => time), ["09:00:10", "12:00", "13:00", "17:30", "18:30"]);
});

test("reproduz a ordem de ajustes registrados no mesmo milissegundo", () => {
  const date = "2026-12-02";
  const first = request(date, {
    id: "z-primeiro",
    type: "ajuste-ponto",
    decidedAt: "2026-12-09T15:00:00.123010+00:00",
    adjustment: { kind: "adicionar", originalTime: null, newTime: "18:00" },
  });
  const second = request(date, {
    id: "a-segundo",
    type: "ajuste-ponto",
    decidedAt: "2026-12-09T15:00:00.123011+00:00",
    adjustment: { kind: "substituir", originalTime: "18:00", newTime: "19:00" },
  });

  const result = calculate({
    shifts: [shift(date)],
    punches: punches(date, "09:00", "12:00", "13:00"),
    requests: [second, first],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.entries.map(({ minutes }) => minutes), [60]);
});

test("usa histórico confirmado no saldo anterior e exclui hoje e competências posteriores", () => {
  const earlier = "2026-11-30";
  const current = "2026-12-02";
  const today = "2026-12-10";
  const future = "2027-01-02";
  const { entries, issues } = calculate({
    shifts: [shift(earlier), shift(current), shift(today), shift(future)],
    punches: [...punches(earlier, "09:00", "12:00", "13:00", "19:00"), ...punches(current, "09:00", "12:00", "13:00", "17:30")],
  });
  const summary = summarizeLedger("2026-12", [{ id: employeeId, name: "Colaborador", openingMinutes: 0 }], entries);

  assert.deepEqual(issues, []);
  assert.deepEqual([summary.previous, summary.credits, summary.debits, summary.closing], [60, 0, -30, 30]);
  assert.deepEqual(summary.movements.map(({ date }) => date), [current]);
});
