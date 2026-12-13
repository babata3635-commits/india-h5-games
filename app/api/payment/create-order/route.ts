import { NextResponse } from "next/server";
export async function POST(request: Request){
  const body = await request.json().catch(() => null);
  const amount = Number(body?.amount);
  if (![50,100,200,500,1000,2000,5000].includes(amount)) return NextResponse.json({ error: "Unsupported top-up amount." }, { status: 400 });
  return NextResponse.json({ orderId: `SUN-${Date.now()}-${amount}`, amount, currency: "INR", status: "created", gateway: body?.gateway || "simulator", next: "POST /api/payment/confirm (hook up UPI / Paytm / PhonePe / Razorpay / Cashfree here)" });
}
