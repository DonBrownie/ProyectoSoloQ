import { NextRequest, NextResponse } from "next/server";

const API_KEY = process.env.RIOT_API_KEY;
const REGIONAL_HOST = "https://europe.api.riotgames.com";
const PLATFORM_HOSTS: Record<string, string> = {
  EUW: "https://euw1.api.riotgames.com",
  EUNE: "https://eun1.api.riotgames.com",
};

async function riotGet(url: string) {
  if (!API_KEY) throw new Error("Falta RIOT_API_KEY en .env.local");
  const response = await fetch(url, {
    headers: { "X-Riot-Token": API_KEY },
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.text();
    if (response.status === 403) throw new Error("Riot ha rechazado la clave (403). Comprueba que sigue activa y que tiene permisos para League-V4.");
    if (response.status === 404) throw new Error("No se ha encontrado ese Riot ID o no hay datos de clasificatoria.");
    if (response.status === 429) throw new Error("Límite de peticiones alcanzado. Espera un poco y vuelve a intentarlo.");
    throw new Error(`Riot API respondió ${response.status}: ${body.slice(0, 180)}`);
  }
  return response.json();
}

export async function POST(request: NextRequest) {
  try {
    const { gameName, tagLine, platform = "EUW" } = await request.json();
    if (typeof gameName !== "string" || typeof tagLine !== "string" || !gameName.trim() || !tagLine.trim()) {
      return NextResponse.json({ error: "Introduce el Riot ID y la etiqueta." }, { status: 400 });
    }
    if (!PLATFORM_HOSTS[platform]) {
      return NextResponse.json({ error: "Selecciona una región válida (EUW o EUNE)." }, { status: 400 });
    }

    const account = await riotGet(
      `${REGIONAL_HOST}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName.trim())}/${encodeURIComponent(tagLine.trim())}`
    );
    const platformHost = PLATFORM_HOSTS[platform];
    const [ids, entries] = await Promise.all([
      riotGet(`${REGIONAL_HOST}/lol/match/v5/matches/by-puuid/${encodeURIComponent(account.puuid)}/ids?start=0&count=10`),
      riotGet(`${platformHost}/lol/league/v4/entries/by-puuid/${encodeURIComponent(account.puuid)}`),
    ]);

    const solo = Array.isArray(entries) ? entries.find((entry: any) => entry.queueType === "RANKED_SOLO_5x5") : null;
    const flex = Array.isArray(entries) ? entries.find((entry: any) => entry.queueType === "RANKED_FLEX_SR") : null;
    const matches = [];
    for (const id of ids) {
      const match = await riotGet(`${REGIONAL_HOST}/lol/match/v5/matches/${encodeURIComponent(id)}`);
      const participant = match.info.participants.find((p: any) => p.puuid === account.puuid);
      if (!participant) continue;
      matches.push({
        id,
        champion: participant.championName,
        win: participant.win,
        kills: participant.kills,
        deaths: participant.deaths,
        assists: participant.assists,
        gameCreation: match.info.gameCreation,
        gameDuration: match.info.gameDuration,
        queueId: match.info.queueId,
        lpChange: null,
      });
    }

    const formatRank = (entry: any) => entry ? {
      tier: entry.tier,
      division: entry.rank,
      leaguePoints: entry.leaguePoints,
      wins: entry.wins,
      losses: entry.losses,
    } : null;

    return NextResponse.json({
      puuid: account.puuid,
      gameName: account.gameName,
      tagLine: account.tagLine,
      platform,
      soloRank: formatRank(solo),
      flexRank: formatRank(flex),
      matches,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
