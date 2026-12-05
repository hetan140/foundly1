import { useState } from "react";
import { categories } from "./client";

export function CategoryFields({category, detail}: {category?: string; detail?: string}) {
  const [selected, select] = useState(category || categories[0]);
  return <><label>Category<select name="category" value={selected} onChange={e => select(e.target.value)}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
    <label>{selected === "Other" ? "Your category name" : "Subcategory (optional)"}<input name="subcategory" maxLength={80} required={selected === "Other"} pattern={selected === "Other" ? ".*\\S.*" : undefined} defaultValue={detail}/></label></>;
}

const colours = ["Black","White","Grey","Silver","Gold","Brown","Beige","Red","Maroon","Orange","Yellow","Green","Olive","Teal","Blue","Light blue","Navy","Purple","Pink","Clear","Multicolour","Not sure"];
export function ColourField({label, name, value="", required=false}: {label:string;name:string;value?:string;required?:boolean}) {
  const known = colours.find(c => c.toLowerCase() === value.toLowerCase());
  const [choice, select] = useState(known || (value ? "Other" : ""));
  return <label>{label}<select required={required} name={choice === "Other" ? undefined : name} value={choice} onChange={e => select(e.target.value)}>
    <option value="">{required ? "Choose a colour" : "None"}</option>{[...colours,"Other"].map(c => <option key={c}>{c}</option>)}</select>
    {choice === "Other" && <input aria-label={label+" name"} name={name} required maxLength={40} defaultValue={known ? "" : value}/>}</label>;
}
export function PhotoFields() {
  const [count, setCount] = useState(1);
  return <fieldset><legend>Add a photo (optional)</legend><small>One photo is enough. Another angle or a distinctive detail can help with comparison.</small>
    {Array.from({length:count}, (_,i) => <label key={i}>Photo {i+1}<input type="file" name="files" accept="image/png,image/jpeg,image/webp"/></label>)}
    {count < 3 && <button type="button" onClick={() => setCount(count+1)}>Add another photo</button>}</fieldset>;
}
