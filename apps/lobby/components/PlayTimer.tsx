"use client";
import { useEffect } from "react";
import { addSun } from "@/lib/store";
export default function PlayTimer(){useEffect(()=>{const timer=window.setInterval(()=>{const value=Number(localStorage.getItem("play_seconds")||0)+1;localStorage.setItem("play_seconds",String(value));if(value%30===0)addSun(10);},1000);return()=>window.clearInterval(timer);},[]);return null;}
