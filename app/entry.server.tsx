import * as Sentry from "@sentry/react-router";
import { createReadableStreamFromReadable } from "@react-router/node";
import { renderToPipeableStream } from "react-dom/server";
import { ServerRouter, type HandleErrorFunction } from "react-router";

import { SENTRY_DSN } from "@/lib/shared/sentry";

Sentry.init({ dsn: SENTRY_DSN, enabled: process.env.NODE_ENV === "production" });

export const streamTimeout = 5_000;

export default Sentry.createSentryHandleRequest({
  ServerRouter,
  renderToPipeableStream,
  createReadableStreamFromReadable,
});

export const handleError: HandleErrorFunction = Sentry.createSentryHandleError({
  logErrors: true,
});
