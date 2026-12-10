"use client";

import { FileText } from "lucide-react";
import { useRef, useState } from "react";
import people from "@/features/portal/people.module.css";
import {
  employeePrivateFieldLimits,
  formatAdmissionDate,
  pixKeyTypes,
  type EmployeeDetailsResult,
  type EmployeePrivateDetails,
} from "./types";
import styles from "./employee-directory.module.css";

type DetailField = { key: keyof EmployeePrivateDetails; label: string; type?: "date" | "email" | "tel"; numeric?: boolean };
type DetailGroup = { title: string; fields: DetailField[] };

const groups: DetailGroup[] = [
  {
    title: "Dados pessoais",
    fields: [
      { key: "socialName", label: "Nome social" },
      { key: "birthDate", label: "Data de nascimento", type: "date" },
      { key: "cpf", label: "CPF", numeric: true },
      { key: "rg", label: "RG" },
      { key: "phone", label: "Telefone", type: "tel" },
      { key: "email", label: "E-mail", type: "email" },
    ],
  },
  {
    title: "Endereço",
    fields: [
      { key: "postalCode", label: "CEP", numeric: true },
      { key: "street", label: "Logradouro" },
      { key: "addressNumber", label: "Número" },
      { key: "complement", label: "Complemento" },
      { key: "neighborhood", label: "Bairro" },
      { key: "city", label: "Cidade" },
      { key: "state", label: "UF" },
    ],
  },
  {
    title: "Contato de emergência",
    fields: [
      { key: "emergencyName", label: "Nome do contato" },
      { key: "emergencyPhone", label: "Telefone de emergência", type: "tel" },
      { key: "emergencyRelationship", label: "Parentesco ou relação" },
    ],
  },
  {
    title: "Pagamento",
    fields: [
      { key: "pixKeyType", label: "Tipo de chave Pix" },
      { key: "pixKey", label: "Chave Pix" },
      { key: "pixHolder", label: "Titular da chave Pix" },
    ],
  },
];

const pixOptions = Object.entries(pixKeyTypes);

export function EmployeePrivateFields({ values, disabled, onChange }: {
  values: EmployeePrivateDetails;
  disabled: boolean;
  onChange: (key: keyof EmployeePrivateDetails, value: string) => void;
}) {
  return groups.map(({ title, fields }) => (
    <fieldset key={title} className={`${styles.editorFields} ${styles.editorGroup}`} disabled={disabled}>
      <legend>{title}</legend>
      {fields.map(({ key, label, type, numeric }) => (
        <label key={key} className={people.field}>
          {label}
          {key === "pixKeyType" ? (
            <select aria-label={label} name={key} value={values[key]} onChange={(event) => onChange(key, event.target.value)}>
              <option value="">Selecione o tipo</option>
              {pixOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          ) : (
            <input
              className={styles.input}
              type={type ?? "text"}
              inputMode={numeric ? "numeric" : undefined}
              name={key}
              maxLength={employeePrivateFieldLimits[key]}
              min={type === "date" ? "1900-01-01" : undefined}
              max={type === "date" ? "2099-12-31" : undefined}
              spellCheck={false}
              value={values[key]}
              onChange={(event) => onChange(key, key === "state" ? event.target.value.toUpperCase() : event.target.value)}
            />
          )}
        </label>
      ))}
    </fieldset>
  ));
}

function readFieldValue(key: keyof EmployeePrivateDetails, value: string) {
  if (key === "birthDate") return formatAdmissionDate(value);
  if (key === "pixKeyType") return pixOptions.find(([code]) => code === value)?.[1] ?? value;
  return value;
}

function LoadedProfile({ details }: { details: EmployeePrivateDetails }) {
  const [showPix, setShowPix] = useState(false);
  const pixMask = details.pixKey.length > 8 ? `•••••• ${details.pixKey.slice(-4)}` : "••••••";

  return (
    <div className={styles.privateRead}>
      {groups.map(({ title, fields }) => {
        const filled = fields.filter(({ key }) => details[key]);
        return (
          <section key={title}>
            <h4>{title}</h4>
            {filled.length > 0 ? (
              <dl className={people.facts}>
                {filled.map(({ key, label }) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      {key === "pixKey" && !showPix ? pixMask : readFieldValue(key, details[key])}
                      {key === "pixKey" && (
                        <button type="button" className={styles.revealPix} onClick={() => setShowPix(!showPix)}>
                          {showPix ? "Ocultar chave Pix" : "Mostrar chave Pix"}
                        </button>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : <p>A preencher</p>}
          </section>
        );
      })}
    </div>
  );
}

export function EmployeePrivateProfile({ id, onLoadDetails }: {
  id: string;
  onLoadDetails: (id: string) => Promise<EmployeeDetailsResult>;
}) {
  const opening = useRef(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EmployeeDetailsResult | null>(null);

  async function toggle() {
    if (opening.current) return;
    if (result?.ok) {
      setResult(null);
      return;
    }
    opening.current = true;
    setLoading(true);
    setResult(null);
    try {
      setResult(await onLoadDetails(id));
    } catch {
      setResult({ ok: false, message: "Não foi possível carregar a ficha. Tente novamente." });
    } finally {
      opening.current = false;
      setLoading(false);
    }
  }

  return (
    <div className={styles.privateProfile}>
      <button type="button" className={styles.secondary} disabled={loading} aria-expanded={result?.ok === true} onClick={toggle}>
        <FileText aria-hidden="true" size={16} />
        {loading ? "Carregando ficha…" : result?.ok ? "Ocultar ficha completa" : "Ver ficha completa"}
      </button>
      {result?.ok && <LoadedProfile details={result.details} />}
      {result?.ok === false && <p className={styles.error} role="alert">{result.message}</p>}
    </div>
  );
}
