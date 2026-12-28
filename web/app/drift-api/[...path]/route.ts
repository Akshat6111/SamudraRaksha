import { forward } from "@/lib/api/proxy";
import { apiUrl } from "@/lib/env";

async function handle(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return forward(request, (await params).path, apiUrl());
}

export { handle as GET, handle as POST };
