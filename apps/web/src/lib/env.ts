export const SERVER_URL = (process.env.NEXT_PUBLIC_CLAUDIX_SERVER_URL ?? "http://127.0.0.1:4317").replace(/\/$/, "");
export const WS_URL = SERVER_URL.replace(/^http/, "ws");
