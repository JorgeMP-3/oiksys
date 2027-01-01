// The parts a private page is made of. They carry the look of OikSys, so that whoever writes a page only brings its words
// and its data: the whole window is used, on a wide screen and on a phone, and a sheet of paper is drawn as it is printed.
// They are given with the template of a draft and not with @oiksys/ui: a tool handed in keeps its own copy of the kit, and
// nothing in it may change. What an agent reads about them is GUIDE, in mcp/plane_mcp/tools/pages.py.
import { Children, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@oiksys/ui";
import words from "./read-words";
import "./page.css";
export { usePageRead } from "./reads";

// What is inside takes its largest size, from a quarter to `top`, at which it fits. The letters go first and then the places
// of a sheet, because a smaller letter can be enough.
const letters = new Set<() => void>(), places = new Set<() => void>();
type Measure = { top: number; fits: (size: number) => boolean };
function useSize(all: Set<() => void>, measure: () => Measure | undefined, box: { current: HTMLElement | null }) {
  useLayoutEffect(() => {
    const fit = () => {
      const now = measure();
      if (!now || now.fits(now.top)) return;
      let small = 0.25, large = now.top;
      for (let i = 0; i < 9; i++) {
        const half = (small + large) / 2;
        if (now.fits(half)) small = half; else large = half;
      }
      // A little less, because the printer breaks a line a hair before the screen does.
      now.fits(small * 0.98);
    };
    fit();
    all.add(fit);
    const seen = new ResizeObserver(fit);
    if (box.current) seen.observe(box.current);
    document.fonts.addEventListener("loadingdone", fit);
    return () => { all.delete(fit); seen.disconnect(); document.fonts.removeEventListener("loadingdone", fit); };
  });
}
// What is only for the printer has no size on the screen, and a line can break elsewhere on a sheet that is drawn smaller. Just
// before the page is copied for printing, everything is laid out for a moment as on paper, and measured.
addEventListener("beforeprint", () => {
  const sheets = [...document.querySelectorAll<HTMLElement>(".pg-sheet")];
  const paper = [...document.querySelectorAll<HTMLElement>('.pg [class*="print:"]')].flatMap(one => {
    const how = /(?:^|\s)print:(hidden|block|flex|grid|inline(?:-block|-flex)?)(?=\s|$)/.exec(one.className)?.[1];
    return how ? [{ one, how: how === "hidden" ? "none" : how, before: one.style.display }] : [];
  });
  sheets.forEach(one => { one.style.zoom = "1"; });
  paper.forEach(({ one, how }) => one.style.setProperty("display", how, "important"));
  letters.forEach(fit => fit());
  places.forEach(fit => fit());
  paper.forEach(({ one, before }) => { one.style.display = before; });
  sheets.forEach(one => { one.style.zoom = ""; });
});

/** As large as its class says, and smaller only when it does not fit its box. With `full`, as large as its box allows. */
export function Fit({ className, full, children }: { className?: string; full?: boolean; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  useSize(letters, () => {
    const outer = box.current, inner = outer?.firstElementChild, place = outer?.closest(".pg-place");
    if (!outer?.getClientRects().length || !(inner instanceof HTMLElement)) return;
    const text = document.createRange();
    text.selectNodeContents(inner);
    // One line cannot be taller than the box, so that is where the search of the largest one starts.
    const top = full ? Math.max(1, (place ?? outer).clientHeight / parseFloat(getComputedStyle(outer).fontSize)) : 1;
    return { top, fits: size => {
      inner.style.fontSize = size === 1 ? "" : size + "em";
      const room = outer.getBoundingClientRect(), most = place ? place.getBoundingClientRect().height * 0.92 : Infinity;
      return text.getBoundingClientRect().width <= room.width + 1 && inner.getBoundingClientRect().height <= Math.min(room.height, most) + 1;
    } };
  }, box);
  return <span className={cn("pg-fit", className)}><span className="pg-fit-box" ref={box}><span className="pg-fit-text">{children}</span></span></span>;
}

/** A place of the sheet. Nothing in it is cut: when it is too much, all of it is drawn smaller. */
function Place({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useSize(places, () => {
    const outer = box.current, inner = outer?.firstElementChild;
    if (!outer?.getClientRects().length || !(inner instanceof HTMLElement)) return;
    return { top: 1, fits: size => {
      inner.style.zoom = size === 1 ? "" : String(size);
      return outer.scrollHeight <= outer.clientHeight + 1 && outer.scrollWidth <= outer.clientWidth + 1;
    } };
  }, box);
  return <div className="pg-place" ref={box}><div>{children}</div></div>;
}

/** The whole page. What leads it goes at the left of a computer and on top of a phone, and the work beside it. */
export function Page({ title, figure, say, actions, children }: {
  title: string; figure?: number | string | null; say?: ReactNode; actions?: ReactNode; children?: ReactNode;
}) {
  const counts = figure !== undefined;
  return (
    <div className="pg" data-slot="lead" data-counts={counts || undefined}>
      <header className="pg-lead">
        <h1 className="pg-title"><Fit>{title}</Fit></h1>
        {(counts || say) && <div className="pg-state" role="status">
          {figure === null ? <p className="pg-say">{words.unknown}</p>
            : counts && <p className="pg-figure" data-long={String(figure).length}>{figure}</p>}
          {say && <p className="pg-say">{say}</p>}
        </div>}
        {actions && <div className="pg-actions">{actions}</div>}
      </header>
      {children && <div className="pg-work">{children}</div>}
    </div>
  );
}

/** A large button. The main one of the page is `primary`, and goes first. */
export function Action({ primary, disabled, onClick, children }: { primary?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="pg-action" data-primary={primary || undefined} disabled={disabled} onClick={onClick}>{children}</button>;
}

/** One of a few, all of them in sight. */
export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void;
}) {
  return (
    <div className="pg-choice" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      <div>{options.map(([one, name]) => <button key={one} type="button" aria-pressed={one === value} onClick={() => onChange(one)}>{name}</button>)}</div>
    </div>
  );
}

const count = (children: ReactNode) => Children.toArray(children).length;

/** Things one below another. A few fill the height of the window, and many go in columns. */
export function Rows({ children }: { children: ReactNode }) {
  const all = count(children);
  return <ul className="pg-rows" data-size={all > 40 ? "many" : all > 12 ? "some" : "few"} style={{ "--rows": Math.max(all, 4) } as CSSProperties}>{children}</ul>;
}

/** One of the rows. With `onClick` it is pressed, and with `done` it is marked, dimmed and struck through. */
export function Row({ done, note, onClick, children }: { done?: boolean; note?: ReactNode; onClick?: () => void; children: ReactNode }) {
  const inside = <>
    {done !== undefined && <span className="pg-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m4 12.5 5.2 5.2L20 7" /></svg></span>}
    <span className="pg-name">{children}</span>
    {note && <span className="pg-note">{note}</span>}
  </>;
  // The kit writes in white over the blue of a lead, except on what says that it has a ground of its own.
  return <li>{onClick
    ? <button type="button" className="pg-row bg-surface" aria-pressed={done} onClick={onClick}>{inside}</button>
    : <div className="pg-row bg-surface" data-done={done || undefined}>{inside}</div>}</li>;
}

/** Several lists side by side, each under its name. */
export function Groups({ children }: { children: ReactNode }) {
  const all = count(children);
  return <div className="pg-groups" data-groups={all > 9 ? "more" : all} style={{ "--groups": all } as CSSProperties}>{children}</div>;
}
export function Group({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return <section className="pg-group"><h2>{title}{note !== undefined && <span>{note}</span>}</h2>{children}</section>;
}

/** One thing alone, as large as the window allows. */
export function Big({ children }: { children: ReactNode }) {
  return <div className="pg-big" role="status"><Fit>{children === null ? words.unknown : children}</Fit></div>;
}

const PAPER = 210 / 25.4 * 96, TALL = 297 / 210;

/**
 * Sheets of A4 as they come out of the printer. Each one has `cols` × `rows` equal places, and the items go on to the next.
 * What is inside is measured as on paper (mm, pt and the classes of Tailwind) and only drawn smaller or larger on the screen.
 * `lines` draws where to cut.
 */
export function Sheets<T>({ items, cols = 2, rows = 5, lines, head, children }: {
  items: readonly T[]; cols?: number; rows?: number; lines?: boolean; head?: ReactNode; children: (item: T, index: number) => ReactNode;
}) {
  const desk = useRef<HTMLDivElement>(null), each = Math.max(1, cols * rows);
  const sheets = Array.from({ length: Math.ceil(items.length / each) }, (_, i) => items.slice(i * each, (i + 1) * each));
  const many = sheets.length;
  useLayoutEffect(() => {
    const lay = () => {
      const { clientWidth: width, clientHeight: height } = document.documentElement, wide = width >= 900, edge = wide ? Math.max(24, width * 0.018) : 16;
      const room = width * (wide ? 0.68 : 1) - 2 * edge, gap = edge * 0.6, whole = wide ? Math.max(height - 2 * edge, 480) / TALL : room;
      const share = (across: number) => Math.min(whole, (room - gap * (across - 1)) / across);
      // As many side by side as there is room for without drawing them much smaller than one alone.
      let across = 1;
      while (across < many && share(across + 1) > whole * 0.62) across++;
      desk.current?.style.setProperty("--across", String(across));
      desk.current?.style.setProperty("--zoom", String(share(across) / PAPER));
    };
    lay();
    addEventListener("resize", lay);
    return () => removeEventListener("resize", lay);
  }, [many]);
  if (!many) return null;
  return (
    <div className="pg-sheets" data-cols={cols} data-lines={lines || undefined} ref={desk}>
      {sheets.map((some, page) => (
        <section className="pg-sheet bg-surface" key={page}>
          {head && <header>{head}</header>}
          <div style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
            {some.map((item, i) => <Place key={i}>{children(item, page * each + i)}</Place>)}
          </div>
        </section>
      ))}
    </div>
  );
}
