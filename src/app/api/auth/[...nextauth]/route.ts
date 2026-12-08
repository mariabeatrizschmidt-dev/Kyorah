import { NextRequest } from "next/server";
import { handlers } from "@/auth";

type AuthHandler = (request: NextRequest) => Promise<Response>;

function withForwardedOrigin(handler: AuthHandler): AuthHandler {
  return async (request) => {
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      .trim();
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      .trim()
      .toLowerCase();

    if (!forwardedHost && forwardedProto !== "http" && forwardedProto !== "https") {
      return handler(request);
    }

    const forwardedUrl = new URL(request.url);
    if (forwardedHost) {
      const hostUrl = new URL(`http://${forwardedHost}`);
      if (
        hostUrl.username ||
        hostUrl.password ||
        hostUrl.pathname !== "/" ||
        hostUrl.search ||
        hostUrl.hash
      ) {
        return new Response("Invalid forwarded host", { status: 400 });
      }
      if (
        hostUrl.host !== forwardedUrl.host &&
        !hostUrl.hostname.endsWith(".trycloudflare.com")
      ) {
        return new Response("Untrusted forwarded host", { status: 400 });
      }
      forwardedUrl.host = hostUrl.host;
      forwardedUrl.port = hostUrl.port;
    }
    if (forwardedProto === "http" || forwardedProto === "https") {
      forwardedUrl.protocol = `${forwardedProto}:`;
    }

    return handler(new NextRequest(forwardedUrl, request));
  };
}

export const GET = withForwardedOrigin(handlers.GET);
export const POST = withForwardedOrigin(handlers.POST);
