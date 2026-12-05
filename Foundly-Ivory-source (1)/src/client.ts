import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const db = url && key ? createClient(url, key) : null;
export const categories = [
  "Bags",
  "Electronics",
  "Keys",
  "Clothing",
  "Books",
  "Accessories",
  "Other",
];
export async function webp(file: File) {
  if (
    file.size > 3145728 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error("Choose a JPEG, PNG or WebP under 3 MB.");
  const img = await createImageBitmap(file),
    scale = Math.min(1, 1400 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return await new Promise<Blob>((ok, no) =>
    canvas.toBlob(
      (b) => (b ? ok(b) : no(Error("Cannot convert photo"))),
      "image/webp",
      0.82,
    ),
  );
}
export function check<
  R extends {
    data?: unknown;
    error: {
      message: string;
    } | null;
  },
>(r: R): NonNullable<R["data"]> {
  if (r.error) throw Error(r.error.message);
  return r.data as NonNullable<R["data"]>;
}
