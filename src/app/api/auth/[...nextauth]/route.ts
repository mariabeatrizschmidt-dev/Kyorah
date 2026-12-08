
import { NextRequest } from "next/server";
import { handlers } from "@/auth";

type AuthHandler = (request: NextRequest) => Promise<Response>;

const PRODUCTION_HOST = "kyorah.evoriancore.me";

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

    if (
      !forwardedHost &&
      forwardedProto !== "http" &&
      forwardedProto !== "https"
    ) {
      return handler(request);
    }

    const forwardedUrl = new URL(request.url);

    if (forwardedHost) {
      let hostUrl: URL;

      try {
        hostUrl = new URL(`http://${forwardedHost}`);
      } catch {
        return new Response("Invalid forwarded host", { status: 400 });
      }

      if (
        hostUrl.username ||
        hostUrl.password ||
        hostUrl.pathname !== "/" ||
        hostUrl.search ||
        hostUrl.hash
      ) {
        return new Response("Invalid forwarded host", { status: 400 });
      }

      const hostname = hostUrl.hostname.toLowerCase();
      const isOriginalHost =
        hostUrl.host.toLowerCase() === forwardedUrl.host.toLowerCase();

      const isProductionHost =
        hostname === PRODUCTION_HOST &&
        (hostUrl.port === "" || hostUrl.port === "443");

      const isDevelopmentTunnel =
        process.env.NODE_ENV !== "production" &&
        hostname.endsWith(".trycloudflare.com") &&
        hostUrl.port === "";

      if (
        !isOriginalHost &&
        !isProductionHost &&
        !isDevelopmentTunnel
      ) {
        return new Response("Untrusted forwarded host", { status: 400 });
      }

      if (
        isProductionHost &&
        forwardedProto !== "https"
      ) {
        return new Response("HTTPS required for production host", {
          status: 400,
        });
      }

      forwardedUrl.host = hostUrl.host;
    }

    if (forwardedProto === "http" || forwardedProto === "https") {
      forwardedUrl.protocol = `${forwardedProto}:`;
    }

    return handler(new NextRequest(forwardedUrl, request));
  };
}

export const GET = withForwardedOrigin(handlers.GET);
export const POST = withForwardedOrigin(handlers.POST);
