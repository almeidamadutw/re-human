"use client";

import { useEffect, type ComponentProps } from "react";

type HubAction = "workspace" | "support";
type HubStatus = "ready" | "unavailable";

function notifyHub(action: HubAction | HubStatus, origin: string) {
  if (window.parent === window) return false;
  window.parent.postMessage({ type: `ceo-club-hub:${action}` }, origin);
  return true;
}

type HubLinkProps = ComponentProps<"a"> & { href: string; hubAction?: HubAction };

export function HubLink({ href, hubAction = "workspace", onClick, ...props }: HubLinkProps) {
  return (
    <a {...props} href={href} onClick={(event) => {
      onClick?.(event);
      if (!event.defaultPrevented && event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
        notifyHub(hubAction, new URL(href).origin)) {
        event.preventDefault();
      }
    }} />
  );
}

export function HubFrameStatus({ origin, action }: { origin: string; action: "workspace" | HubStatus }) {
  useEffect(() => { notifyHub(action, origin); }, [action, origin]);
  return null;
}
