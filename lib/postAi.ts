import { getClientAuth } from "@/lib/firebase";

/** POST /api/ai as the signed-in user. The route turns away requests without a token. */
export async function postAi(body: unknown): Promise<Response> {
  const token = await getClientAuth()?.currentUser?.getIdToken();
  return fetch("/api/ai", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}
