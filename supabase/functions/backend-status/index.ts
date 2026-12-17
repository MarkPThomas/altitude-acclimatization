// @ts-nocheck Public status probe: tells the client whether a backend is
// deployed and which providers are wired server-side. Booleans only —
// never secret values, never user data, no auth required.
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "apikey, authorization, content-type",
  "access-control-allow-methods": "GET, OPTIONS",
};
Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const body = {
    ok: true,
    providers: {
      strava: !!(Deno.env.get("STRAVA_CLIENT_ID") && Deno.env.get("STRAVA_CLIENT_SECRET")),
      garmin: false, // key store + endpoint mapping not wired yet
    },
  };
  return new Response(JSON.stringify(body), {
    headers: { ...cors, "content-type": "application/json" },
  });
});
