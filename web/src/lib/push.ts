import { supabase } from "./supabase";

// Public half of the VAPID pair; the private half is the VAPID_KEYS Edge Function secret.
const VAPID_PUBLIC = "BIZ1TFbW2t4ynXwp8du2LU5HqYYbGVjd24hyBSOg7bardAzO1uRti-gSuGdTxFp6O2SutNoPTPPiNbDLIO5y30g";
const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function save(sub: PushSubscription) {
  const { endpoint, keys } = sub.toJSON();
  const { error } = await supabase.from("push_subscriptions").upsert({ endpoint, p256dh: keys!.p256dh, auth: keys!.auth });
  if (error) throw error;
}

let saved = false; // once per app open is enough

// True when the 10 pm prompt should show. iOS only exposes PushManager to the home-screen app.
export async function needsPush(): Promise<boolean> {
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return false;
  if (Notification.permission === "denied") return false;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (Notification.permission === "granted" && sub) {
    if (!saved) {
      saved = true; // set before the await, so a second mount doesn't save too
      await save(sub).catch((e) => { // re-save on every open: the push service may have rotated the address
        saved = false;
        throw e;
      });
    }
    return false;
  }
  return true;
}

// Must run from a tap: iOS only asks for permission inside a user gesture.
export async function enablePush(): Promise<boolean> {
  if ((await Notification.requestPermission()) !== "granted") return false;
  const reg = await navigator.serviceWorker.ready;
  await save(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(VAPID_PUBLIC) }));
  saved = true;
  return true;
}
