"use client";
import { useEffect } from "react";
import { addSun } from "@/lib/store";
import { readNum, writeNum } from "@/lib/save-scope";
// 在线时长按账号分开记（换账号从 0 开始）
export default function PlayTimer(){useEffect(()=>{const timer=window.setInterval(()=>{const value=readNum("play_seconds")+1;writeNum("play_seconds",value);if(value%30===0)addSun(10);},1000);return()=>window.clearInterval(timer);},[]);return null;}
