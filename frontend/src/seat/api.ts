export interface SeatPasskey {
  url: string;
  secret: string;
  otp: boolean;
}

/** An answer of the seat's agent other than success: its status and the reason it wrote, and
 * whether a right password still waits for its second factor. */
export class SeatError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
    readonly secondFactor = false,
    readonly passkey?: SeatPasskey,
    readonly approvalStatus?: 'expired' | 'pending',
  ) {
    super(reason || `HTTP ${status}`);
  }
}

async function answered(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/v1/seat/${path}`, { credentials: 'same-origin', ...init });
  if (response.ok) return response;
  const body = await response.json().catch(() => null);
  throw new SeatError(
    response.status,
    typeof body?.error === 'string' ? body.error : '',
    body?.second_factor === true,
    body?.passkey && { url: body.passkey.url, secret: body.passkey.secret, otp: body.otp === true },
    body?.approval_status,
  );
}

export async function read<T>(path: string): Promise<T> {
  return (await answered(path, { cache: 'no-store' })).json();
}

export async function act(path: string, body: object, method = 'POST'): Promise<void> {
  await answered(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** How often the screen reads the agent again: the network's status is at most 3 s old. */
export const EVERY = 3000;
