import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateVacationBalance, vacationMonthDays } from "../src/features/vacations/planning.ts";

const balance = { employeeId: "funcionario", referenceDate: "2026-11-30", periodEnd: "2026-12-31", openingDays: 30 };
const entry = (startDate, endDate, status = "aprovada", employeeId = balance.employeeId) => ({ startDate, endDate, status, employeeId });

test("conta apenas férias aprovadas da pessoa dentro da referência e une dias sobrepostos", () => {
  const entries = [
    entry("2026-11-27", "2026-12-01"),
    entry("2026-12-01", "2026-12-05"),
    entry("2026-12-29", "2027-01-03"),
    entry("2026-12-11", "2026-12-12", "pendente"),
    entry("2026-12-13", "2026-12-14", "cancelada"),
    entry("2026-12-15", "2026-12-16", "recusada"),
    entry("2026-12-17", "2026-12-18", "aprovada", "colega"),
  ];

  assert.deepEqual(calculateVacationBalance(balance, entries, "2026-12-03"), {
    usedDays: 4, scheduledDays: 5, availableDays: 21,
  });
  assert.deepEqual(calculateVacationBalance(balance, entries, "2027-01-04"), {
    usedDays: 9, scheduledDays: 0, availableDays: 21,
  });
});

test("evidencia saldo negativo e permite referência sem data final", () => {
  assert.deepEqual(calculateVacationBalance({ ...balance, periodEnd: null, openingDays: 1 }, [
    entry("2026-12-31", "2027-01-01"),
  ], "2026-12-31"), { usedDays: 1, scheduledDays: 1, availableDays: -1 });
});

test("planejamento monta o mês civil em UTC e começa a semana na segunda", () => {
  const leapMonth = vacationMonthDays("2028-02");
  assert.equal(leapMonth.offset, 1);
  assert.equal(leapMonth.days[28], "2028-02-29");
  assert.deepEqual(vacationMonthDays("2028-13"), { offset: 0, days: [] });
});
