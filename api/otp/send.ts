import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSendOtp } from '../_otpCore.ts';

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse
): Promise<void> {
  await handleSendOtp(req, res);
}
