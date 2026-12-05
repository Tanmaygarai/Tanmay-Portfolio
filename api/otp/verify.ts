import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleVerifyOtp } from '../_otpCore.ts';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  await handleVerifyOtp(req, res);
}
