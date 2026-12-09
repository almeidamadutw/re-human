import "server-only";

import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { hubUrl } from "./hub-config";

type FrameMessage =
  | { type: "ceo-club-hub:authorize"; challenge: string; state: string }
  | { type: "ceo-club-hub:unavailable" };

export function hubFrameResponse(message: FrameMessage) {
  const hubOrigin = hubUrl("/").origin;
  const nonce = randomBytes(18).toString("base64url");
  const payload = JSON.stringify(message).replace(/</g, "\\u003c");
  const script = `if (window.parent !== window) window.parent.postMessage(${payload}, ${JSON.stringify(hubOrigin)});`;
  const status = message.type === "ceo-club-hub:authorize"
    ? "Abrindo o RE-HUMAN…"
    : "Não foi possível abrir o RE-HUMAN pelo Hub.";

  return new NextResponse(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>RE-HUMAN</title><p role="status">${status}</p><script nonce="${nonce}">${script}</script></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors ${hubOrigin}`,
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
