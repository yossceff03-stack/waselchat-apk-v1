const TARGET_SERVER = "https://waselchat-server.onrender.com";

export default {
  async fetch(request) {
    const incomingUrl = new URL(request.url);
    const targetOverride = request.headers.get("X-Wasel-Target");
    const base = targetOverride && targetOverride.startsWith("https://")
      ? targetOverride.replace(/\/+$/, "")
      : TARGET_SERVER;

    const destUrl = `${base}${incomingUrl.pathname}${incomingUrl.search}`;
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.set("X-Wasel-Proxy", "cf-relay");

    return fetch(destUrl, {
      method: request.method,
      headers,
      body: request.method !== "GET" && request.method !== "HEAD" ? request.body : undefined,
      redirect: "manual",
    });
  },
};
