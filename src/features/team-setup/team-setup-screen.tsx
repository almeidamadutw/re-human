"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { dateLabel } from "@/features/hour-bank/ledger";
import panel from "@/features/portal/module-page.module.css";
import { setupBatchLimit, validateNewNames, validSetupBatch, type SetupBatch, type SetupChange, type SetupResult, type TeamPerson } from "./types";
import styles from "./team-setup.module.css";

type Props = {
  unitName: string; month: string; people: TeamPerson[]; error?: string; preview?: boolean;
  onConfirm?: (batch: SetupBatch) => Promise<SetupResult>;
};

function newRecord(source: "profile" | "new", name: string, profileId: string | null): SetupChange {
  return { source, name: name.trim(), recordId: crypto.randomUUID(), profileId, openingDays: null };
}

function personKey(person: TeamPerson) {
  return person.recordId ? "record-" + person.recordId : "profile-" + person.profileId;
}

function demoAfterSave(people: TeamPerson[], batch: SetupBatch) {
  const next = [...people];
  for (const change of batch.changes) {
    const index = next.findIndex(person => person.recordId === change.recordId || (change.profileId !== null && person.profileId === change.profileId));
    const person = next[index] ?? { name: change.name, profileId: null, profileActive: false, department: null, needsLinkReview: false, shiftDays: 0 };
    next[index < 0 ? next.length : index] = {
      ...person, recordId: change.recordId, openingDays: change.openingDays,
      referenceDate: change.openingDays === null ? null : batch.referenceDate,
    };
  }
  return next.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function TeamSetupScreen({ unitName, month, people, error, preview = false, onConfirm }: Props) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [demoPeople, setDemoPeople] = useState<TeamPerson[]>();
  const members = demoPeople ?? people;
  const [names, setNames] = useState("");
  const [newPeople, setNewPeople] = useState<SetupChange[]>([]);
  const [profiles, setProfiles] = useState<Record<string, SetupChange>>({});
  const [balances, setBalances] = useState<Record<string, string>>({});
  const [referenceDate, setReferenceDate] = useState("");
  const [review, setReview] = useState<SetupBatch | null>(null);
  const [feedback, setFeedback] = useState("");
  const [problem, setProblem] = useState("");
  const pending = !ready || saving || refreshing;
  useEffect(() => setReady(true), []);

  const withRecord = members.filter(person => person.recordId);
  const missingBalance = withRecord.filter(person => person.openingDays === null).length;
  const missingShifts = members.filter(person => person.profileActive && person.shiftDays === 0).length;
  const base = preview ? "/demo" : "/painel";

  function includeNames() {
    const rows = names.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!rows.length) return;
    const validation = validateNewNames(rows, [...members, ...newPeople].map(person => person.name));
    if (validation || rows.length + newPeople.length > setupBatchLimit) {
      setProblem(validation ?? `Inclua até ${setupBatchLimit} pessoas por vez.`); return;
    }
    setNewPeople([...newPeople, ...rows.map(name => newRecord("new", name, null))]);
    setNames(""); setProblem(""); setFeedback("");
  }

  function toggleProfile(person: TeamPerson, checked: boolean) {
    if (!person.profileId) return;
    const id = person.profileId;
    if (checked) {
      const change = newRecord("profile", person.name, id);
      setProfiles(current => ({ ...current, [id]: change }));
    } else {
      setProfiles(current => {
        const next = { ...current }; delete next[id]; return next;
      });
      setBalances(current => ({ ...current, [personKey(person)]: "" }));
    }
  }

  function balanceInput(key: string, name: string, disabled = false) {
    return <label className={styles.field}>Saldo inicial (dias)
      <input aria-label={`Saldo inicial de férias de ${name}`} type="number" inputMode="numeric" min="0" max="366" step="1"
        value={balances[key] ?? ""} placeholder="A informar" disabled={disabled} onChange={e => setBalances({ ...balances, [key]: e.target.value })} />
    </label>;
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(""); setFeedback("");
    if (names.trim()) { setProblem("Inclua os nomes digitados na lista antes de revisar."); return; }
    const changes: SetupChange[] = [];
    for (const person of members) {
      const value = balances[personKey(person)] ?? "";
      const openingDays = person.openingDays === null && value !== "" ? Number(value) : null;
      if (person.recordId && openingDays !== null) {
        changes.push({ source: "record", recordId: person.recordId, profileId: null, name: person.name.trim(), openingDays });
      } else if (!person.recordId && person.profileId && profiles[person.profileId] && !person.needsLinkReview) {
        changes.push({ ...profiles[person.profileId], openingDays });
      }
    }
    for (const person of newPeople) {
      const value = balances[person.recordId] ?? "";
      changes.push({ ...person, openingDays: value === "" ? null : Number(value) });
    }
    if (!changes.length) { setProblem("Inclua um nome, selecione uma ficha para criar ou informe um saldo inicial."); return; }
    const hasBalances = changes.some(person => person.openingDays !== null);
    if (hasBalances && !referenceDate) { setProblem("Informe a data de referência dos saldos deste lote."); return; }
    const batch = { changes, referenceDate: hasBalances ? referenceDate : null };
    if (!validSetupBatch(batch)) { setProblem(`Confira os dados. Cada lote aceita até ${setupBatchLimit} pessoas e saldos inteiros de 0 a 366 dias.`); return; }
    setReview(batch);
  }

  async function confirm() {
    if (!review || submitting.current || (!preview && !onConfirm)) return;
    submitting.current = true; setSaving(true); setProblem("");
    try {
      let result: SetupResult;
      if (preview) {
        result = { ok: true, created: review.changes.filter(p => p.source !== "record").length,
          balances: review.changes.filter(p => p.openingDays !== null).length };
        setDemoPeople(demoAfterSave(members, review));
      } else {
        result = await onConfirm!(review);
      }
      if (!result.ok) {
        const row = result.row ? review.changes[result.row - 1] : undefined;
        setProblem((row ? row.name + " · " : "") + result.message);
        if (result.refresh) { setReview(null); startRefresh(() => router.refresh()); }
        return;
      }
      setNewPeople([]); setProfiles({}); setBalances({}); setReferenceDate(""); setReview(null);
      setFeedback(`${preview ? "Simulação concluída" : "Preparação confirmada"}. Fichas criadas: ${result.created}. Saldos lançados: ${result.balances}.`);
      if (!preview) startRefresh(() => router.refresh());
    } catch {
      setProblem("Não foi possível confirmar o resultado. Tente confirmar novamente usando esta mesma revisão.");
    } finally { submitting.current = false; setSaving(false); }
  }

  if (error) return <section className={panel.panel}><p role="alert">{error}</p></section>;
  return <>
    <section className={panel.panel} aria-labelledby="team-overview">
      <h2 id="team-overview">Equipe de {unitName}</h2>
      <form method="get" className={styles.period}>
        {preview && <input type="hidden" name="perfil" value="rh" />}
        <label className={styles.field}>Mês da escala<input type="month" name="mes" min="2000-01" max="2099-12" defaultValue={month} required /></label>
        <button className={styles.secondary} disabled={saving}>Consultar mês</button>
      </form>
      <dl className={styles.counts}>
        <div><dt>Fichas ativas</dt><dd>{withRecord.length}</dd></div>
        <div><dt>Fichas sem saldo inicial</dt><dd>{missingBalance}</dd></div>
        <div><dt>Acessos de colaborador sem turno no mês</dt><dd>{missingShifts}</dd></div>
      </dl>
    </section>

    <section className={panel.panel} aria-labelledby="team-intake">
      <h2 id="team-intake">{review ? "Revisar preparação" : "Cadastros e saldos iniciais"}</h2>
      {feedback && <p role="status" className={styles.success}>{feedback}</p>}
      {problem && <p role="alert" className={styles.error}>{problem}</p>}
      {review ? <div className={styles.review}>
        <p>{unitName}{review.referenceDate && <> · Saldos em {dateLabel(review.referenceDate)}</>}</p>
        <ul className={styles.rows}>{review.changes.map(row => <li key={row.recordId} className={styles.row}>
          <strong>{row.name}</strong>
          <span>{row.source === "new" ? "Criar ficha sem acesso vinculado" : row.source === "profile" ? "Criar ficha e vincular ao acesso selecionado" : "Manter ficha existente"}</span>
          {row.openingDays !== null && <span>Saldo inicial de {row.openingDays} dias</span>}
        </li>)}</ul>
        <div className={styles.buttons}>
          <button className={styles.primary} type="button" disabled={pending} onClick={confirm}>{saving ? "Confirmando…" : "Confirmar preparação"}</button>
          <button className={styles.secondary} type="button" disabled={pending} onClick={() => { setReview(null); setProblem(""); }}>Voltar e ajustar</button>
        </div>
      </div> : <form method="post" onSubmit={prepare}>
        <fieldset disabled={pending} className={styles.editor}>
          <legend className={styles.srOnly}>Preparar fichas e férias da unidade</legend>
          <label className={styles.field}>Nomes de novos colaboradores
            <textarea rows={3} maxLength={16200} value={names} onChange={e => setNames(e.target.value)} placeholder="Cole uma coluna da planilha, com um nome completo por linha." />
          </label>
          <button type="button" className={styles.secondary} disabled={!names.trim()} onClick={includeNames}>Incluir nomes na lista</button>
          {members.length === 0 && newPeople.length === 0 && <p>Esta unidade ainda não tem uma equipe cadastrada.</p>}
          <ul className={styles.rows}>
            {newPeople.map(person => <li key={person.recordId} className={styles.row}>
              <div className={styles.identity}><strong>{person.name}</strong><span>Nova ficha sem acesso vinculado</span></div>
              {balanceInput(person.recordId, person.name)}
              <button type="button" className={styles.linkButton} onClick={() => setNewPeople(newPeople.filter(p => p.recordId !== person.recordId))}>Retirar da lista</button>
            </li>)}
            {members.map(person => {
              const key = personKey(person);
              const params = new URLSearchParams(preview ? { perfil: "rh", mes: month } : { mes: month });
              if (person.profileId && !preview) params.set("colaborador", person.profileId);
              const editParams = new URLSearchParams({ colaborador: person.recordId ?? person.profileId ?? "" });
              if (preview) editParams.set("perfil", "rh");
              return <li key={key} className={styles.row}>
                <div className={styles.identity}><strong>{person.name}</strong><span>{[
                  person.department, person.recordId ? "Ficha cadastrada" : "Acesso sem ficha",
                  person.recordId && (person.profileActive ? "Acesso vinculado" : person.profileId ? "Acesso inativo" : "Sem acesso vinculado"),
                ].filter(Boolean).join(" · ")}</span></div>
                {!person.recordId && person.profileId && (person.needsLinkReview ? <span>Há outro cadastro com esse nome. Confira o vínculo em Colaboradores.</span> :
                  <label className={styles.check}><input type="checkbox" checked={Boolean(profiles[person.profileId])} onChange={e => toggleProfile(person, e.target.checked)} />
                    Criar ficha para este acesso</label>)}
                {person.openingDays === null ? balanceInput(key, person.name, !person.recordId && (!person.profileId || !profiles[person.profileId] || person.needsLinkReview)) :
                  <span>Saldo inicial de {person.openingDays} dias{person.referenceDate && <> em {dateLabel(person.referenceDate)}</>}</span>}
                <div className={styles.links}>
                  {!preview && <Link href={`${base}/colaboradores?${editParams}`} prefetch={false}>Abrir cadastro</Link>}
                  {person.profileActive && <>
                    <span>{person.shiftDays === 0 ? "Sem turno no mês" : `${person.shiftDays} ${person.shiftDays === 1 ? "dia" : "dias"} com turno`}</span>
                    <Link href={`${base}/escalas?${params}${preview ? "" : "#recurring-title"}`} prefetch={false}>
                      {preview ? "Ver exemplo de escala" : person.shiftDays ? "Ver escala" : "Montar escala do mês"}</Link>
                  </>}
                </div>
              </li>;
            })}
          </ul>
          <label className={styles.field}>Data de referência dos saldos
            <input type="date" value={referenceDate} min="2000-01-01" max="2099-12-31" onChange={e => setReferenceDate(e.target.value)} />
          </label>
          <small>Preencha apenas os saldos que já conferiu para essa data. Zero registra um saldo de zero dias.</small>
          <button className={styles.primary}>Revisar preparação</button>
        </fieldset>
      </form>}
    </section>
  </>;
}
