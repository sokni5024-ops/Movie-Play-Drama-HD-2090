import { Readable } from 'stream';
import { isAllowedDownloaderMediaHost } from '../../src/server/downloaderCore.ts';

interface VercelReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  on?: (event: string, cb: () => void) => void;
}

interface VercelRes {
  headersSent?: boolean;
  status: (code: number) => VercelRes;
  setHeader: (name: string, value: string) => void;
  json: (data: unknown) => void;
  send: (body: string) => void;
  end: () => void;
}

const SAFE_RANGE_REGEX = /^bytes=\d+-\d*$/;

function getQueryValue(
  query: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  const val = query?.[key];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0].trim();
  return '';
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  const rawTarget = getQueryValue(req.query, 'url');
  const rawName = getQueryValue(req.query, 'name') || 'ntb-media';
  const ext = getQueryValue(req.query, 'ext') === 'mp3' ? 'mp3' : 'mp4';
  const isDownload = getQueryValue(req.query, 'inline') !== '1';

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(rawTarget);
  } catch {
    res.status(400).json({ ok: false, error: 'Invalid media URL.' });
    return;
  }

  if (
    parsedTarget.protocol !== 'https:' ||
    !isAllowedDownloaderMediaHost(parsedTarget.hostname)
  ) {
    res.status(403).json({ ok: false, error: 'Disallowed media host.' });
    return;
  }

  const safeBase =
    rawName
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'ntb-media';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const upstreamHeaders: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    };
    const rangeVal = req.headers?.range;
    if (typeof rangeVal === 'string' && SAFE_RANGE_REGEX.test(rangeVal)) {
      upstreamHeaders.Range = rangeVal;
    }

    const upstream = await fetch(parsedTarget.toString(), {
      headers: upstreamHeaders,
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.status(502).send('Failed to fetch media stream.');
      return;
    }

    if (upstream.url) {
      try {
        const finalUrl = new URL(upstream.url);
        if (
          finalUrl.protocol !== 'https:' ||
          !isAllowedDownloaderMediaHost(finalUrl.hostname)
        ) {
          res.status(403).send('Disallowed redirect host.');
          return;
        }
      } catch {
        res.status(403).send('Invalid redirect URL.');
        return;
      }
    }

    const upstreamType = upstream.headers.get('content-type') || '';
    const cl = upstream.headers.get('content-length');
    const cr = upstream.headers.get('content-range');
    res.status(upstream.status);
    res.setHeader(
      'Content-Type',
      ext === 'mp3'
        ? upstreamType.startsWith('audio/')
          ? upstreamType
          : 'audio/mpeg'
        : upstreamType.startsWith('video/')
        ? upstreamType
        : 'video/mp4'
    );
    res.setHeader('Accept-Ranges', 'bytes');
    if (cl) res.setHeader('Content-Length', cl);
    if (cr) res.setHeader('Content-Range', cr);
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${safeBase}.${ext}"`
    );

    if (!upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    req.on?.('close', () => {
      nodeStream.destroy();
    });
    (nodeStream as unknown as { pipe: (dest: unknown) => void }).pipe(res);
  } catch {
    if (!res.headersSent) res.status(502).send('Download stream failed.');
  } finally {
    clearTimeout(timer);
  }
}
