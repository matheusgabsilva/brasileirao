export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { Allow: "GET" },
        });
      }

      console.log(JSON.stringify({ event: "api_request", path: url.pathname, method: request.method, status: 200 }));
      return Response.json({ status: "ok", data_ready: true });
    }

    if (url.pathname === "/api/validacao") {
      if (request.method !== "GET") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: { Allow: "GET" },
        });
      }

      url.pathname = "/data/validacao.json";
      const resp = await env.ASSETS.fetch(
        new Request(url.toString(), {
          method: "GET",
          headers: request.headers,
        }),
      );
      console.log(JSON.stringify({ event: "api_request", path: "/api/validacao", method: request.method, status: resp.status }));
      return resp;
    }

    if (url.pathname.startsWith("/api/")) {
      if (url.pathname === "/api/refresh") {
        console.log(JSON.stringify({ event: "api_blocked", path: url.pathname, method: request.method, status: 405 }));
        return Response.json(
          { error: "Atualização desativada no Worker. Reprocesse os PDFs localmente e publique os dados atualizados." },
          { status: 405 },
        );
      }
      console.log(JSON.stringify({ event: "api_not_found", path: url.pathname, method: request.method, status: 404 }));
      return Response.json({ error: "Not Found" }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
};
