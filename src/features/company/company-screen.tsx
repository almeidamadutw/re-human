"use client";

import { BriefcaseBusiness, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatAdmissionDate, formatWeeklyLoad } from "@/features/employees/types";
import layout from "@/features/portal/module-page.module.css";
import people from "@/features/portal/people.module.css";
import {
  formatCompanyCurrency,
  maxBenefitName,
  maxCommissionReference,
  maxCompanyBenefits,
  maxCompanyCents,
  salaryPeriods,
  type CancelCompanyCommissionInput,
  type CommissionEntry,
  type CompanyActionResult,
  type CompanyCommissionInput,
  type CompanyData,
  type CompanyEmployee,
  type CompanySettings,
  type CompanySettingsInput,
  type SalaryPeriod,
} from "./types";
import styles from "./company-screen.module.css";

type Action<Input> = (input: Input) => Promise<CompanyActionResult>;

type Props = {
  role: "rh" | "colaborador";
  employee: CompanyEmployee;
  period: string;
  data: CompanyData;
  error?: string;
  saveSettingsAction?: Action<CompanySettingsInput>;
  saveCommissionAction?: Action<CompanyCommissionInput>;
  cancelCommissionAction?: Action<CancelCompanyCommissionInput>;
};

const moneyInput = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const periodLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const eventDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function formatMoneyInput(amount: number | null | undefined) {
  return amount == null ? "" : moneyInput.format(amount / 100);
}

function readMoney(value: string): number | null | undefined {
  const input = value.trim();
  if (!input) return null;

  const amount = input.replace(/^R\$\s*/i, "");
  let normalized: string;
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(amount)) {
    normalized = amount.replaceAll(".", "").replace(",", ".");
  } else if (/^\d+(?:[,.]\d{1,2})?$/.test(amount)) {
    normalized = amount.replace(",", ".");
  } else {
    return undefined;
  }

  const [whole, fraction = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= maxCompanyCents ? cents : undefined;
}

function useSave<Input>(action: Action<Input>, complete: (message: string) => void) {
  const router = useRouter();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(input: Input) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await action(input);
      if (result.ok) {
        complete(result.message);
        router.refresh();
      } else {
        setError(result.message);
        if (result.refresh) router.refresh();
      }
    } catch {
      setError("Não foi possível concluir a operação. Tente novamente.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return { pending, error, setError, submit };
}

function EmployeeSummary({ employee }: { employee: CompanyEmployee }) {
  return (
    <section className={layout.panel} aria-labelledby="company-employee-heading">
      <div className={layout.emblem}><BriefcaseBusiness size={23} aria-hidden="true" /></div>
      <h2 id="company-employee-heading">Vínculo com a empresa</h2>
      <dl className={`${people.facts} ${people.selfFacts}`}>
        <div><dt>Nome completo</dt><dd>{employee.fullName}</dd></div>
        <div><dt>Unidade</dt><dd>{employee.unitName}</dd></div>
        {employee.jobTitle && <div><dt>Cargo</dt><dd>{employee.jobTitle}</dd></div>}
        {employee.department && <div><dt>Setor</dt><dd>{employee.department}</dd></div>}
        {employee.admissionDate && <div><dt>Admissão</dt><dd><time dateTime={employee.admissionDate}>{formatAdmissionDate(employee.admissionDate)}</time></dd></div>}
        {employee.employmentType && <div><dt>Vínculo</dt><dd>{employee.employmentType}</dd></div>}
        {employee.supervisorName && <div><dt>Gestor responsável</dt><dd>{employee.supervisorName}</dd></div>}
        {employee.weeklyMinutes !== null && <div><dt>Carga horária semanal</dt><dd>{formatWeeklyLoad(employee.weeklyMinutes)}</dd></div>}
        <div><dt>Situação cadastral</dt><dd><span className={people.status} data-active={employee.active}>{employee.active ? "Ativo" : "Inativo"}</span></dd></div>
      </dl>
    </section>
  );
}

type BenefitDraft = { id: number; name: string; amount: string };

function SettingsEditor({ settings, action, onClose, onSaved }: {
  settings: CompanySettings | null;
  action: Action<CompanySettingsInput>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const firstInput = useRef<HTMLInputElement>(null);
  const benefitId = useRef(settings?.benefits.length ?? 0);
  const [original, setOriginal] = useState(settings);
  const [salary, setSalary] = useState(formatMoneyInput(settings?.salaryCents));
  const [frequency, setFrequency] = useState<SalaryPeriod>(settings?.salaryPeriod ?? "mensal");
  const [transport, setTransport] = useState(formatMoneyInput(settings?.transportCents));
  const [benefits, setBenefits] = useState<BenefitDraft[]>(() => (settings?.benefits ?? []).map((benefit, id) => ({
    id, name: benefit.name, amount: formatMoneyInput(benefit.amountCents),
  })));
  const save = useSave(action, onSaved);
  const stale = original?.updatedAt !== settings?.updatedAt;

  useEffect(() => firstInput.current?.focus(), []);

  function updateBenefit(id: number, field: "name" | "amount", value: string) {
    setBenefits((items) => items.map((item) => item.id === id ? { ...item, [field]: value } : item));
  }

  function addBenefit() {
    if (benefits.length >= maxCompanyBenefits) return;
    const id = benefitId.current++;
    setBenefits((items) => [...items, { id, name: "", amount: "" }]);
  }

  function applyCurrentVersion() {
    if (salary === formatMoneyInput(original?.salaryCents)) setSalary(formatMoneyInput(settings?.salaryCents));
    if (frequency === (original?.salaryPeriod ?? "mensal")) setFrequency(settings?.salaryPeriod ?? "mensal");
    if (transport === formatMoneyInput(original?.transportCents)) setTransport(formatMoneyInput(settings?.transportCents));
    const oldBenefits = original?.benefits ?? [];
    const untouchedBenefits = benefits.length === oldBenefits.length && benefits.every((benefit, index) =>
      benefit.name === oldBenefits[index].name && benefit.amount === formatMoneyInput(oldBenefits[index].amountCents),
    );
    if (untouchedBenefits) {
      setBenefits((settings?.benefits ?? []).map((benefit) => ({
        id: benefitId.current++, name: benefit.name, amount: formatMoneyInput(benefit.amountCents),
      })));
    }
    setOriginal(settings);
    save.setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stale || save.pending) return;
    const salaryCents = readMoney(salary);
    const transportCents = readMoney(transport);
    if (salaryCents === undefined || transportCents === undefined) {
      save.setError("Informe valores válidos em reais, como 1.234,56.");
      return;
    }

    const savedBenefits = [];
    for (const benefit of benefits) {
      const name = benefit.name.trim();
      const amountCents = readMoney(benefit.amount);
      if (!name || amountCents === undefined) {
        save.setError("Confira o nome e o valor mensal de cada benefício.");
        return;
      }
      savedBenefits.push({ name, amountCents });
    }

    void save.submit({
      salaryCents,
      salaryPeriod: salaryCents === null ? null : frequency,
      transportCents,
      benefits: savedBenefits,
      updatedAt: original?.updatedAt ?? null,
    });
  }

  return (
    <form className={styles.editor} onSubmit={submit}>
      <fieldset disabled={save.pending} className={styles.editorFields}>
        <div className={styles.fields}>
          <label className={styles.field}>
            Remuneração base
            <input ref={firstInput} name="salary" inputMode="decimal" maxLength={24} placeholder="0,00" value={salary} onChange={(event) => setSalary(event.target.value)} />
          </label>
          <label className={styles.field}>
            Periodicidade
            <select name="salaryPeriod" value={frequency} onChange={(event) => setFrequency(event.target.value as SalaryPeriod)}>
              {Object.entries(salaryPeriods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            Vale-transporte mensal
            <input name="transport" inputMode="decimal" maxLength={24} placeholder="0,00" value={transport} onChange={(event) => setTransport(event.target.value)} />
          </label>
        </div>
        <div className={styles.benefitEditor}>
          <div className={styles.heading}>
            <h3>Benefícios mensais</h3>
            <button type="button" className={styles.secondary} disabled={benefits.length >= maxCompanyBenefits} onClick={addBenefit}>
              <Plus size={16} aria-hidden="true" /> Adicionar benefício
            </button>
          </div>
          {benefits.map((benefit) => (
            <fieldset key={benefit.id} className={styles.benefitFields} aria-label={benefit.name || "Benefício"}>
              <label className={styles.field}>
                Nome do benefício
                <input name="benefitName" maxLength={maxBenefitName} value={benefit.name} required onChange={(event) => updateBenefit(benefit.id, "name", event.target.value)} />
              </label>
              <label className={styles.field}>
                Valor mensal (opcional)
                <input name="benefitAmount" inputMode="decimal" maxLength={24} placeholder="0,00" value={benefit.amount} onChange={(event) => updateBenefit(benefit.id, "amount", event.target.value)} />
              </label>
              <button type="button" className={styles.secondary} onClick={() => setBenefits((items) => items.filter((item) => item.id !== benefit.id))}>
                <Trash2 size={16} aria-hidden="true" /> Remover benefício
              </button>
            </fieldset>
          ))}
        </div>
      </fieldset>
      {save.error && <p className={styles.error} role="alert">{save.error}</p>}
      {stale && (
        <div className={styles.conflict}>
          <p>Os valores foram atualizados durante a edição. Confira os valores atuais acima.</p>
          <button type="button" className={styles.secondary} disabled={save.pending} onClick={applyCurrentVersion}>Manter minhas alterações</button>
        </div>
      )}
      <div className={styles.actions}>
        <button className={styles.primary} type="submit" disabled={save.pending || stale}>
          {save.pending ? "Salvando…" : "Salvar remuneração e benefícios"}
        </button>
        <button className={styles.secondary} type="button" disabled={save.pending} onClick={onClose}>Voltar</button>
      </div>
    </form>
  );
}

function CompanySettingsSection({ settings, action }: { settings: CompanySettings | null; action?: Action<CompanySettingsInput> }) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");

  function open() {
    setMessage("");
    setEditing(true);
  }

  return (
    <section className={layout.panel} aria-labelledby={id}>
      <div className={styles.heading}>
        <h2 id={id}>Remuneração e benefícios</h2>
        {action && !editing && (
          <button type="button" className={styles.secondary} onClick={open}>
            <Pencil size={16} aria-hidden="true" /> Editar remuneração e benefícios
          </button>
        )}
      </div>
      {settings ? (
        <>
          <dl className={`${people.facts} ${people.selfFacts}`}>
            <div><dt>Remuneração base</dt><dd>{settings.salaryCents === null ? "A preencher" : formatCompanyCurrency(settings.salaryCents)}</dd></div>
            <div><dt>Periodicidade</dt><dd>{settings.salaryPeriod ? salaryPeriods[settings.salaryPeriod] : "A preencher"}</dd></div>
            <div><dt>Vale-transporte mensal</dt><dd>{settings.transportCents === null ? "A preencher" : formatCompanyCurrency(settings.transportCents)}</dd></div>
          </dl>
          {settings.benefits.length > 0 && (
            <div className={styles.savedBenefits}>
              <h3>Benefícios mensais</h3>
              <ul className={styles.benefitList}>
                {settings.benefits.map((benefit, index) => (
                  <li key={index}>
                    <span>{benefit.name}</span>
                    {benefit.amountCents !== null && <strong>{formatCompanyCurrency(benefit.amountCents)}</strong>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : <p className={people.empty}>Dados de remuneração e benefícios a preencher.</p>}
      {editing && action && <SettingsEditor settings={settings} action={action} onClose={() => setEditing(false)} onSaved={(message) => {
        setEditing(false);
        setMessage(message);
      }} />}
      <div role="status" className={styles.feedback}>{message}</div>
    </section>
  );
}

function CommissionEditor({ entry, current, action, onClose, onSaved }: {
  entry: CommissionEntry | null;
  current?: CommissionEntry;
  action: Action<CompanyCommissionInput>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const firstInput = useRef<HTMLInputElement>(null);
  const newId = useRef<string | null>(null);
  const [original, setOriginal] = useState(entry);
  const [amount, setAmount] = useState(formatMoneyInput(entry?.amountCents));
  const [reference, setReference] = useState(entry?.reference ?? "");
  const save = useSave(action, onSaved);
  const unavailable = Boolean(original && (!current || current.cancelledAt));
  const stale = Boolean(original && current && original.updatedAt !== current.updatedAt);

  useEffect(() => firstInput.current?.focus(), []);

  function applyCurrentVersion() {
    if (!current || !original) return;
    if (amount === formatMoneyInput(original.amountCents)) setAmount(formatMoneyInput(current.amountCents));
    if (reference === (original.reference ?? "")) setReference(current.reference ?? "");
    setOriginal(current);
    save.setError("");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.pending || unavailable || stale) return;
    const amountCents = readMoney(amount);
    if (amountCents == null || amountCents <= 0) {
      save.setError("Informe um valor de comissão maior que zero.");
      return;
    }

    const id = original?.id ?? (newId.current ??= window.crypto.randomUUID());
    void save.submit({ id, amountCents, reference: reference.trim(), updatedAt: original?.updatedAt ?? null });
  }

  return (
    <form className={styles.editor} onSubmit={submit} aria-label={entry ? "Editar comissão" : "Nova comissão"}>
      <fieldset disabled={save.pending} className={styles.editorFields}>
        <div className={styles.fields}>
          <label className={styles.field}>
            Valor da comissão
            <input ref={firstInput} name="amount" inputMode="decimal" maxLength={24} placeholder="0,00" required value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
          <label className={styles.field}>
            Referência ou meta
            <input name="reference" maxLength={maxCommissionReference} value={reference} onChange={(event) => setReference(event.target.value)} />
          </label>
        </div>
      </fieldset>
      {save.error && <p className={styles.error} role="alert">{save.error}</p>}
      {unavailable && <p className={styles.error} role="alert">Este lançamento está indisponível para edição.</p>}
      {stale && !unavailable && (
        <div className={styles.conflict}>
          <p>O lançamento mudou desde que você abriu a edição. Confira os dados na lista.</p>
          <button type="button" className={styles.secondary} disabled={save.pending} onClick={applyCurrentVersion}>Manter minhas alterações</button>
        </div>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={save.pending || stale || unavailable}>{save.pending ? "Salvando…" : "Salvar comissão"}</button>
        <button type="button" className={styles.secondary} disabled={save.pending} onClick={onClose}>Voltar</button>
      </div>
    </form>
  );
}

function ConfirmCancellation({ entry, current, action, onClose, onSaved }: {
  entry: CommissionEntry;
  current: CommissionEntry;
  action: Action<CancelCompanyCommissionInput>;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const cancel = useSave(action, onSaved);
  const stale = entry.updatedAt !== current.updatedAt;
  const back = useRef<HTMLButtonElement>(null);

  useEffect(() => back.current?.focus(), []);

  return (
    <div className={styles.confirm}>
      <p>{stale ? "Este lançamento mudou. Abra a confirmação novamente para conferir o valor atualizado." : "Cancelar este lançamento de comissão?"}</p>
      {cancel.error && <p className={styles.error} role="alert">{cancel.error}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.danger} disabled={cancel.pending || stale} onClick={() => void cancel.submit({ id: entry.id, updatedAt: entry.updatedAt })}>
          {cancel.pending ? "Cancelando…" : "Confirmar cancelamento"}
        </button>
        <button ref={back} type="button" className={styles.secondary} disabled={cancel.pending} onClick={onClose}>Voltar</button>
      </div>
    </div>
  );
}

function CommissionsSection({ period, entries, saveAction, cancelAction }: {
  period: string;
  entries: CommissionEntry[];
  saveAction?: Action<CompanyCommissionInput>;
  cancelAction?: Action<CancelCompanyCommissionInput>;
}) {
  const id = useId();
  const [editor, setEditor] = useState<{ entry: CommissionEntry | null } | null>(null);
  const [cancellation, setCancellation] = useState<CommissionEntry | null>(null);
  const [message, setMessage] = useState("");
  const confirming = entries.some((entry) => entry.id === cancellation?.id && !entry.cancelledAt);
  const editingCurrent = editor?.entry ? entries.find((entry) => entry.id === editor.entry?.id) : undefined;
  const total = entries.reduce((sum, entry) => entry.cancelledAt ? sum : sum + entry.amountCents, 0);

  function openEditor(entry: CommissionEntry | null) {
    setCancellation(null);
    setMessage("");
    setEditor({ entry });
  }

  function closeWithMessage(message: string) {
    setEditor(null);
    setCancellation(null);
    setMessage(message);
  }

  return (
    <section className={layout.panel} aria-labelledby={id}>
      <div className={styles.heading}>
        <div><h2 id={id}>Comissões</h2><p>{periodLabel.format(new Date(`${period}-01T12:00:00Z`))}</p></div>
        {saveAction && <button type="button" className={styles.primary} disabled={Boolean(editor) || confirming} onClick={() => openEditor(null)}>
          <Plus size={17} aria-hidden="true" /> Novo lançamento
        </button>}
      </div>
      <form method="get" className={styles.filters} aria-label="Filtrar comissões por competência">
        <label className={styles.field}>
          Competência
          <input type="month" name="mes" defaultValue={period} min="2000-01" max="2099-12" required />
        </label>
        <button type="submit" className={styles.secondary}>Exibir mês</button>
      </form>
      <dl className={styles.total}>
        <div><dt>Total de comissões</dt><dd>{formatCompanyCurrency(total)}</dd></div>
      </dl>
      {editor && saveAction && (
        <CommissionEditor entry={editor.entry} current={editingCurrent} action={saveAction} onClose={() => setEditor(null)} onSaved={closeWithMessage} />
      )}
      <div role="status" className={styles.feedback}>{message}</div>
      {entries.length === 0 ? <p className={people.empty}>Nenhuma comissão registrada nesta competência.</p> : (
        <ul className={styles.commissions}>
          {entries.map((entry) => (
            <li key={entry.id} className={styles.commission}>
              <div className={styles.heading}>
                <div className={styles.commissionText}>
                  <h3>{entry.reference || "Comissão"}</h3>
                  {entry.cancelledAt ? (
                    <p>Cancelado em <time dateTime={entry.cancelledAt}>{eventDate.format(new Date(entry.cancelledAt))}</time></p>
                  ) : <p>Atualizado em <time dateTime={entry.updatedAt}>{eventDate.format(new Date(entry.updatedAt))}</time></p>}
                </div>
                <div className={styles.commissionValue}>
                  <strong>{formatCompanyCurrency(entry.amountCents)}</strong>
                  {entry.cancelledAt && <span className={styles.cancelled}>Cancelado</span>}
                </div>
              </div>
              {!entry.cancelledAt && (saveAction || cancelAction) && (
                <div className={styles.actions}>
                  {saveAction && <button type="button" className={styles.secondary} disabled={Boolean(editor) || confirming} onClick={() => openEditor(entry)}>Editar comissão</button>}
                  {cancelAction && <button type="button" className={styles.secondary} disabled={Boolean(editor) || confirming} onClick={() => { setMessage(""); setCancellation(entry); }}>Cancelar comissão</button>}
                </div>
              )}
              {!entry.cancelledAt && cancellation?.id === entry.id && cancelAction && (
                <ConfirmCancellation entry={cancellation} current={entry} action={cancelAction} onClose={() => setCancellation(null)} onSaved={closeWithMessage} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CompanyScreen({ role, employee, period, data, error, saveSettingsAction, saveCommissionAction, cancelCommissionAction }: Props) {
  const isRH = role === "rh";

  return (
    <>
      <EmployeeSummary employee={employee} />
      {error ? <p className={styles.error} role="alert">{error}</p> : (
        <>
          <CompanySettingsSection key={employee.id} settings={data.settings} action={isRH ? saveSettingsAction : undefined} />
          <CommissionsSection
            key={`${employee.id}:${period}`}
            period={period}
            entries={data.commissions}
            saveAction={isRH ? saveCommissionAction : undefined}
            cancelAction={isRH ? cancelCommissionAction : undefined}
          />
        </>
      )}
    </>
  );
}
