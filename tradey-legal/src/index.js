// Serves the three Meta legal URLs on tradey.cloud from the pages on mrsoftware.dk.
// Any other path stays off this worker so the Tradey app keeps the rest of the hostname.
const pages = ["/privacy-policy", "/terms-of-service", "/data-deletion"];
const origin = "https://mrsoftware.dk";

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    const bare = incoming.pathname.replace(/\/+$/, "") || "/";
    const allowed = pages.some((page) => bare === page || bare.startsWith(`${page}/`));
    if (!allowed) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

    const pathname = pages.includes(bare) ? `${bare}/` : incoming.pathname;
    const upstream = await fetch(new URL(`${pathname}${incoming.search}`, origin), {
      method: "GET",
      redirect: "follow",
      headers: { accept: request.headers.get("accept") || "text/html" },
    });
    const type = upstream.headers.get("content-type") || "";
    if (!type.includes("text/html")) {
      return new Response(upstream.body, { status: upstream.status, headers: { "content-type": type } });
    }
    const html = (await upstream.text())
      .replaceAll('href="/', `href="${origin}/`)
      .replaceAll('src="/', `src="${origin}/`);
    return new Response(html, {
      status: upstream.status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=300",
      },
    });
  },
};
