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
      return env.ASSETS.fetch(
        new Request(url.toString(), {
          method: "GET",
          headers: request.headers,
        }),
      );
    }

    if (url.pathname.startsWith("/api/")) {
      if (url.pathname === "/api/refresh") {
        return Response.json(
          { error: "Atualização desativada no Worker. Reprocesse os PDFs localmente e publique os dados atualizados." },
          { status: 405 },
        );
      }
      return Response.json({ error: "Not Found" }, { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
};
