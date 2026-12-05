function words(text:string) {
  return new Set(text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
}
// Give partial credit for one insertion, deletion, replacement or adjacent swap.
function nearWord(first:string, second:string) {
  if (Math.min(first.length, second.length)<4 || Math.abs(first.length-second.length)>1 || /\d/.test(first+second)) return false;
  let i=0;
  while(i<first.length && first[i]===second[i]) i++;
  if(first.length!==second.length){
    const [short,long]=first.length<second.length?[first,second]:[second,first];
    return short.slice(i)===long.slice(i+1);
  }
  return first.slice(i+1)===second.slice(i+1) ||
    (first[i]===second[i+1] && first[i+1]===second[i] && first.slice(i+2)===second.slice(i+2));
}
export function descriptionSimilarity(a:string,b:string){
  const left=words(a), right=words(b);
  const total=left.size+right.size;
  if(!left.size || !right.size)return null;
  let points=0;
  for(const word of left){
    if(right.delete(word)){left.delete(word);points++;}
  }
  for(const word of [...left].sort()){
    const match=[...right].sort().find(candidate=>nearWord(word,candidate));
    if(match){points+=0.8;right.delete(match);}
  }
  return Math.round(200*points/total);
}
