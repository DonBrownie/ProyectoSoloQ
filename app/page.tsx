"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Rank = { tier:string; division:string; leaguePoints:number; wins:number; losses:number } | null;
type Match = { id:string; champion:string; win:boolean; kills:number; deaths:number; assists:number; gameCreation:number; gameDuration:number; queueId:number; lpChange:number|null };
type Player = { gameName:string; tagLine:string; platform:"EUW"|"EUNE"; soloRank:Rank; flexRank:Rank; matches:Match[]; lpBatch?:{delta:number;games:number}; loading?:boolean; error?:string };
const STORAGE_KEY = "lol-friends-tracker-v1";
const TIER_ORDER:Record<string,number> = {IRON:0,BRONZE:1,SILVER:2,GOLD:3,PLATINUM:4,EMERALD:5,DIAMOND:6,MASTER:7,GRANDMASTER:8,CHALLENGER:9};
const DIVISION_ORDER:Record<string,number> = {IV:0,III:1,II:2,I:3};

function rankScore(rank:Rank) {
  if (!rank) return -1;
  const tier = TIER_ORDER[rank.tier] ?? -1;
  if (tier < 0) return -1;
  if (tier >= 7) return tier * 400 + rank.leaguePoints;
  return tier * 400 + (DIVISION_ORDER[rank.division] ?? 0) * 100 + rank.leaguePoints;
}
function rankLabel(rank:Rank) {
  if (!rank) return "Sin clasificatoria";
  return `${rank.tier} ${rank.division} · ${rank.leaguePoints} LP`;
}
function timeAgo(timestamp:number) {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 60) return `Hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} h`;
  return `Hace ${Math.floor(hours / 24)} días`;
}
function queueName(id:number) {
  if (id === 420) return "Ranked Solo/Duo";
  if (id === 440) return "Ranked Flexible";
  if (id === 450) return "ARAM";
  if (id === 400 || id === 430) return "Normal";
  return `Cola ${id}`;
}
function applyLpTracking(previous:Player|undefined, data:any):Player {
  const nextMatches:Match[] = data.matches || [];
  if (!previous?.soloRank || !data.soloRank) return {...data,matches:nextMatches,lpBatch:undefined};
  const oldIds = new Set(previous.matches.map(m=>m.id));
  const newRanked = nextMatches.filter(m=>m.queueId===420 && !oldIds.has(m.id));
  const sameDivision = data.soloRank.tier === previous.soloRank.tier && data.soloRank.division === previous.soloRank.division;
  if (!sameDivision) return {...data,matches:nextMatches,lpBatch:undefined};
  if (newRanked.length === 1) {
    const delta = data.soloRank.leaguePoints - previous.soloRank.leaguePoints;
    nextMatches.forEach(m=>{ if(m.id===newRanked[0].id) m.lpChange=delta; });
    return {...data,matches:nextMatches,lpBatch:undefined};
  }
  if (newRanked.length > 1) {
    const delta = data.soloRank.leaguePoints - previous.soloRank.leaguePoints;
    return {...data,matches:nextMatches,lpBatch:{delta,games:newRanked.length}};
  }
  return {...data,matches:nextMatches,lpBatch:undefined};
}

export default function Home() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [gameName, setGameName] = useState("");
  const [tagLine, setTagLine] = useState("EUW");
  const [platform, setPlatform] = useState<"EUW"|"EUNE">("EUW");
  const [ready, setReady] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    try { const saved = localStorage.getItem(STORAGE_KEY); if (saved) setPlayers(JSON.parse(saved)); } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, JSON.stringify(players.map(({loading,error,...p}) => p)));
  }, [players, ready]);

  const refreshPlayer = useCallback(async (name:string, tag:string, server?:"EUW"|"EUNE") => {
    const existing = players.find(p=>p.gameName===name && p.tagLine===tag);
    const selectedPlatform = server || existing?.platform || "EUW";
    setPlayers(current => current.map(p => p.gameName === name && p.tagLine === tag ? {...p,loading:true,error:undefined} : p));
    try {
      const response = await fetch("/api/track", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({gameName:name,tagLine:tag,platform:selectedPlatform})});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No se pudieron cargar las partidas.");
      setPlayers(current => current.map(p => p.gameName === name && p.tagLine === tag ? {...applyLpTracking(p,data),loading:false,error:undefined} : p));
    } catch (e) {
      setPlayers(current => current.map(p => p.gameName === name && p.tagLine === tag ? {...p,loading:false,error:e instanceof Error ? e.message : "Error"} : p));
    }
  }, [players]);

  const addPlayer = async (e:React.FormEvent) => {
    e.preventDefault();
    const name=gameName.trim(), tag=tagLine.trim().replace(/^#/ ,"");
    if(!name||!tag)return;
    if(players.some(p=>p.gameName.toLowerCase()===name.toLowerCase()&&p.tagLine.toLowerCase()===tag.toLowerCase())){setNotice("Ese jugador ya está en la lista.");return;}
    setAdding(true);setNotice("");
    setPlayers(current=>[...current,{gameName:name,tagLine:tag,platform,soloRank:null,flexRank:null,matches:[],loading:true}]);
    setGameName("");
    try {
      const response=await fetch("/api/track",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({gameName:name,tagLine:tag,platform})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"No se pudo encontrar el jugador.");
      setPlayers(current=>current.map(p=>p.gameName===name&&p.tagLine===tag?{...data,lpBatch:undefined,loading:false}:p));
    } catch(e) {
      setPlayers(current=>current.map(p=>p.gameName===name&&p.tagLine===tag?{...p,loading:false,error:e instanceof Error?e.message:"Error"}:p));
    } finally {setAdding(false);}
  };

  const rankedPlayers=useMemo(()=>[...players].sort((a,b)=>rankScore(b.soloRank)-rankScore(a.soloRank)),[players]);
  const totals=useMemo(()=>{const all=players.flatMap(p=>p.matches);const wins=all.filter(m=>m.win).length;return{games:all.length,wins};},[players]);

  return <main className="shell">
    <header className="top"><div className="brand"><div className="crest">⚔</div><div><div className="eyebrow">SUMMONER SOCIAL</div><h1>LoL Friends Tracker</h1></div></div><div className="server">EUROPE · EUW / EUNE</div></header>
    <section className="hero"><div className="eyebrow">TU GRUPO, SUS PARTIDAS</div><h2>¿Quién está dominando la Grieta?</h2><p>Añade los Riot ID de tus amigos y compara su rango Solo/Dúo, sus LP y sus últimas partidas. Los datos se consultan mediante la API oficial de Riot.</p></section>
    <section className="stats"><div className="stat"><span>JUGADORES</span><strong>{players.length}</strong></div><div className="stat"><span>PARTIDAS CARGADAS</span><strong>{totals.games}</strong></div><div className="stat"><span>VICTORIAS DEL GRUPO</span><strong className="win">{totals.wins}</strong></div></section>
    <section className="panel"><div className="panel-head"><h3>Añadir un amigo</h3><span className="muted">Riot ID</span></div>
      <form className="add-form" onSubmit={addPlayer}><input className="field" placeholder="Nombre del jugador" value={gameName} onChange={e=>setGameName(e.target.value)} maxLength={64}/><input className="field" placeholder="Etiqueta (EUW)" value={tagLine} onChange={e=>setTagLine(e.target.value)} maxLength={16}/><select className="field" value={platform} onChange={e=>setPlatform(e.target.value as "EUW"|"EUNE")}><option value="EUW">Servidor EUW</option><option value="EUNE">Servidor EUNE</option></select><button className="btn" disabled={adding}>{adding?"Consultando…":"＋ Añadir jugador"}</button></form>
      <p className="hint">Ejemplo: Jugador123 · EUW. Selecciona el servidor donde juega esa cuenta; la etiqueta del Riot ID no siempre identifica el servidor.</p>
      {notice&&<p className="error">{notice}</p>}
      <div className="notice">El rango y los LP actuales vienen de Riot. Los cambios de LP se calculan entre actualizaciones: si solo hay una nueva partida Solo/Dúo, se asignan a esa partida; si hay varias, se muestra el cambio acumulado sin inventar un desglose. La API no ofrece el LP histórico exacto de cada partida.</div>
    </section>
    <div className="panel-head"><h3>Clasificación · Solo/Dúo</h3><button className="btn secondary" onClick={()=>rankedPlayers.forEach(p=>refreshPlayer(p.gameName,p.tagLine,p.platform))} disabled={players.length===0||players.some(p=>p.loading)}>↻ Actualizar todos</button></div>
    {players.length===0?<div className="empty"><div style={{fontSize:30,marginBottom:8}}>🏆</div><b>Aún no has añadido a nadie</b><p className="muted">Añade el primer Riot ID para construir la clasificación.</p></div>:<>
      <div className="ranking">{rankedPlayers.map((p,i)=><div className="rank-row" key={`${p.gameName}#${p.tagLine}`}><div className="rank-position">{i+1}</div><div className="rank-player"><b>{p.gameName}</b><small>#{p.tagLine} · {p.platform}</small></div><div className="rank-tier"><b>{rankLabel(p.soloRank)}</b><small>{p.soloRank?`${p.soloRank.wins}V / ${p.soloRank.losses}D`:"Sin rango Solo/Dúo"}</small></div></div>)}</div>
      <div className="players">{players.map((p,i)=>{const wins=p.matches.filter(m=>m.win).length,losses=p.matches.length-wins,wr=p.matches.length?Math.round(wins/p.matches.length*100):0;return <article className="player-card" key={`${p.gameName}#${p.tagLine}`}>
        <div className="player-head"><div><div className="player-name">{p.gameName}</div><div className="player-tag">#{p.tagLine} · {p.platform}</div><div className="player-rank">{rankLabel(p.soloRank)}</div></div><button className="remove" title="Eliminar jugador" onClick={()=>setPlayers(current=>current.filter((_,idx)=>idx!==i))}>×</button></div>
        <div className="record"><div><b className="win">{wins}W</b><small>VICTORIAS</small></div><div><b className="loss">{losses}L</b><small>DERROTAS</small></div><div><b>{wr}%</b><small>WINRATE</small></div></div>
        {p.flexRank&&<p className="muted">Flex: {rankLabel(p.flexRank)}</p>}
        {p.lpBatch&&<p className={p.lpBatch.delta>=0?"lp-positive":"lp-negative"}>Cambio desde la última actualización: {p.lpBatch.delta>0?"+":""}{p.lpBatch.delta} LP en {p.lpBatch.games} partidas Solo/Dúo (acumulado).</p>}
        {p.loading&&<p className="muted">Consultando Riot API…</p>}
        {p.error&&<><p className="error">{p.error}</p><button className="btn secondary" onClick={()=>refreshPlayer(p.gameName,p.tagLine,p.platform)}>Reintentar</button></>}
        {p.matches.length>0&&<div className="matches">{p.matches.map(m=><div className="match" key={m.id}><div className="match-left"><span className={`pill ${m.win?"win":"loss"}`}>{m.win?"VICTORIA":"DERROTA"}</span><div><b>{m.champion}</b><div className="muted">{queueName(m.queueId)} · {m.kills}/{m.deaths}/{m.assists}</div>{m.queueId===420&&m.lpChange!==null&&<div className={m.lpChange>=0?"lp-positive":"lp-negative"}>{m.lpChange>0?"+":""}{m.lpChange} LP</div>}</div></div><span className="muted">{timeAgo(m.gameCreation)}</span></div>)}</div>}
        {!p.loading&&!p.error&&p.matches.length===0&&<p className="muted">No hay partidas recientes disponibles.</p>}
        <button className="btn secondary" style={{width:"100%",marginTop:13}} onClick={()=>refreshPlayer(p.gameName,p.tagLine,p.platform)} disabled={p.loading}>↻ Actualizar rango y partidas</button>
      </article>})}</div>
    </>}
    <div className="footer">LoL Friends Tracker · Proyecto personal no oficial · No afiliado a Riot Games</div>
  </main>;
}
