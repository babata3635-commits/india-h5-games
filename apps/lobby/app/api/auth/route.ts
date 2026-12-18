export const runtime = 'edge';
import { NextResponse } from "next/server";

// Contract for the future backend (Supabase / Firebase). The client currently
// runs the same logic locally in lib/store.ts via lib/backend.ts.
// POST { action: "signin", method: "phone" | "email" | "guest", contact?: string }
// -> { uid, token, isNew, welcomeBonus }
const PHONE = /^\+91[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const action = body?.action;
  const method = body?.method;
  const contact = String(body?.contact || "").replace(/\s+/g, "");
  if (action !== "signin") return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  if (method === "phone" && !PHONE.test(contact)) return NextResponse.json({ error: "Enter a valid +91 mobile number." }, { status: 400 });
  if (method === "email" && !EMAIL.test(contact)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (!["phone", "email", "guest"].includes(method)) return NextResponse.json({ error: "Unsupported method." }, { status: 400 });
  const uid = String(Math.floor(10000000 + Math.random() * 89999999));
  return NextResponse.json({ uid, token: `dev-${uid}-${Date.now()}`, isNew: true, welcomeBonus: 5000, method });
}
