export const runtime = 'edge';
import { NextResponse } from "next/server";

const TIERS: Record<number, number> = { 50: 150000, 100: 100000, 200: 200000, 500: 600000, 1000: 1000000, 2000: 2000000, 5000: 10000000 };
const GATEWAYS = ["upi", "paytm", "phonepe", "razorpay", "simulator"];

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const amount = Number(body?.amount);
  if (!(amount in TIERS)) return NextResponse.json({ error: "Unsupported top-up amount." }, { status: 400 });
  const gateway = GATEWAYS.includes(String(body?.gateway)) ? String(body.gateway) : "simulator";
  return NextResponse.json({
    orderId: `SUN-${Date.now()}-${amount}`,
    amount,
    sun: TIERS[amount],
    currency: "INR",
    status: "created",
    gateway,
    uid: body?.uid ?? null,
    next: "POST /api/payment/confirm (hook up UPI / Paytm / PhonePe / Razorpay here)",
  });
}
