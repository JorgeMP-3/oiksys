// What Inicio and Clientes draw the same: an empty list, one that is still coming, and what has just been done.
import T from "../public/_frame/v1/es-work.js";
import { problemText } from "../public/_frame/v1/work-actions.js";
import { Icon } from "./controls.jsx";

export const Loading = () => <div className="ok-wait" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <span key={i}><i /><i /></span>)}</div>;
export const Empty = ({ texts: [title, text], children }) => <div className="ok-none"><b>{title}</b>{text && <p>{text}</p>}{children}</div>;

/** What has just been done, with the way back. It stays until the person closes it or does something else. */
export function Done({ done, name, undo, dismiss, left }) {
  if (!done) return null;
  return (
    <div className="ok-done">
      <p><b>{name}</b><span>{done.title}</span></p>
      {done.problem && <p className="ok-done-problem">{problemText(done.problem)}</p>}
      <div>{undo && <button type="button" onClick={undo}>{T.undo}</button>}<button type="button" className="ok-done-close" aria-label={T.close} onClick={dismiss}><Icon name="close" /></button></div>
      {done.needs && <p className="ok-done-needs"><b>{T.needs.title}.</b> {T.needs[done.needs]}</p>}
      {left && <span className="ok-sr">{left}</span>}
    </div>
  );
}
