export const runtime = 'edge';
import { NextResponse } from "next/server";

// Placeholder for gateway webhooks / client confirmation.
// Replace with signature verification (Razorpay HMAC, Paytm checksum, PhonePe X-VERIFY)
// and a server-side wallet credit (Supabase / Firebase) before going live.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body?.orderId) return NextResponse.json({ error: "orderId is required." }, { status: 400 });
  return NextResponse.json({ orderId: body.orderId, status: "paid", simulated: true });
}
