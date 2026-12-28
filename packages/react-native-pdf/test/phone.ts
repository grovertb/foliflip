// The native module, that answers when the tests say it.
type Answer = { pageCount: number; width: number; height: number };
export interface Opening {
  id: string;
  file: string;
  password: string | null;
  timeout: number;
  done: (answer: Answer) => void;
  fail: (code: string, message?: string) => void;
}
export const openings: Opening[] = [];
export const closed: string[] = [];
const listeners = new Set<(event: { id: string; loaded: number; total: number }) => void>();
export const hearing = () => listeners.size;
export const progress = (id: string, loaded: number, total: number) => listeners.forEach((run) => run({ id, loaded, total }));

export default {
  open: (id: string, file: string, password: string | null, timeout: number) =>
    new Promise<Answer>((done, no) => {
      openings.push({ id, file, password, timeout, done, fail: (code, message = 'why') => no(Object.assign(new Error(message), { code })) });
    }),
  close: (id: string) => {
    closed.push(id);
    return Promise.resolve();
  },
  onProgress: (run: (event: { id: string; loaded: number; total: number }) => void) => {
    listeners.add(run);
    return { remove: () => listeners.delete(run) };
  },
};
