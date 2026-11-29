import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { files } from "@/server/db/schema";
import { handler, HttpError, requireUser } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "Arquivo não encontrado");
  const { user } = await requireUser(req);
  const [row] = await db
    .select({ data: files.data, mime: files.mime, name: files.name })
    .from(files)
    .where(and(eq(files.id, id), eq(files.userId, user.id)));
  if (!row) throw new HttpError(404, "Arquivo não encontrado");
  return new Response(new Uint8Array(row.data), {
    headers: {
      "content-type": row.mime,
      "content-length": String(row.data.length),
      "content-disposition": `${new URL(req.url).searchParams.has("download") ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
});
