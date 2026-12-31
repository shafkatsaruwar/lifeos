import { deleteAccount } from "@/lib/deleteAccount";

const calls: string[] = [];
let fail = "";
const step = (name: string, value?: unknown) => async () => {
  if (fail === name) throw Object.assign(new Error(name), { code: name });
  calls.push(name);
  return value;
};
jest.mock("firebase/auth", () => ({ GoogleAuthProvider: class {}, OAuthProvider: class {}, reauthenticateWithPopup: () => step("signin")(), deleteUser: () => step("login")() }));
jest.mock("firebase/database", () => ({ ref: (_: unknown, path: string) => path, set: (path: string, value: unknown) => step(`${path}=${value}`)() }));
jest.mock("firebase/storage", () => ({
  ref: (_: unknown, path: string) => path,
  listAll: (path: string) => step(`list ${path}`, path === "users/u" ? { items: ["a"], prefixes: ["users/u/more"] } : { items: ["b"], prefixes: [] })(),
  deleteObject: (item: string) => step(`file ${item}`)(),
}));
jest.mock("@/lib/firebase", () => ({ getClientAuth: () => ({ currentUser: { uid: "u", providerData: [] } }), getClientDatabase: () => ({}), getClientStorage: () => ({}) }));
jest.mock("@/lib/dataSync", () => ({ clearUserId: () => calls.push("stop saving") }));

beforeEach(() => { calls.length = 0; fail = ""; });

it("signs in again, then files, then data, then the login", async () => {
  await deleteAccount({ hasFiles: true });
  expect(calls).toEqual(["signin", "list users/u", "file a", "list users/u/more", "file b", "stop saving", "users/u=null", "login"]);
});
it("touches nothing if they don't sign in again", async () => {
  fail = "signin";
  await expect(deleteAccount({ hasFiles: true })).rejects.toThrow();
  expect(calls).toEqual([]);
});
it("stops if their files can't be reached, but not when they have none", async () => {
  fail = "list users/u";
  await expect(deleteAccount({ hasFiles: true })).rejects.toThrow();
  expect(calls).toEqual(["signin"]);
  await deleteAccount({ hasFiles: false });
  expect(calls).toContain("users/u=null");
});
it("says so when only the login is left", async () => {
  fail = "login";
  await expect(deleteAccount({ hasFiles: false })).rejects.toMatchObject({ code: "lifeos/login-left" });
});
