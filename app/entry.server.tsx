import * as Sentry from "@sentry/react-router";
import { createReadableStreamFromReadable } from "@react-router/node";
import { renderToPipeableStream } from "react-dom/server";
import { isRouteErrorResponse, ServerRouter, type HandleErrorFunction } from "react-router";

import { SENTRY_DSN } from "@/lib/shared/sentry";

Sentry.init({ dsn: SENTRY_DSN, enabled: process.env.NODE_ENV === "production" });

export const streamTimeout = 5_000;

const sentryHandleRequest = Sentry.createSentryHandleRequest({
  ServerRouter,
  renderToPipeableStream,
  createReadableStreamFromReadable,
});

export default function handleRequest(
  ...args: Parameters<typeof sentryHandleRequest>
): ReturnType<typeof sentryHandleRequest> {
  const [request, responseStatusCode, responseHeaders] = args;
  if (request.method.toUpperCase() === "HEAD") {
    return Promise.resolve(
      new Response(null, { status: responseStatusCode, headers: responseHeaders }),
    );
  }
  return sentryHandleRequest(...args);
}

const sentryHandleError = Sentry.createSentryHandleError({ logErrors: true });

export const handleError: HandleErrorFunction = (error, args) => {
  if (isRouteErrorResponse(error) && error.status === 404) return;
  return sentryHandleError(error, args);
};
