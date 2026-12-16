import type { Request, Response } from 'express';
import { handleSepay } from '../services/sepay.service';
export async function sepay(req: Request, res: Response) {
  await handleSepay(req.body);
  res.json({ success: true });
}
