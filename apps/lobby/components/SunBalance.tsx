"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getBalance } from "@/lib/store";
import { SunMark } from "@/components/SunMark";
export default function SunBalance(){const [balance,setBalance]=useState(0);useEffect(()=>{const sync=()=>setBalance(getBalance());sync();window.addEventListener("sun:balance",sync);return()=>window.removeEventListener("sun:balance",sync);},[]);return <div className="flex items-center gap-2"><span className="rounded-full bg-[#201a2c] px-3 py-1.5 text-xs font-black text-[#ffc93c]"><SunMark /> {balance.toLocaleString("en-IN")} Sun</span><Link href="/recharge" className="rounded-full bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-3 py-1.5 text-xs font-black text-white">+ Top Up</Link></div>}
