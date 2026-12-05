import { useEffect, useState } from "react";
import { db } from "./client";
export function Thumbnail({
  owner,
  id,
  title,
}: {
  owner: string;
  id: string;
  title: string;
}) {
  const [url, set] = useState("");
  useEffect(() => {
    let live = true;
    const folder = owner + "/" + id;
    db?.storage
      .from("photos")
      .list(folder, { limit: 1 })
      .then(async ({ data }) => {
        if (!data?.[0]?.id) return;
        const signed = await db!.storage
          .from("photos")
          .createSignedUrl(folder + "/" + data[0].name, 600);
        if (live && signed.data) set(signed.data.signedUrl);
      });
    return () => {
      live = false;
    };
  }, [owner, id]);
  return url ? (
    <img className="thumbnail" loading="lazy" alt={title} src={url} />
  ) : null;
}
