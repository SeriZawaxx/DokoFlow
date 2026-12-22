import { readBlob } from "../../server/blobs";

// Serves product pictures stored in Netlify Blobs.
export default async (req: Request): Promise<Response> => {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!key.startsWith("products/") || key.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const blob = await readBlob(key).catch(() => null);
  if (!blob) return new Response("Not found", { status: 404 });
  return new Response(blob.data, {
    headers: {
      "Content-Type": blob.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
