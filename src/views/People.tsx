/* #people: everyone with a page in People/, by era. */
import { PersonRow } from "../components/bits";
import { useIndex } from "../state/store";

export function People() {
  const ix = useIndex();
  const all = ix.people.all.map((p) => ix.docs.get(p)!).filter(Boolean);
  return (
    <>
      <div className="page-head">
        <h1 className="display">People</h1>
        <p className="muted">{all.length} {all.length === 1 ? "person" : "people"}</p>
      </div>
      {all.length > 0
        ? <section className="card"><ul className="item-list">{all.map((d) => <PersonRow key={d.path} d={d} ix={ix} />)}</ul></section>
        : <div className="card empty"><p className="muted">No people yet. A note in the People folder is a person; a saved link's author can become one.</p></div>}
    </>
  );
}
