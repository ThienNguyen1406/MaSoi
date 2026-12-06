/** Domain error -> stable error envelope (docs/API_SPEC.md §1). Messages are Vietnamese, codes are stable English. */
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export const fail = (status: number, code: string, message: string, details?: unknown): never => {
  throw new HttpError(status, code, message, details);
};

export function json(data: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(data), { ...init, headers });
}

export function errorResponse(err: unknown, requestId: string): Response {
  if (err instanceof HttpError) {
    return json({ error: { code: err.code, message: err.message, requestId, details: err.details ?? {} } }, { status: err.status });
  }
  console.error(JSON.stringify({ level: 'error', requestId, msg: String((err as Error)?.stack ?? err) }));
  return json({ error: { code: 'INTERNAL', message: 'Lỗi máy chủ', requestId, details: {} } }, { status: 500 });
}

export const newId = (prefix = ''): string => prefix + crypto.randomUUID().replaceAll('-', '');
export const now = (): number => Date.now();
