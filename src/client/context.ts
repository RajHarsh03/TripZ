import { createContext, useContext } from "react";
import type { Trip, Person } from "../shared/model";
export type Modal = { kind: string; id?: string; extra?: string };
export type State = {
  data: { trips: Trip[] };
  now: number;
  user: Person;
  t: Trip;
  owner: boolean;
  edit: boolean;
  page: string;
  modal: Modal;
  open: (kind: string, id?: string, extra?: string) => void;
  close: () => void;
  toast: (message: string, failure?: boolean) => void;
  go: (id?: string, page?: string) => void;
  change: (
    message: string,
    path: string,
    body?: unknown,
    method?: string,
    file?: File,
    onChatSaved?: (id: string) => void,
  ) => Promise<void>;
  fileUrl: (path: string) => Promise<string>;
  historyPage: (before: string) => Promise<Pick<Trip, "log" | "nextHistory">>;
};
export const Context = createContext<State | null>(null);
export function useApp() {
  const state = useContext(Context);
  if (!state) throw new Error("Trip account is not ready");
  return state;
}
