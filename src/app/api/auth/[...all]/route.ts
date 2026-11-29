import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/sign-in/runtime";

// Better Auth with the sign-in providers admins have set up (rebuilt when they change).
export async function GET(request: Request) {
  return toNextJsHandler(await getAuth()).GET(request);
}

export async function POST(request: Request) {
  return toNextJsHandler(await getAuth()).POST(request);
}
