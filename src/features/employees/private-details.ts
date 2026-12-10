import { getShiftPeriod } from "@/features/shifts/validation";
import { employeePrivateFieldLimits, emptyPrivateDetails, pixKeyTypes, type EmployeePrivateDetails } from "./types";

const detailKeys = Object.keys(employeePrivateFieldLimits) as Array<keyof EmployeePrivateDetails>;
const brazilianStates = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cpfPattern = /^\d{11}$/;
const randomPixPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function unpackPrivateDetails(values: Record<string, string>): EmployeePrivateDetails {
  const result = { ...emptyPrivateDetails };
  for (const key of detailKeys) {
    if (typeof values[key] === "string") result[key] = values[key];
  }
  return result;
}

function isBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  const { today } = getShiftPeriod(undefined);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value <= today;
}

function normalizePixKey(type: string, value: string) {
  switch (type) {
    case "cpf": {
      const digits = value.replace(/[.-]/g, "");
      return cpfPattern.test(digits) ? digits : "";
    }
    case "cnpj": {
      const key = value.replace(/[./-]/g, "").toUpperCase();
      return /^[A-Z0-9]{12}[0-9]{2}$/.test(key) ? key : "";
    }
    case "telefone": {
      const number = value.replace(/[()\s-]/g, "");
      if (/^\+[1-9]\d{1,14}$/.test(number)) return number;
      if (/^\d{10,11}$/.test(number)) return `+55${number}`;
      return /^55\d{10,11}$/.test(number) ? `+${number}` : "";
    }
    case "email":
      return value.length <= 77 && emailPattern.test(value) ? value.toLowerCase() : "";
    case "aleatoria":
      return randomPixPattern.test(value) ? value.toLowerCase() : "";
    default:
      return "";
  }
}

export function validatePrivateDetails(value: unknown): { details: Record<string, string> } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "Confira os dados pessoais da ficha." };

  const input = value as Record<string, unknown>;
  const details: Record<string, string> = {};
  for (const key of detailKeys) {
    const field = input[key];
    if (typeof field !== "string" || field.trim().length > employeePrivateFieldLimits[key]) {
      return { error: "Confira o preenchimento dos campos da ficha completa." };
    }
    const text = field.trim();
    if (text) details[key] = text;
  }

  const { birthDate, cpf, email, phone, emergencyPhone, postalCode, state, pixKeyType, pixKey } = details;
  if (birthDate && !isBirthDate(birthDate)) return { error: "Informe uma data de nascimento válida." };
  if (cpf) {
    details.cpf = cpf.replace(/[.-]/g, "");
    if (!cpfPattern.test(details.cpf)) return { error: "Informe o CPF com 11 dígitos." };
  }
  if (email && !emailPattern.test(email)) return { error: "Confira o e-mail de contato." };
  for (const contact of [phone, emergencyPhone]) {
    if (contact && !/^\+?\d{8,15}$/.test(contact.replace(/[()\s-]/g, ""))) {
      return { error: "Confira os telefones informados." };
    }
  }
  if (postalCode) {
    if (!/^\d{5}-?\d{3}$/.test(postalCode)) return { error: "Informe o CEP com 8 dígitos." };
    details.postalCode = postalCode.replace("-", "");
  }
  if (state) {
    details.state = state.toUpperCase();
    if (!brazilianStates.has(details.state)) return { error: "Selecione uma UF válida." };
  }
  if (pixKeyType || pixKey) {
    if (!pixKeyType || !Object.hasOwn(pixKeyTypes, pixKeyType) || !pixKey) {
      return { error: "Preencha o tipo e o valor da chave Pix." };
    }
    const key = normalizePixKey(pixKeyType, pixKey);
    if (!key) return { error: "A chave Pix informada não corresponde ao tipo selecionado." };
    details.pixKey = key;
  }

  return { details };
}
