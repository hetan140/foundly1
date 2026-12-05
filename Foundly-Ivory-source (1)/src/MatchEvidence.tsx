import {descriptionSimilarity} from "./descriptionSimilarity";
import {useEffect,useState} from "react";
import {db,check} from "./client";

import {comparedDetails} from "./comparedDetails";
type Listing=Parameters<typeof comparedDetails>[0] & {id:string;owner:string;description:string};
async function photoVectors(item:Listing) {
  const bucket=db!.storage.from("photos"), folder=item.owner+"/"+item.id;
  const files=check(await bucket.list(folder)).filter(f=>f.id && f.name.endsWith(".webp"));
  return Promise.all(files.map(async f=>{
    const img=await createImageBitmap(check(await bucket.download(folder+"/"+f.name)));
    try {
      const canvas=document.createElement("canvas"); canvas.width=16; canvas.height=16;
      const ctx=canvas.getContext("2d")!;
      ctx.drawImage(img,0,0,16,16);
      return ctx.getImageData(0,0,16,16).data;
    } finally {img.close();}
  }));
}
export function MatchEvidence({source,target}:{source:Listing;target:Listing}) {
  const [photo,setPhoto]=useState("Comparing…");
  useEffect(()=>{
    let active=true;
    setPhoto("Comparing…");
    Promise.all([photoVectors(source),photoVectors(target)]).then(([left,right])=>{
      let best=-1;
      for(const a of left) for(const b of right) {
        let squared=0;
        for(let i=0;i<a.length;i++) if(i%4!==3) squared+=(a[i]-b[i])**2;
        best=Math.max(best,1-Math.sqrt(squared/(a.length*0.75))/255);
      }
      if(active)setPhoto(best<0 ? "Photos needed on both reports" : Math.round(best*100)+"%");
    }).catch(()=>{if(active)setPhoto("Photos unavailable");});
    return ()=>{active=false;};
  },[source.id,source.owner,target.id,target.owner]);
  const text=descriptionSimilarity(source.description||"",target.description||"");
  const reasons=comparedDetails(source,target,photo.endsWith("%")?Number.parseInt(photo):null);
  return <><dl className="score-pair"><div><dt>Photo similarity</dt><dd>{photo}</dd></div><div><dt>Description similarity</dt><dd>{text===null?"Unavailable":text+"%"}</dd></div></dl><section className="compared-details"><h4>Compared details</h4><p>{reasons.join(" ") || "No matching report details to show yet."}</p></section></>;
}
