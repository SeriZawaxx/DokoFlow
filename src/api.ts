import type { Actions } from "../server/actions";

export type ApiResponse<T, K extends keyof T> =
  T[K] extends (...args: never[]) => infer R ? Awaited<R> : never;

async function call(action: string, args: unknown) {
  const res = await fetch("/.netlify/functions/actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, args: args ?? {} }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === "string" ? data.error : `Request failed (${res.status}). Please try again.`,
    );
  }
  return data;
}

// Every DokoFlow action is one POST to the Netlify Function, mirroring the
// original typed-action API.
export const api = new Proxy(
  {},
  { get: (_t, name: string) => (args: unknown) => call(name, args) },
) as Actions;
