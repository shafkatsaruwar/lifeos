"use client";

import { Plus, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { isLifeOSIosShell } from "@/lib/firebase";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
const HIDDEN_KEY = "lifeos-install-hidden";

const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** How to put LifeOS on the Home Screen. Only in a phone's browser, and only until it's closed or done. */
export function InstallGuide({ always = false }: { always?: boolean }) {
  const [phone, setPhone] = useState<"iphone" | "android" | null>(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    if (isInstalled() || isLifeOSIosShell()) return;
    let hidden = false;
    try {
      hidden = localStorage.getItem(HIDDEN_KEY) === "1";
    } catch {
      // Private browsing. Showing it is fine.
    }
    if (hidden && !always) return;
    // An iPad says it's a Mac, but Macs don't have touch screens.
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    setPhone(apple ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : null);
    const keep = (event: Event) => {
      event.preventDefault();
      setInstall(event as InstallPrompt);
    };
    const done = () => setPhone(null);
    window.addEventListener("beforeinstallprompt", keep);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", keep);
      window.removeEventListener("appinstalled", done);
    };
  }, [always]);

  if (!phone) return null;
  const close = () => {
    try {
      localStorage.setItem(HIDDEN_KEY, "1");
    } catch {
      // It comes back next time, that's all.
    }
    setPhone(null);
  };
  return (
    <section className="install-guide" aria-labelledby="install-title">
      <div>
        <strong id="install-title">Put LifeOS on your Home Screen</strong>
        {always ? null : <button type="button" className="install-close" onClick={close} aria-label="Hide this"><X size={18} aria-hidden /></button>}
      </div>
      {install ? (
        <button type="button" className="primary" onClick={() => void install.prompt()}>Install LifeOS</button>
      ) : (
        <details>
          <summary>Show me how. It takes 10 seconds.</summary>
          {phone === "iphone" ? (
            <ol>
              <li>Tap <b><Share size={16} aria-hidden /> Share</b> in your browser. It may be under the three dots.</li>
              <li>Tap <b><Plus size={16} aria-hidden /> Add to Home Screen</b>. Scroll down if you don&apos;t see it.</li>
              <li>Tap <b>Add</b>.</li>
            </ol>
          ) : (
            <ol>
              <li>Tap the three dots in your browser.</li>
              <li>Tap <b>Add to Home screen</b> or <b>Install app</b>.</li>
            </ol>
          )}
        </details>
      )}
    </section>
  );
}
