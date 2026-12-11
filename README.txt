LOL FRIENDS TRACKER - VERSION CON RANKING

REQUISITOS
- Node.js instalado.
- Una clave de Riot Developer Portal.

INSTALACION
1. Descomprime la carpeta.
2. Abre PowerShell en la carpeta que contiene package.json.
3. Ejecuta: npm install
4. Copia .env.example y llama a la copia .env.local.
5. Edita .env.local y deja esta linea con tu clave privada:
   RIOT_API_KEY=RGAPI-tu-clave
6. Ejecuta: npm run dev
7. Abre http://localhost:3000

IMPORTANTE
- Nunca compartas .env.local ni subas ese archivo a internet.
- La web guarda los jugadores y el historial de LP en el almacenamiento local del navegador.
- El ranking usa Solo/Duo. Puedes elegir EUW o EUNE al añadir cada cuenta.
- Riot API devuelve el rango y los LP actuales, pero no el LP exacto ganado/perdido en cada partida histórica.
- La web calcula cambios entre actualizaciones. Si solo se detecta una nueva partida Solo/Duo y el jugador sigue en la misma división, muestra el cambio en esa partida. Si hay varias partidas, muestra el total acumulado. Si cambia de división, no atribuye una cifra para evitar datos engañosos.
