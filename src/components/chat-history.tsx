import { useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Turn } from "@/client/transport";
import { UserError } from "@/shared/user-error";
import type { Plan, Send } from "./plan-preview";
import { Button } from "./ui";

type Snapshot = {
  turns: Turn[];
  proposal: Plan | null;
  planning: string;
  version?: number;
  notice: string;
};
type Summary = { id: string; title: string; updated: string; revision: number };
type Stored = Summary & { content: Snapshot };

export function useChatHistory(send: Send, userId: string, tripId: string | undefined, content: Snapshot,
  restore: (value?: Snapshot) => void) {
  const base = "/ai/history";
  const scope = tripId ? "?trip=" + tripId : "";
  const sessionKey = "tripz.chat." + userId + "." + (tripId ?? "dashboard");
  const current = useRef({ id: "", revision: 0 });
  const previous = useRef("");
  const queue = useRef(Promise.resolve());
  const viewingList = useRef(false);
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<Summary[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [more, setMore] = useState(false);
  const { turns, planning, proposal, version, notice } = content;

  const remember = useCallback((id?: string) => {
    try {
      if (id) sessionStorage.setItem(sessionKey, id);
      else sessionStorage.removeItem(sessionKey);
    } catch { /* Chat still works when browser storage is disabled. */ }
  }, [sessionKey]);

  function resume() {
    if (current.current.id || loading || rows) return;
    try {
      const id = sessionStorage.getItem(sessionKey);
      if (id && /^[a-f0-9-]{36}$/i.test(id)) void load(id);
    } catch { /* Start fresh without session storage. */ }
  }

  function back() {
    viewingList.current = false;
    setRows(null);
  }

  function select(chat?: Stored) {
    remember(chat?.id);
    current.current = { id: chat?.id ?? "", revision: chat?.revision ?? 0 };
    const data = chat?.content;
    previous.current = data ? JSON.stringify({ turns: data.turns, planning: data.planning,
      proposal: data.proposal, version: data.version, notice: data.notice }) : "";
    back();
    setError("");
    restore(chat?.content);
  }

  // Serialize writes so a late response cannot replace a newer plan.
  useEffect(() => {
    if (!turns.length) return;
    const snapshot = { turns, planning, proposal, version, notice };
    const key = JSON.stringify(snapshot);
    if (key === previous.current) return;
    previous.current = key;
    const target = current.current;
    if (!target.id) {
      target.id = crypto.randomUUID();
      remember(target.id);
    }
    queue.current = queue.current.then(async () => {
      try {
        const result = await send<{ revision: number }>({
          path: base + "/" + target.id + scope, method: "PUT",
          body: { content: snapshot, revision: target.revision },
        });
        target.revision = result.revision;
        if (target === current.current) setError("");
      } catch {
        if (target === current.current) setError("Chat not saved. Retry or reopen the saved conversation.");
      }
    });
  }, [turns, planning, proposal, version, notice, send, scope, retry, remember]);

  async function run(action: () => Promise<void>) {
    setLoading(true);
    setError("");
    try {
      await queue.current;
      await action();
    } catch {
      setError("Couldn’t access chat history. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function load(id: string) {
    return run(async () => {
      const path = base + "/" + id + scope;
      const result = await send<{ chat: Stored | null }>({ path }).catch(error => {
        if (error instanceof UserError && error.status === 404) return { chat: null };
        throw error;
      });
      if (!result.chat && current.current.id && current.current.id !== id) {
        setRows(items => items?.filter(item => item.id !== id) ?? null);
        return;
      }
      select(result.chat ?? undefined);
    });
  }

  function list(append = false) {
    viewingList.current = true;
    return run(async () => {
      const before = append && rows ? rows : [];
      const path = base + scope + (scope ? "&" : "?") + "offset=" + before.length;
      const page = await send<Summary[]>({ path });
      if (!viewingList.current) return;
      setMore(page.length === 30);
      setRows([...before, ...page]);
    });
  }

  function change(id: string, title?: string) {
    return run(async () => {
      try {
        await send({ path: base + "/" + id + scope, method: title ? "PATCH" : "DELETE",
          body: title ? { title } : undefined });
      } catch (error) {
        if (title || !(error instanceof UserError && error.status === 404)) throw error;
      }
      if (!title && id === current.current.id) return select();
      if (!viewingList.current) return;
      setRows(items => items?.flatMap(row => row.id !== id ? [row] : title ? [{ ...row, title }] : []) ?? null);
    });
  }

  return { rows, loading, error, more, list, load, change, resume, back,
    fresh: () => select(), retry: () => {
      if (error.startsWith("Chat not saved")) {
        previous.current = "";
        setRetry(n => n + 1);
      } else void list();
    } };
}

export function RecentChats({ history }: { history: ReturnType<typeof useChatHistory> }) {
  const [edit, setEdit] = useState<{ id: string; title?: string }>();
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  function group(value: string) {
    const date = new Date(value);
    if (date.toDateString() === today.toDateString()) return "Today";
    if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  return <section className="aiRecent">
    <h3>Recent chats</h3>
    {!history.rows?.length && <p>No saved chats yet.</p>}
    {history.rows?.map((row, index, rows) => <div key={row.id}>
      {(!index || group(rows[index - 1].updated) !== group(row.updated)) && <small>{group(row.updated)}</small>}
      {edit?.id === row.id ? <form onSubmit={e => {
        e.preventDefault();
        void history.change(row.id, edit.title?.trim());
        setEdit(undefined);
      }}>
        {edit.title === undefined ? <p>Delete “{row.title}” permanently?</p> :
          <input autoFocus aria-label="Chat title" maxLength={120} value={edit.title}
            onChange={e => setEdit({ id: row.id, title: e.target.value })} />}
        <Button variant="ghost" onClick={() => setEdit(undefined)}>Cancel</Button>
        <Button type="submit" disabled={edit.title?.trim() === ""}>{edit.title === undefined ? "Delete" : "Save"}</Button>
      </form> : <div className="aiRecentRow">
        <button onClick={() => void history.load(row.id)}>{row.title}</button>
        <Button variant="icon" aria-label={"Rename " + row.title} onClick={() => setEdit({ id: row.id, title: row.title })}><Pencil size={16} /></Button>
        <Button variant="icon" aria-label={"Delete " + row.title} onClick={() => setEdit({ id: row.id })}><Trash2 size={16} /></Button>
      </div>}
    </div>)}
    {history.more && <Button variant="ghost" onClick={() => void history.list(true)}>Show more</Button>}
  </section>;
}
