import { handler, HttpError } from "@/server/http";
import { findActiveShare, sharedFile } from "@/server/share";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(
  async (req: Request, { params }: { params: Promise<{ token: string; fileId: string }> }) => {
    const { token, fileId } = await params;
    const share = await findActiveShare(token);
    if (!share || !/^[0-9a-f-]{36}$/i.test(fileId)) throw new HttpError(404, "Arquivo não encontrado");
    const file = await sharedFile(share, fileId);
    if (!file) throw new HttpError(404, "Arquivo não encontrado");
    return new Response(new Uint8Array(file.data), {
      headers: {
        "content-type": file.mime,
        "content-disposition": `${new URL(req.url).searchParams.has("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);
