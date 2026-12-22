import { getStore } from "@netlify/blobs";

// Product pictures live in Netlify Blobs (included with every Netlify site,
// no extra account). They are served back through the `blob` function.
const store = () => getStore("dokoflow-product-images");

export async function putBlob(key: string, bytes: Uint8Array, contentType: string) {
  await store().set(key, bytes, { metadata: { contentType } });
}

export async function deleteBlob(key: string) {
  await store().delete(key);
}

export function blobUrl(key: string): string {
  return `/.netlify/functions/blob?key=${encodeURIComponent(key)}`;
}

export async function readBlob(key: string) {
  const s = store();
  const [data, meta] = await Promise.all([
    s.get(key, { type: "arrayBuffer" }),
    s.getMetadata(key),
  ]);
  if (!data) return null;
  const contentType =
    typeof meta?.metadata?.contentType === "string"
      ? meta.metadata.contentType
      : "application/octet-stream";
  return { data, contentType };
}
