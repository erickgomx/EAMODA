import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { getServerSession, isDemoSwitcherAllowed } from '@/infrastructure/auth/session';
import { NeonServerStore } from '@/infrastructure/persistence/neon/NeonServerStore';
import { checkRateLimit, extractClientIp } from '@/infrastructure/security/rateLimiter';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

function detectMediaTypeFromMagicBytes(
  buf: Buffer
): { kind: 'FOTO' | 'VIDEO'; ext: string; mime: string } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { kind: 'FOTO', ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { kind: 'FOTO', ext: 'png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { kind: 'FOTO', ext: 'webp', mime: 'image/webp' };
  }
  // MP4: ....ftyp
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { kind: 'VIDEO', ext: 'mp4', mime: 'video/mp4' };
  }
  // WEBM: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { kind: 'VIDEO', ext: 'webm', mime: 'video/webm' };
  }

  return null;
}

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const rl = checkRateLimit(`upload:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Muitos uploads em sequência. Aguarde um momento.' },
      { status: 429 }
    );
  }

  const session = await getServerSession();
  const demoAllowed = isDemoSwitcherAllowed();
  const { payload } = await NeonServerStore.readSnapshot();

  const actor = session
    ? payload.users.find((u) => u.id === session.userId)
    : demoAllowed
      ? payload.users.find((u) => u.id === 'usr_gestora_camila')
      : undefined;

  if (
    !actor ||
    (actor.perfil !== 'LOJISTA_GESTOR' && actor.perfil !== 'ADMIN_EAREC')
  ) {
    return NextResponse.json(
      { error: 'Apenas Lojista Gestor ou Admin pode enviar mídias.' },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Multipart inválido.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Arquivo não enviado.' }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: 'Arquivo deve ter entre 1 byte e 8 MB.' },
      { status: 400 }
    );
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const detected = detectMediaTypeFromMagicBytes(rawBuffer);
  if (!detected) {
    return NextResponse.json(
      { error: 'Tipo de arquivo não permitido. Use JPG, PNG, WEBP, MP4 ou WEBM.' },
      { status: 400 }
    );
  }

  let outputBuffer = rawBuffer;
  let outputMime = detected.mime;
  let outputExt = detected.ext;

  // Strip EXIF & optimize images to WebP
  if (detected.kind === 'FOTO') {
    outputBuffer = await sharp(rawBuffer)
      .rotate()
      .resize({ width: 960, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    outputMime = 'image/webp';
    outputExt = 'webp';
  }

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (blobToken) {
    const filename = `eamoda/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${outputExt}`;
    const blobRes = await fetch(`https://blob.vercel-storage.com/${filename}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${blobToken}`,
        'content-type': outputMime,
        'x-api-version': '7',
      },
      body: new Uint8Array(outputBuffer),
    });
    if (!blobRes.ok) {
      return NextResponse.json(
        { error: 'Falha ao enviar arquivo ao storage.' },
        { status: 502 }
      );
    }
    const blobJson = (await blobRes.json()) as { url: string };
    return NextResponse.json({
      ok: true,
      tipo: detected.kind,
      url: blobJson.url,
    });
  }

  if (detected.kind === 'VIDEO') {
    return NextResponse.json(
      {
        error:
          'Para upload persistente de vídeos, configure BLOB_READ_WRITE_TOKEN na Vercel.',
      },
      { status: 400 }
    );
  }

  if (outputBuffer.length > 1_500_000) {
    return NextResponse.json(
      { error: 'Imagem otimizada ainda excede 1.5 MB sem Blob Storage configurado.' },
      { status: 400 }
    );
  }

  const dataUri = `data:image/webp;base64,${outputBuffer.toString('base64')}`;
  return NextResponse.json({
    ok: true,
    tipo: 'FOTO',
    url: dataUri,
  });
}
