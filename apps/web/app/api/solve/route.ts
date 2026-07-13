import { solve, toSSEStream } from "@math/factory";
import { z } from "zod";
import { makeSolveDeps } from "../../../lib/solve-deps";

const BodySchema = z.object({ problem: z.string().min(1).max(2000) });

export async function POST(req: Request): Promise<Response> {
  const body = BodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return Response.json(
      { error: "expected { problem: string (1..2000 chars) }" },
      { status: 400 },
    );
  }

  return new Response(toSSEStream(solve(body.data.problem, makeSolveDeps())), {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
