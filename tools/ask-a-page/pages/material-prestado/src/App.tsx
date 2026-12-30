// Who has the things that the agency lends, since when and until when. Everybody writes and everybody sees the same.
import { useState, type ReactNode } from "react";
import { Avatar, AvatarFallback, Button, EmptyState, Input, Label, Lead, Skeleton, cn, focusRing } from "@oiksys/ui";
import es from "./es";
import { addDays, dayOf, inPlace, out, same, type Lent, type Loan } from "./logic";
import { useRecords } from "./records";

export function App() {
  const { records, error, retry, add, change, remove } = useRecords<Loan>();
  const [taking, setTaking] = useState("");
  const today = dayOf(new Date());
  return (
    <div className="mx-auto grid max-w-[1240px] min-[1600px]:max-w-[1800px] gap-8 px-page pt-10 pb-16">
      <h1 className="text-hero leading-tight font-bold tracking-tight [font-stretch:115%]">{es.title}</h1>
      {!records && error ? <EmptyState tone="error" {...(error.noAccess ? es.noAccess : es.down)} action={<Button onClick={retry}>{es.retry}</Button>} />
        : !records ? <Skeleton className="h-96" />
        : (
          <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] min-[1600px]:grid-cols-[minmax(0,1fr)_400px]">
            <Outside loans={out(records)} today={today} change={change} remove={remove} />
            <div className="grid gap-12">
              <Take key={taking} first={taking} loans={out(records)} today={today} add={async (loan) => { await add(loan); setTaking(""); }} />
              <Inside loans={inPlace(records)} today={today} take={setTaking} />
            </div>
          </div>
        )}
    </div>
  );
}

type Actions = { today: string; change: (id: string, values: Partial<Loan>) => Promise<void>; remove: (id: string) => Promise<void> };

/** What is out. The first one leads: it is late, or the next to come back. */
export function Outside({ loans, ...actions }: { loans: Lent[] } & Actions) {
  const [first, ...others] = loans;
  if (!first) return <Lead className="grid content-center gap-2 p-10"><p className="text-h1 leading-tight font-bold [font-stretch:115%]">{es.allIn.title}</p><p className="text-base text-fg-2">{es.allIn.description}</p></Lead>;
  return (
    <div className={cn("grid items-start gap-12", others.length > 0 && "min-[1600px]:grid-cols-2")}>
      <One loan={first} lead {...actions} />
      {others.length > 0 && (
        <section className="grid gap-6">
          <h2 className="text-lead font-[650]">{es.others}</h2>
          <ul className="grid gap-7">{others.map((loan) => <li key={loan.id}><One loan={loan} {...actions} /></li>)}</ul>
        </section>
      )}
    </div>
  );
}

function One({ loan, lead = false, today, change, remove }: { loan: Lent; lead?: boolean } & Actions) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const { failed, busy, keep } = useSaving();
  const Item = lead ? Lead : "article";
  const late = loan.until !== null && loan.until < today;
  const due = <time dateTime={loan.until ?? undefined} title={loan.until ? es.exact(loan.until) : undefined} className={cn("font-medium", late ? "text-bad" : "text-fg")}>{es.due(loan.until, today)}</time>;
  const back = <Button variant={lead ? "primary" : "secondary"} className={lead ? "h-12 px-6 text-base" : "h-11 px-4 text-b"} disabled={busy} aria-label={es.returnedOf(loan.what)} onClick={() => keep(change(loan.id, { back: today }))}>{es.returned}</Button>;
  const more = <Button variant="ghost" className="h-11 text-b" aria-expanded={open} aria-label={es.changeOf(loan.what)} onClick={() => { setOpen(!open); setAsking(false); }}>{open ? es.done : es.change}</Button>;
  return (
    <Item className={lead ? "grid gap-6 p-8 sm:p-10 min-[1600px]:gap-10 min-[1600px]:p-14" : "grid gap-3"}>
      {lead ? (
        <>
          <div className="grid gap-3">
            <h2 className="text-[clamp(32px,5vw,56px)] min-[1600px]:text-[80px] leading-[1.02] font-extrabold tracking-tight [font-stretch:115%] [overflow-wrap:anywhere]">{loan.what}</h2>
            <p className="text-[20px] leading-snug">{due}</p>
          </div>
          <p className="flex items-center gap-3 text-base"><Face who={loan.who} large />{es.with(loan.who, loan.from, today)}</p>
          <div className="flex flex-wrap gap-2">{back}{more}</div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Face who={loan.who} large />
          <div className="min-w-48 flex-1">
            <h3 className="text-[18px] leading-snug font-[650] [overflow-wrap:anywhere]">{loan.what}</h3>
            <p className="text-b text-fg-2">{es.with(loan.who, loan.from, today)} · {due}</p>
          </div>
          <div className="flex gap-1">{more}{back}</div>
        </div>
      )}
      {open && (
        <div className={cn("flex flex-wrap items-end gap-3", !lead && "pl-14")}>
          <Label className="text-b">{es.until}<Input type="date" className="h-11" min={loan.from} value={loan.until ?? ""} disabled={busy} onChange={(e) => keep(change(loan.id, { until: e.target.value || null }))} /></Label>
          {asking ? <p className="flex flex-wrap items-center gap-2 text-b">{es.sure}<Button variant="danger" className="h-11" disabled={busy} onClick={() => keep(remove(loan.id))}>{es.yes}</Button><Button variant="ghost" className="h-11" onClick={() => setAsking(false)}>{es.no}</Button></p>
            : <Button variant="ghost" className="h-11 text-b" onClick={() => setAsking(true)}>{es.remove}</Button>}
        </div>
      )}
      {failed && <Failed />}
    </Item>
  );
}

/** Writing down that somebody takes something. Not a <form>: the frame of OikSys does not let a page send one. What is written stays until it has been stored. */
function Take({ first, loans, today, add }: { first: string; loans: Lent[]; today: string; add: (loan: Loan) => Promise<void> }) {
  const [what, setWhat] = useState(first);
  const [who, setWho] = useState("");
  const [until, setUntil] = useState(addDays(today, 1));
  const { failed, busy, keep } = useSaving();
  const taken = loans.find((loan) => same(loan.what, what));
  const ready = what.trim() !== "" && who !== "" && !taken && !busy;
  async function save() {
    if (!ready) return;
    if (await keep(add({ what: what.trim(), who, from: today, until: until || null, back: null }))) { setWhat(""); setWho(""); setUntil(addDays(today, 1)); }
  }
  return (
    <section className="grid gap-5 bg-surface-2 p-6">
      <h2 className="text-lead font-[650]">{es.form}</h2>
      <Label className="text-b">{es.what}<Input ref={(input) => { if (first) input?.focus(); }} className="h-11 text-base" maxLength={60} placeholder={es.whatExample} value={what} onChange={(e) => setWhat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }} /></Label>
      {taken && <p role="status" className="-mt-2 text-b text-warn">{es.isOut(taken.what, taken.who)}</p>}
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-b font-medium text-fg-2">{es.who}</legend>
        <div className="flex flex-wrap gap-2">
          {es.team.map((name) => (
            <button key={name} type="button" aria-pressed={who === name} onClick={() => setWho(name)}
              className={cn("flex min-h-11 cursor-pointer items-center gap-2 border py-1 pr-3 pl-1.5 text-b", focusRing, who === name ? "border-fg bg-fg text-bg" : "border-transparent bg-surface hover:border-line-strong")}>
              <Face who={name} />{name}
            </button>
          ))}
        </div>
      </fieldset>
      <Label className="text-b">{es.until}<Input type="date" className="h-11 text-base" min={today} value={until} onChange={(e) => setUntil(e.target.value)} /></Label>
      <Button className="h-11 text-base" disabled={!ready} onClick={save}>{es.save}</Button>
      {failed && <Failed />}
    </section>
  );
}

function Inside({ loans, today, take }: { loans: Lent[]; today: string; take: (what: string) => void }) {
  if (loans.length === 0) return null;
  return (
    <section className="grid gap-4 px-6">
      <h2 className="text-lead font-[650]">{es.inPlace}</h2>
      <ul className="grid gap-4">
        {loans.slice(0, 8).map((loan) => (
          <li key={loan.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0"><p className="text-base font-medium [overflow-wrap:anywhere]">{loan.what}</p><p className="text-b text-fg-2">{es.broughtBy(loan.who, loan.back!, today)}</p></div>
            <Button variant="ghost" className="h-11 text-b" aria-label={es.takeOf(loan.what)} onClick={() => take(loan.what)}>{es.take}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const Failed = (): ReactNode => <p role="alert" className="text-b text-bad">{es.failed}</p>;
const Face = ({ who, large = false }: { who: string; large?: boolean }) => (
  <Avatar aria-hidden className={cn("rounded-full", large ? "size-10" : "size-8")}><AvatarFallback className={cn("bg-surface-3 text-fg", large && "text-b")}>{who.slice(0, 2)}</AvatarFallback></Avatar>
);

function useSaving() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function keep(work: Promise<void>) {
    setFailed(false);
    setBusy(true);
    try { await work; return true; } catch { setFailed(true); return false; } finally { setBusy(false); }
  }
  return { failed, busy, keep };
}
