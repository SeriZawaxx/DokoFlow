import { ZodError } from "zod";
import { Actions } from "../../server/actions";

// Single endpoint for every DokoFlow action: POST { action, args }.
export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405 });
  }
  let body: { action?: string; args?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  const name = body.action ?? "";
  const fn = (Actions as Record<string, unknown>)[name];
  if (typeof fn !== "function") {
    return Response.json({ error: `Unknown action: ${name}` }, { status: 404 });
  }
  try {
    const result = await (fn as (args: unknown) => Promise<unknown>)(body.args ?? {});
    return Response.json(result ?? { ok: true });
  } catch (e) {
    if (e instanceof ZodError) {
      const first = e.issues[0];
      return Response.json(
        { error: first?.message ?? "Please check the form and try again." },
        { status: 400 },
      );
    }
    const message = e instanceof Error ? e.message : "Something went wrong. Please try again.";
    return Response.json({ error: message }, { status: 400 });
  }
};
