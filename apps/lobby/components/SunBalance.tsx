"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getBalance } from "@/lib/store";
import { SunMark } from "@/components/SunMark";
export default function SunBalance(){const [balance,setBalance]=useState(0);useEffect(()=>{const sync=()=>setBalance(getBalance());sync();window.addEventListener("sun:balance",sync);return()=>window.removeEventListener("sun:balance",sync);},[]);return <div className="flex items-center gap-2"><span className="rounded-full bg-[#201a2c] px-3 py-1.5 text-xs font-black text-[#f6c453]"><SunMark /> {balance.toLocaleString("en-IN")} Sun</span><Link href="/recharge" className="rounded-full bg-gradient-to-r from-[#f6c453] to-[#e755a7] px-3 py-1.5 text-xs font-black text-white">+ Top Up</Link></div>}
