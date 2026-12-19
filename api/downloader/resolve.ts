import { resolveDouyinOrTikTokUrl } from '../../src/server/downloaderCore.ts';

interface VercelReq {
  method?: string;
  body?: { url?: unknown } | string;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  let body: { url?: unknown } = {};
  if (typeof req.body === 'string') {
    try {
      body = JSON.parse(req.body) as { url?: unknown };
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid JSON body.' });
      return;
    }
  } else if (req.body && typeof req.body === 'object') {
    body = req.body;
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrl || rawUrl.length > 1000) {
    res.status(400).json({ ok: false, error: 'តំណវីដេអូមិនត្រឹមត្រូវទេ។' });
    return;
  }

  try {
    const item = await resolveDouyinOrTikTokUrl(rawUrl);
    res.status(200).json({ ok: true, item });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'មិនអាចដោះស្រាយតំណវីដេអូបានទេ។ សូមពិនិត្យតំណម្តងទៀត។';
    const isBadInput = /គាំទ្រតែ|មិនត្រឹមត្រូវ/.test(msg);
    res.status(isBadInput ? 400 : 422).json({ ok: false, error: msg });
  }
}
