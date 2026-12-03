/* Vault & settings → Reminders (PLAN.md §17): connect this device to the push Worker (address and key, or a setup
   line copied from another device), turn notifications on here, send a test, choose what this device gets, the
   flashcard time (for every device), what's coming up, the other devices, and turning it all off. */
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { confirmAsk } from "../lib/confirm";
import { ago } from "../lib/dates";
import {
  KINDS, PushError, connectPush, deleteDevice, disconnectPush, guessName, parseSetup, permission, pushSupport, sendTest, setupLine,
  turnOff, turnOn, updateDevice, usePushConfig, type PushConfig, type ReminderKind,
} from "../lib/push";
import { showToast } from "../lib/toast";
import { go } from "../lib/route";
import { closeSheetReq } from "../lib/sheets";
import { comingUp, resyncReminders, syncReminders, useReminderState } from "../state/reminders";
import { setCardReminder, useCardReminder } from "../state/settings";
import { Field, Stepper, Switch } from "./ui";

const errText = (e: unknown) => (e instanceof PushError ? e.message : (e as Error).message || "Something went wrong.");
const when = (t: number) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function RemindersSection() {
  const cfg = usePushConfig();
  const support = useMemo(pushSupport, []);
  return (
    <section className="dlg-section" aria-labelledby="rem-title">
      <h3 id="rem-title">Reminders</h3>
      <p className="muted small">
        Notifications while the app is closed: a fast reaching its length, a habit not done by its time, flashcards due, a cook or session timer
        ending. Your reminders server (a small Cloudflare Worker) sends each one at its time. Every reminder is encrypted on your device for
        the device it goes to, so the server knows only when to send it, not what it says.
      </p>
      {!support.ok ? <p className="small">{support.why}</p> : !cfg ? <ConnectPush /> : <PushSettings cfg={cfg} />}
    </section>
  );
}

function ConnectPush() {
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    const line = parseSetup(url) ?? (key.trim() ? parseSetup(`${url.trim()}#${key.trim()}`) : null);
    if (!line) { setErr("Paste the setup line, or the address (https://…/knowledge-path) and the key."); return; }
    setBusy(true); setErr("");
    try { await connectPush(line.url, line.key); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  return (
    <form className="form-grid" onSubmit={submit}>
      <p className="small">
        On a device that's already connected: Vault & settings → Reminders → <b>Copy the setup line</b>, and paste it here. The first time, set up
        the server once (the push-worker repo's README: a free Cloudflare account, then <code>npm run deploy</code>, <code>npm run keys</code> and{" "}
        <code>npm run add-app -- knowledge-path</code>) and enter its address and the key it printed.
      </p>
      <Field label="Setup line, or the server's address">
        <input className="text-input" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="https://push-worker.….workers.dev/knowledge-path"
          value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); }} />
      </Field>
      {!url.includes("#") && (
        <Field label="Key">
          <input className="text-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} value={key} onChange={(e) => { setKey(e.target.value); setErr(""); }} />
        </Field>
      )}
      {err && <p className="small danger-text" role="alert">{err}</p>}
      <div className="btn-row"><button className="btn primary sm" type="submit" disabled={busy || !url.trim()}>{busy ? "Checking…" : "Connect"}</button></div>
    </form>
  );
}

function PushSettings({ cfg }: { cfg: PushConfig }) {
  const st = useReminderState();
  const support = useMemo(pushSupport, []);
  const [name, setName] = useState(cfg.name ?? guessName());
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const on = !!cfg.device;
  const perm = permission();

  async function run(what: string, f: () => Promise<unknown>) {
    setBusy(what); setErr(""); setNote("");
    try { await f(); } catch (x) { setErr(errText(x)); } finally { setBusy(""); }
  }
  // turnOn asks for permission first thing, so it's called straight from the tap
  const enable = () => run("on", async () => { await turnOn(name); await resyncReminders(); setNote("On. Send a test to check it arrives."); });
  const test = (delay: number) => run(`test${delay}`, async () => {
    const r = await sendTest(delay);
    if (r.queued != null) setNote(`It comes in ${delay >= 60 ? "a minute" : `${delay} s`}: lock the screen or leave the app to see it.`);
    else if (r.status && r.status < 300) setNote("Sent. It should show in a moment.");
    else setErr(`The push service refused it (${r.status ?? "no answer"}${r.error ? `: ${r.error}` : ""}). Try turning reminders off and on here.`);
  });

  return (
    <>
      {support.ios && !support.installed && <p className="small">This is a Safari tab: reminders come only to the app on the Home Screen.</p>}
      <div className="rem-block">
        <span className="field-label">This device</span>
        {on ? (
          <>
            <p className="small"><b>On</b> · {cfg.name}{perm !== "granted" ? ` · notifications ${perm === "denied" ? "blocked in the system's settings" : "not allowed yet"}` : ""}</p>
            {st.needsTap && (
              <div className="card notice">
                <p className="small">This device's subscription ended (iOS does that now and then). Tap to sign it up again.</p>
                <div className="btn-row"><button type="button" className="btn primary sm" disabled={!!busy} onClick={enable}>Turn on again</button></div>
              </div>
            )}
            <div className="btn-row">
              <button type="button" className="btn sm" disabled={!!busy} onClick={() => void test(0)}>{busy === "test0" ? "Sending…" : "Send a test"}</button>
              <button type="button" className="btn sm" disabled={!!busy} onClick={() => void test(60)}>{busy === "test60" ? "Asking…" : "Test in 1 minute"}</button>
              <button type="button" className="btn ghost sm danger-text" disabled={!!busy} onClick={() => void run("off", async () => { await turnOff(); setNote("Off on this device."); })}>Turn off here</button>
            </div>
          </>
        ) : (
          <>
            <p className="small">Off on this device{perm === "denied" ? ": notifications are blocked for this app in the system's settings, so allow them there first" : ""}.</p>
            <Field label="Name for this device">
              <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </Field>
            <div className="btn-row"><button type="button" className="btn primary sm" disabled={!!busy} onClick={enable}>{busy === "on" ? "Turning on…" : "Turn on for this device"}</button></div>
          </>
        )}
        {note && <p className="small" role="status">{note}</p>}
        {err && <p className="small danger-text" role="alert">{err}</p>}
      </div>

      {on && <Kinds cfg={cfg} />}
      <CardTime />
      <div className="rem-block">
        <span className="field-label">Reminders on notes</span>
        <p className="muted small">Set one on any page (More → Remind me…) or with + → Reminder. <button type="button" className="text-btn" onClick={() => { closeSheetReq(); go("#reminders"); }}>See them all</button></p>
      </div>
      {on && <ComingUp />}
      <OtherDevices self={cfg.device} />

      <div className="rem-block">
        <span className="field-label">The server</span>
        <p className="muted small">
          {st.busy ? "Updating the schedule…" : st.error ? <span className="danger-text">{st.error}</span> : st.last ? `Schedule up to date (${ago(st.last)}).` : on ? "Not updated yet in this session." : "Connected."}
        </p>
        <div className="btn-row">
          <button type="button" className="btn sm" onClick={() => {
            void navigator.clipboard.writeText(setupLine(cfg)).then(() => showToast("Setup line copied: paste it on the other device"), () => showToast("Couldn't copy"));
          }}>Copy the setup line</button>
          {on && <button type="button" className="btn ghost sm" disabled={st.busy} onClick={() => void resyncReminders()}>Update now</button>}
          <button type="button" className="btn ghost sm danger-text" onClick={() => void (async () => {
            if (!(await confirmAsk({ title: "Disconnect reminders here?", body: "This device stops getting reminders and forgets the server's address and key. Other devices aren't affected.", ok: "Disconnect" }))) return;
            await disconnectPush();
          })()}>Disconnect</button>
        </div>
        <p className="muted small">The setup line holds the key: paste it only on your own devices.</p>
      </div>
    </>
  );
}

function Kinds({ cfg }: { cfg: PushConfig }) {
  const set = (k: ReminderKind, v: boolean) => {
    const kinds = v ? [...new Set([...cfg.kinds, k])] : cfg.kinds.filter((x) => x !== k);
    void updateDevice({ kinds }).then(() => resyncReminders()).catch((e) => showToast(errText(e)));
  };
  return (
    <div className="rem-block">
      <span className="field-label">What this device gets</span>
      {KINDS.map((k) => (
        <div key={k.id}>
          <label className="switch-row"><Switch on={cfg.kinds.includes(k.id)} onChange={(v) => set(k.id, v)} label={k.label} /> {k.label}</label>
          <p className="muted small rem-hint">{k.hint}</p>
        </div>
      ))}
      <label className="switch-row"><Switch on={cfg.kinds.includes("badge")} onChange={(v) => set("badge", v)} label="Cards due on the app's icon" /> Cards due on the app's icon</label>
      <p className="muted small rem-hint">The number of flashcards due, on the Home Screen icon.</p>
    </div>
  );
}

function CardTime() {
  const p = useCardReminder();
  const [at, setAt] = useState(p.at);
  useEffect(() => setAt(p.at), [p.at]);
  const commit = (v: string) => { if (/^\d{2}:\d{2}$/.test(v) && v !== p.at) setCardReminder({ at: v }); };
  return (
    <div className="rem-block">
      <span className="field-label">Flashcards</span>
      <div className="rem-row">
        <span className="small">Remind me at</span>
        <input className="text-input rem-time" type="time" value={at} aria-label="Flashcard reminder time"
          onChange={(e) => setAt(e.target.value)} onBlur={(e) => commit(e.target.value)} />
      </div>
      <Stepper value={p.min} onChange={(n) => setCardReminder({ min: n })} min={1} max={200} step={1} label="Only when at least" format={(n) => `${n} card${n === 1 ? "" : "s"} due`} />
      <p className="muted small">Once a day, when that many cards are due. The same on every device; whether a device gets them is its own switch.</p>
    </div>
  );
}

function ComingUp() {
  const st = useReminderState();
  const [list, setList] = useState<{ at: number; title: string; body?: string }[] | null>(null);
  const [err, setErr] = useState("");
  const [all, setAll] = useState(false);
  const load = () => { setErr(""); void comingUp().then(setList, (e) => setErr(errText(e))); };
  useEffect(load, [st.last]);
  const shown = list ? (all ? list : list.slice(0, 8)) : [];
  return (
    <div className="rem-block">
      <span className="field-label">Coming up on this device</span>
      {err ? <p className="muted small">Can't show them now ({err.replace(/\.$/, "")}).</p> : !list ? <p className="muted small">Loading…</p> : !list.length ? <p className="muted small">Nothing in the next two weeks.</p> : (
        <ul className="rem-list">
          {shown.map((r, i) => (
            <li key={i}><span className="rem-when small">{when(r.at)}</span><span className="small" dir="auto">{r.title}{r.body ? <span className="muted"> · {r.body}</span> : null}</span></li>
          ))}
        </ul>
      )}
      {list && list.length > 8 && <button type="button" className="text-btn small" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button>}
    </div>
  );
}

function OtherDevices({ self }: { self?: string }) {
  const st = useReminderState();
  useEffect(() => { if (!st.devices) void syncReminders({ fresh: true }); }, [st.devices]);
  const others = (st.devices ?? []).filter((d) => d.id !== self);
  if (!others.length) return null;
  async function remove(id: string, name: string) {
    if (!(await confirmAsk({ title: `Remove ${name}?`, body: "It stops getting reminders. If reminders are still on there, it signs up again the next time it opens; turn them off on that device to stop for good.", ok: "Remove" }))) return;
    try { await deleteDevice(id); showToast(`Removed ${name}`); await syncReminders({ fresh: true }); } catch (e) { showToast(errText(e)); }
  }
  return (
    <div className="rem-block">
      <span className="field-label">Other devices</span>
      <ul className="rem-list">
        {others.map((d) => (
          <li key={d.id}>
            <span className="grow small">
              <b>{d.name}</b>
              <span className="muted"> · {d.lastStatus && d.lastStatus >= 300 ? `last push refused (${d.lastStatus}${d.lastError ? `: ${d.lastError}` : ""})` : d.lastSent ? `last reminder ${ago(d.lastSent)}` : `added ${ago(d.added)}`}</span>
            </span>
            <button type="button" className="btn ghost sm danger-text" onClick={() => void remove(d.id, d.name)}>Remove</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
