"use client";

import { useEffect, useState } from "react";
import { Button, Icon, type IconName } from "@/components/m3";
import { isPushDeviceOn, sendTestPush, subscribePush, unsubscribePush } from "@/app/(app)/settings/push-actions";

type State = "checking" | "unsupported" | "install" | "blocked" | "off" | "on";

const isAppleMobile = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** The VAPID public key (base64url) as the bytes PushManager wants. */
function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const b64 = (key + "=".repeat((4 - (key.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/**
 * On only when the browser has a subscription for the server's current key and the server has
 * it too. The browser keeps its subscription when the server forgets it (turned off
 * everywhere, a new server key, or the push service said it was gone), and a test would then
 * find no device.
 */
async function isOn(publicKey: string): Promise<boolean> {
  if (Notification.permission !== "granted") return false;
  const sub = await currentSubscription();
  if (!sub) return false;
  const key = sub.options.applicationServerKey;
  if (key && !sameBytes(new Uint8Array(key), keyBytes(publicKey))) return false;
  return isPushDeviceOn(sub.endpoint).catch(() => true);
}

const STATUS: Record<Exclude<State, "checking">, { icon: IconName; text: string }> = {
  on: { icon: "check_circle", text: "On for this device." },
  off: { icon: "notifications", text: "Off for this device." },
  blocked: { icon: "do_not_disturb_on", text: "Notifications are blocked for this site. Allow them in your browser's site settings, then come back here." },
  install: { icon: "info", text: "On iPhone and iPad, add OtterSchedule to your Home Screen first (Share → Add to Home Screen), then open it from there and turn notifications on." },
  unsupported: { icon: "info", text: "This browser can't show notifications." },
};

/** Turns push notifications on or off for the browser or phone in hand, and sends a test. */
export function PushDevice({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      let next: State;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        next = isAppleMobile() && !installed() ? "install" : "unsupported";
      } else if (Notification.permission === "denied") next = "blocked";
      else next = (await isOn(publicKey)) ? "on" : "off";
      if (live) setState(next);
    })();
    return () => {
      live = false;
    };
  }, [publicKey]);

  async function turnOn() {
    setBusy(true);
    setNote(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const key = keyBytes(publicKey);
      let sub = await reg.pushManager.getSubscription();
      // A subscription made with an older server key cannot be used: start over.
      const old = sub?.options.applicationServerKey;
      if (sub && old && !sameBytes(new Uint8Array(old), key)) {
        await sub.unsubscribe();
        sub = null;
      }
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const r = await subscribePush(sub.toJSON());
      if (!r.ok) {
        await sub.unsubscribe();
        setNote({ ok: false, text: r.message ?? "Could not turn notifications on." });
        return;
      }
      setState("on");
    } catch {
      setNote({ ok: false, text: "Could not turn notifications on in this browser." });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setNote(null);
    try {
      const sub = await currentSubscription();
      if (sub) {
        await unsubscribePush(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const sub = await currentSubscription();
      const r = await sendTestPush(sub?.endpoint);
      setNote({ ok: r.ok, text: r.message });
      if (r.thisDevice === false || !sub) setState("off");
    } catch {
      setNote({ ok: false, text: "Not sent: the server couldn't be reached." });
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking") return <p className="text-body-m text-on-surface-variant">Checking this device…</p>;
  const status = STATUS[state];
  return (
    <div className="space-y-3" data-testid="push-device" data-state={state}>
      <p className="flex items-start gap-2 text-body-m text-on-surface">
        <Icon name={status.icon} className={state === "on" ? "shrink-0 text-success" : "shrink-0 text-on-surface-variant"} />
        <span>{status.text}</span>
      </p>
      {(state === "on" || state === "off") && (
        <div className="flex flex-wrap gap-2">
          {state === "off" ? (
            <Button variant="tonal" icon="notifications" onClick={turnOn} disabled={busy}>
              Turn on for this device
            </Button>
          ) : (
            <>
              <Button variant="outlined" onClick={turnOff} disabled={busy}>
                Turn off for this device
              </Button>
              <Button variant="text" icon="send" onClick={test} disabled={busy}>
                Send a test
              </Button>
            </>
          )}
        </div>
      )}
      {note && (
        <p role={note.ok ? "status" : "alert"} className={note.ok ? "text-body-m text-on-surface-variant" : "text-body-m text-error"}>
          {note.text}
        </p>
      )}
    </div>
  );
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
