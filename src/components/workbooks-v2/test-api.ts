import { QueryClient } from "@tanstack/react-query";
import { vi } from "vitest";

/** A stand-in API for component tests: answers by "METHOD path", and records what was sent. */
export const fakeApi = vi.fn();
export type Routes = Record<string, (body: any) => unknown>;
export function answerWith(routes: Routes) {
  fakeApi.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    const answer = routes[`${init?.method ?? "GET"} ${path}`];
    if (!answer) throw new Error(`Unexpected ${init?.method ?? "GET"} ${path}`);
    return answer(init?.body ? JSON.parse(init.body) : undefined);
  });
}
export const sent = (method: string, path: string) =>
  fakeApi.mock.calls.filter(([p, init]) => p === path && (init?.method ?? "GET") === method).map(([, init]) => (init?.body ? JSON.parse(init.body) : undefined));
export const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
