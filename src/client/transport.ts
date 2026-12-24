import { requestError, UserError } from "../shared/user-error";

export type Session = {
  getToken: () => Promise<string | null>;
  signOut: () => Promise<unknown>;
};
export type Command = {
  path: string;
  method?: string;
  body?: unknown;
  version?: number;
  token?: string;
};
export function transport(session: Session) {
  async function send<T>({
    path,
    method = "GET",
    body,
    version,
    token,
  }: Command): Promise<T> {
    const auth = await session.getToken().catch(() => {
      throw requestError(0, null, path);
    });
    if (!auth) throw requestError(401, null, path);
    const response = await fetch("/api" + path, {
      method,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      headers: {
        Authorization: "Bearer " + auth,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(version ? { "If-Match": String(version) } : {}),
        ...(token ? { "Idempotency-Key": token } : {}),
      },
      body: JSON.stringify(body),
    }).catch(() => {
      throw new UserError("Check your connection and try again.", 0);
    });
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
  return { send, list, upload };
}
