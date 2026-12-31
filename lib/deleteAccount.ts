import { deleteUser, GoogleAuthProvider, OAuthProvider, reauthenticateWithPopup, type UserInfo } from "firebase/auth";
import { ref, set } from "firebase/database";
import { deleteObject, listAll, ref as storageRef, type StorageReference } from "firebase/storage";
import { clearUserId } from "./dataSync";
import { getClientAuth, getClientDatabase, getClientStorage } from "./firebase";

async function deleteFolder(folder: StorageReference): Promise<void> {
  const { items, prefixes } = await listAll(folder);
  await Promise.all([...items.map((item) => deleteObject(item)), ...prefixes.map(deleteFolder)]);
}

/**
 * Erases everything saved for the signed-in person, then the account itself. Asks them to sign in again
 * first, so a borrowed phone can't do it, and nothing is touched unless that works.
 */
export async function deleteAccount({ hasFiles }: { hasFiles: boolean }): Promise<void> {
  const user = getClientAuth()?.currentUser;
  const database = getClientDatabase();
  if (!user || !database) throw new Error("Sign in first.");

  const apple = user.providerData.some((item: UserInfo) => item.providerId === "apple.com");
  await reauthenticateWithPopup(user, apple ? new OAuthProvider("apple.com") : new GoogleAuthProvider());

  const storage = getClientStorage();
  if (storage) {
    try {
      await deleteFolder(storageRef(storage, `users/${user.uid}`));
    } catch (error) {
      // File storage may not be turned on at all. That only matters if they have files in it.
      if (hasFiles) throw error;
    }
  }
  // Stops this page from saving anything back.
  clearUserId();
  await set(ref(database, `users/${user.uid}`), null);
  try {
    await deleteUser(user);
  } catch {
    throw Object.assign(new Error("Data erased, login left."), { code: "lifeos/login-left" });
  }
}
