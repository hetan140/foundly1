type Report = {category?:string; subcategory?:string; day?:string; approximate?:boolean; primary_colour?:string; secondary_colour?:string};
export function reportDate(day:string) {
  return new Date(day+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"});
}
export function comparedDetails(a:Report,b:Report,photoPercent:number|null) {
  const lines:string[]=[];
  const same=(left?:string,right?:string)=>Boolean(left?.trim() && left.trim().toLowerCase()===right?.trim().toLowerCase());
  const category=(r:Report)=>r.category==="Other"?r.subcategory:r.category;
  if(same(category(a),category(b))) lines.push("Both reports list the category “"+category(a)?.trim()+"”.");
  if(a.day && a.day===b.day) lines.push("Both reports give the date "+reportDate(a.day)+(a.approximate||b.approximate?" (approximate).":"."));
  for(const [key,label] of [["primary_colour","primary"],["secondary_colour","secondary"]] as const){
    const value=a[key]?.trim().toLowerCase();
    if(value && !["not sure","unknown","none"].includes(value) && same(value,b[key])) lines.push("Both reports list "+value+" as the "+label+" colour.");
  }
  if(photoPercent!==null && photoPercent>90) lines.push("The item photos look very similar.");
  return lines;
}
