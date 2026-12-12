"use client";
import { useEffect } from "react";
export default function PlayTimer(){useEffect(()=>{const timer=window.setInterval(()=>{const value=Number(localStorage.getItem("play_seconds")||0)+1;localStorage.setItem("play_seconds",String(value));localStorage.setItem("play_stars",String(Math.floor(value/30)));},1000);return()=>window.clearInterval(timer);},[]);return null;}
