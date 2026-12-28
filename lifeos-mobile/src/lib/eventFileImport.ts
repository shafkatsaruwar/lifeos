import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import type { CalendarEvent } from "../types";
import { API_BASE } from "./api";
import { auth } from "./firebase";
import { toDateKey } from "./helpers";

export type EventFile = { name: string; mimeType: "image/jpeg" | "application/pdf"; base64: string };

const MAX_PDF_BYTES = 3 * 1024 * 1024;
const MAX_PHOTO_WIDTH = 1600;

/** Shrinks the photo on the phone and converts it to JPEG, so HEIC works too. */
async function photoFile(uri: string, width: number, name: string): Promise<EventFile> {
  const photo = await ImageManipulator.manipulateAsync(
    uri,
    width > MAX_PHOTO_WIDTH ? [{ resize: { width: MAX_PHOTO_WIDTH } }] : [],
    { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );
  if (!photo.base64) throw new Error("Could not open that photo.");
  return { name, mimeType: "image/jpeg", base64: photo.base64 };
}

export async function pickEventPhoto(): Promise<EventFile | null> {
  // The system photo picker only shares the photo you tap, so it needs no permission.
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  return photoFile(asset.uri, asset.width, "your photo");
}

export async function takeEventPhoto(): Promise<EventFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error("LifeOS can’t use the camera. Turn it on in the Settings app under LifeOS, or pick a photo instead.");
  }
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  return photoFile(asset.uri, asset.width, "your photo");
}

export async function pickEventPdf(): Promise<EventFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: "application/pdf",
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  if ((asset.size ?? 0) > MAX_PDF_BYTES) {
    throw new Error("That PDF is over 3 MB. Try a smaller one, or a screenshot of the page with the dates.");
  }
  const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
  return { name: asset.name, mimeType: "application/pdf", base64 };
}

/** Sends the file to POST /api/calendar-import. Nothing is added to the calendar here. */
export async function extractEventsFromFile(file: EventFile): Promise<CalendarEvent[]> {
  const token = await auth?.currentUser?.getIdToken();
  if (!token) throw new Error("Sign in first.");
  const response = await fetch(`${API_BASE}/api/calendar-import`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ mimeType: file.mimeType, base64: file.base64, today: toDateKey(new Date()) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Could not read that file. Try again in a moment.");
  return data.events;
}
