/** @jest-environment node */
import { readFileSync } from "fs";
import { isOwner } from "@/lib/owner";

it("nobody else is the owner", async () => {
  for (const email of [undefined, null, "", "test@localhost", "someone@gmail.com"]) expect(await isOwner(email)).toBe(false);
});
it("doesn't give the address away", () => {
  expect(readFileSync("lib/owner.ts", "utf8")).not.toMatch(/@[a-z]+\.com/);
});
