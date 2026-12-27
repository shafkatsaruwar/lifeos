import * as ImagePicker from "expo-image-picker";

/**
 * Live camera only — a library photo doesn't count as proof.
 * Taking the photo is the proof. LifeOS doesn't check, save, or send it.
 */
export async function takeLiveProofPhoto(): Promise<boolean> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Camera permission is required for Focus Enforcer proof.");
  }

  const shot = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    quality: 0.7,
    exif: false,
    base64: false,
    cameraType: ImagePicker.CameraType.back,
  });
  return !shot.canceled && Boolean(shot.assets?.[0]?.uri);
}
