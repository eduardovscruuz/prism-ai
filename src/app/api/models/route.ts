import { NextResponse } from "next/server";
import { handler, requireUser } from "@/server/http";
import { listModelsForUser, userDefaultModel } from "@/server/llm/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (req: Request) => {
  const { user } = await requireUser(req);
  return NextResponse.json({
    models: await listModelsForUser(user.id),
    defaultModelId: (await userDefaultModel(user.id)).id,
  });
});
