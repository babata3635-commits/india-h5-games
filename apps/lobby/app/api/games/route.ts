export const runtime = 'edge';
import { NextResponse } from "next/server";
import { allGames as games } from "@/data/games";
export async function GET(){ return NextResponse.json({ games, count: games.length }, { headers: { "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" } }); }
