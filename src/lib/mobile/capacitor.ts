"use client";

import { Capacitor } from "@capacitor/core";

export const APP_URL_SCHEME = "com.koalify.app";

export function isNativePlatform(): boolean {
  try {
    return typeof window !== "undefined" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === "android"
    );
  } catch {
    return false;
  }
}

/**
 * Returns the appropriate OAuth / password-reset redirect URL for the current platform.
 * Native Android uses the custom app scheme so links reopen Koalify directly.
 */
export function getAuthRedirectUrl(nextPath: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  if (isNativePlatform()) {
    return `${APP_URL_SCHEME}://auth/callback?next=${encodeURIComponent(nextPath)}`;
  }
  return `${window.location.origin}${nextPath}`;
}

export interface PickedNativeImage {
  dataUrl: string;
  format: string;
}

/**
 * Opens the native Android Camera / Gallery prompt and returns a compressed data URL.
 * Returns null if the user cancels the picker.
 */
export async function pickNativeImage(
  headerLabel = "Select Photo"
): Promise<PickedNativeImage | null> {
  if (!isNativePlatform()) return null;

  const { Camera, CameraResultType, CameraSource } = await import(
    "@capacitor/camera"
  );

  try {
    const photo = await Camera.getPhoto({
      quality: 85,
      width: 1200,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Prompt,
      promptLabelHeader: headerLabel,
      promptLabelPhoto: "Choose from Gallery",
      promptLabelPicture: "Take Photo",
      promptLabelCancel: "Cancel",
    });

    if (!photo.dataUrl) return null;
    return {
      dataUrl: photo.dataUrl,
      format: photo.format || "jpeg",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes("cancel") || msg.includes("no image picked")) {
      return null;
    }
    throw err;
  }
}

/**
 * Converts a data URL into a browser File object so existing upload pipelines
 * (e.g., Excuse Slip uploader) can process camera captures seamlessly.
 */
export async function dataUrlToFile(
  dataUrl: string,
  filename: string
): Promise<File> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], filename, {
    type: blob.type || "image/jpeg",
  });
}

/**
 * Writes an exported Excel SpreadsheetML file to Android app cache and opens
 * the native Android Share / Save sheet (works on Android 10–16 with no storage permission prompts).
 */
export async function saveAndShareExcelOnNative(
  xmlContent: string,
  filename: string
): Promise<boolean> {
  if (!isNativePlatform()) return false;

  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);

  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const written = await Filesystem.writeFile({
    path: safeName,
    data: xmlContent,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });

  await Share.share({
    title: safeName,
    text: "Koalify Official Class Record (.xls)",
    url: written.uri,
    dialogTitle: "Save or Share Class Record",
  });

  return true;
}

let localNotificationCounter = 1000;

/**
 * Displays a native Android notification in the system tray (e.g., when a
 * Supabase Realtime notification arrives while the app is open).
 */
export async function showNativeLocalNotification(
  title: string,
  body: string
): Promise<void> {
  if (!isNativePlatform()) return;

  try {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== "granted") return;
    }

    localNotificationCounter += 1;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: localNotificationCounter,
          title,
          body,
          schedule: { at: new Date(Date.now() + 150) },
          smallIcon: "ic_launcher",
        },
      ],
    });
  } catch (err) {
    console.warn("[mobile] Local notification failed:", err);
  }
}

export const FCM_TOKEN_STORAGE_KEY = "koalify_fcm_token";

/**
 * Registers the device for Firebase Cloud Messaging (FCM) push notifications.
 * Fails gracefully if `google-services.json` is not present or permission is denied.
 */
export async function initNativePushNotifications(options?: {
  onToken?: (token: string) => void;
  onAction?: (data: Record<string, unknown>) => void;
}): Promise<() => void> {
  if (!isNativePlatform()) return () => {};

  const removers: Array<() => Promise<void>> = [];

  try {
    const { PushNotifications } = await import(
      "@capacitor/push-notifications"
    );

    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === "prompt") {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== "granted") {
      return () => {};
    }

    const regHandle = await PushNotifications.addListener(
      "registration",
      (token) => {
        try {
          localStorage.setItem(FCM_TOKEN_STORAGE_KEY, token.value);
        } catch {
          // ignore storage error
        }
        options?.onToken?.(token.value);
      }
    );
    removers.push(() => regHandle.remove());

    const errHandle = await PushNotifications.addListener(
      "registrationError",
      (err) => {
        console.warn("[mobile] Push registration error:", err);
      }
    );
    removers.push(() => errHandle.remove());

    const recvHandle = await PushNotifications.addListener(
      "pushNotificationReceived",
      (notification) => {
        const title = notification.title || "Koalify";
        const body = notification.body || "";
        if (title || body) {
          void showNativeLocalNotification(title, body);
        }
      }
    );
    removers.push(() => recvHandle.remove());

    const actionHandle = await PushNotifications.addListener(
      "pushNotificationActionPerformed",
      (action) => {
        const data =
          (action.notification.data as Record<string, unknown> | undefined) ??
          {};
        options?.onAction?.(data);
      }
    );
    removers.push(() => actionHandle.remove());

    await PushNotifications.register();
  } catch (err) {
    console.warn("[mobile] Push notification setup skipped:", err);
  }

  return () => {
    for (const remove of removers) {
      void remove();
    }
  };
}
