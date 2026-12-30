import { http, HttpResponse, type JsonBodyType } from "msw";
import type { RosterPatient } from "@/features/workspace/api";
import { server } from "./mocks/server";

/** The envelope of ApiResponse::success. */
export const ok = (data: JsonBodyType, status = 200, message = "Success") =>
  HttpResponse.json({ success: true, message, data }, { status });

/** The envelope of ApiResponse::paginated. */
export const paged = (data: JsonBodyType[], meta: Partial<{ total: number; page: number; per_page: number; last_page: number }> = {}) =>
  HttpResponse.json({ success: true, message: "Success", data, meta: { total: data.length, page: 1, per_page: 25, last_page: 1, ...meta } });

/** The envelope of ApiResponse::error. */
export const fail = (status: number, message = "Error", errors: Record<string, string[]> | null = null) =>
  HttpResponse.json({ success: false, message, errors }, { status });

export interface Sent { method: string; path: string; query: Record<string, string>; body: unknown }

type Method = "get" | "post" | "put" | "patch" | "delete";
type Reply = (sent: Sent, count: number) => Response | Promise<Response>;

/** Answers a route and keeps every request made to it. */
export function route(method: Method, path: string, reply: Reply): Sent[] {
  const calls: Sent[] = [];
  server.use(http[method](path, async ({ request }) => {
    const url = new URL(request.url);
    const text = method === "get" ? "" : await request.text();
    let body: unknown = null;
    if (text) {
      try { body = JSON.parse(text); } catch { body = text; }
    }
    const sent = { method, path: url.pathname, query: Object.fromEntries(url.searchParams), body };
    calls.push(sent);
    return await reply(sent, calls.length) as HttpResponse<JsonBodyType>;
  }));
  return calls;
}

/** A row of GET /api/workspace/patients. */
export function rosterPatient(overrides: Partial<RosterPatient> & { id: number }): RosterPatient {
  return {
    mrn: `SYN-${overrides.id}`, first_name: "Wren", last_name: "Ashdown", date_of_birth: "1960-01-15", deceased_at: null, sex: "F",
    category: "oncology", primary_condition: null, case: null, open_flags: 0, open_tasks: 0, counts: {}, activity: {}, ...overrides,
  };
}

/** An instant given in local time, so displayed dates do not depend on the time zone of the machine. */
export const localIso = (year: number, month: number, day: number, hour = 9, minute = 0): string =>
  new Date(year, month - 1, day, hour, minute).toISOString();
