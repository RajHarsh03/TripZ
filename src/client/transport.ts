import { requestError, UserError } from "../shared/user-error";
import { lookup, type Lookup } from "../shared/trip-answers";
import { actionDraft, type ActionDraft } from "../shared/action-draft";
import { cancelDraft, tripDraft, wantsTrip, type TripDraft } from "../shared/trip-draft";

export type Session = {
  getToken: () => Promise<string | null>;
  signOut: () => Promise<unknown>;
};
export type Turn = { question: string; answer: string; read?: Lookup; draft?: TripDraft; action?: ActionDraft; cover?: number; assigned?: Record<string, string> };
export type Command = {
  path: string;
  method?: string;
  body?: unknown;
  version?: number;
  token?: string;
};
export function transport(session: Session) {
  async function request({
    path,
    method = "GET",
    body,
    version,
    token,
  }: Command, signal?: AbortSignal) {
    const auth = await session.getToken().catch(() => {
      throw requestError(0, null, path);
    });
    if (!auth) throw requestError(401, null, path);
    return fetch("/api" + path, {
      signal,
      method,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + auth,
        ...(signal ? { Accept: "application/x-ndjson" } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(version ? { "If-Match": String(version) } : {}),
        ...(token ? { "Idempotency-Key": token } : {}),
      },
      body: JSON.stringify(body),
    }).catch(() => {
      throw new UserError("Check your connection and try again.", 0);
    });
  }
  async function send<T>(command: Command): Promise<T> {
    const { path } = command;
    const response = await request(command);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || typeof data !== "object" || data.error)
      throw requestError(response.status, data?.error, path);
    return data;
  }
  async function list<T>(path: string) {
    const rows: T[] = [];
    for (;;) {
      const batch = await send<T[]>({
        path: path + "?limit=100&offset=" + rows.length,
      });
      if (!Array.isArray(batch)) throw requestError(502, null, path);
      rows.push(...batch);
      if (batch.length < 100) return rows;
    }
  }
  async function upload(
    trip: string,
    parent: string,
    kind: string,
    file: File,
    version: number,
  ) {
    const init = await send<{ id: string; url: string; version: number }>({
      path: "/trips/" + trip + "/attachments/init",
      method: "POST",
      body: { kind, parent, name: file.name, size: file.size, mime: file.type },
      version,
    });
    const result = await fetch(init.url, {
      method: "PUT",
      headers: { "Content-Type": file.type },
      body: file,
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    }).catch(() => null);
    if (!result?.ok)
      throw new UserError("Couldn’t upload the file. Please try again.");
    return send<{ id: string; version: number }>({
      path: "/attachments/" + init.id + "/finalize",
      method: "POST",
      version: init.version,
    });
  }
  async function chat(message: string, history: Turn[], signal: AbortSignal,
    onText: (text: string) => void, currentTrip?: TripDraft) {
    const path = "/ai/chat";
    // Keep the initial request during longer intake without replaying old AI advice.
    const since = history.findLastIndex(t => t.draft || cancelDraft(t.question));
    const intake = history.slice(since + 1).map(t => t.question);
    const first = intake.findIndex(wantsTrip);
    const earlier = first >= 0 ? intake.slice(first, -3) : [];
    const response = await request({ path, method: "POST", body: {
      ...(earlier.length && !cancelDraft(message) ? { earlier: [earlier[0], ...earlier.slice(1).slice(-4)] } : {}),
      message, currentTrip, history: history.slice(-3).map(({ question, answer, draft, action, read }) =>
        ({ question, answer: read ? "Displayed trip information: " + read.topic : draft ? "Proposed trip: " + JSON.stringify(draft) :
          action ? ("Proposed for review: " + JSON.stringify(action)).slice(0, 3000) : answer.slice(0, 3000) })),
    } }, signal);
    if (response.status === 429) {
      const data = await response.json().catch(() => null);
      throw requestError(429, data?.error, path);
    }
    if (!response.ok || !response.body) throw requestError(response.status, null, path);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (buffer + value).split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const part = JSON.parse(line);
          if (part.done === true) return {
            draft: tripDraft.optional().parse(part.draft),
            action: actionDraft.optional().parse(part.action),
            read: lookup.optional().parse(part.read),
          };
          if (typeof part.text !== "string") throw new UserError("Reply interrupted. Please retry.");
          onText(part.text);
        }
      }
      throw new UserError("Reply interrupted. Please retry.");
    } finally {
      await reader.cancel().catch(() => {});
    }
  }
  return { send, list, upload, chat };
}
