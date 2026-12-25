"use client";
import { useEffect } from "react";
// Native navigation remains available until React has attached to the document.
export function Enhance({ home, scan, rotation }: { home: boolean; scan: boolean; rotation?: string }) {
  useEffect(() => {
    if (!rotation) return;
    // An offline visit can retry on the next page load. The server owns expiry.
    void fetch("/submit", {
      method: "POST",
      body: new URLSearchParams({ _op: "rotate", _csrf: rotation }),
      credentials: "same-origin",
      redirect: "error",
    }).catch(() => {});
  }, [rotation]);
  useEffect(() => {
    for (const name of ["enhance", ...(home ? ["bulb"] : []), ...(scan ? ["qr", "scan"] : [])]) {
      if (document.querySelector('script[src="/' + name + '.js"]')) continue;
      const script = document.createElement("script");
      script.async = false;
      script.src = "/" + name + ".js";
      document.body.appendChild(script);
    }
  }, [home, scan]);
  useEffect(() => {
    const main = document.querySelector<HTMLElement>("main[data-public]");
    if (!main) return;
    const controller = new AbortController();
    void import("./public-view")
      .then(({ enhancePublic }) => {
        if (!controller.signal.aborted) enhancePublic(main, controller.signal);
      })
      .catch(() => controller.abort());
    return () => controller.abort();
  }, []);
  return null;
}
