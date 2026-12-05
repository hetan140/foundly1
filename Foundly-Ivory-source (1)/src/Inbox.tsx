import {useEffect,useState} from "react";
type Row=Record<string,any>;
export type Conversation={listing:string;peer:string;title:string;messageId?:number};
export function Inbox({rows,uid,active,select,send,busy}:{rows:Row[];uid:string;active:Conversation|null;select:(c:Conversation)=>void;send:(body:string)=>Promise<boolean>;busy:boolean}){
 const [draft,setDraft]=useState("");
 const threads=new Map<string,Conversation>();
 for(const row of rows){
   const peer=row.sender===uid?row.recipient:row.sender;
   const key=row.listing+"/"+peer;
   if(!threads.has(key))threads.set(key,{listing:row.listing,peer,title:row.listings?.title||"Item conversation"});
 }
 const history=rows.filter(r=>active && r.listing===active.listing && (r.sender===active.peer||r.recipient===active.peer)).reverse();
 const messageId=active?.messageId;
 const available=history.some(row=>row.id===messageId);
 useEffect(()=>{
   if(available) document.getElementById("message-"+messageId)?.focus();
 },[messageId,available]);
 return <section><h1>Messages</h1><div className="mailbox"><aside><h2>Conversations</h2>{Array.from(threads.entries()).map(([key,c])=><button key={key} onClick={()=>{select(c);setDraft("")}}>{c.title}</button>)}{!threads.size&&<p>Start a conversation from a potential match.</p>}</aside>
 <article>{active?<><h2>{active.title}</h2>{history.map(r=><div tabIndex={-1} id={"message-"+r.id} className={r.sender===uid?"bubble outgoing":"bubble"} key={r.id}><small>{r.sender===uid?"You":"Other member"} · {new Date(r.created_at).toLocaleString()}</small><p>{r.body}</p></div>)}
 <form onSubmit={async e=>{e.preventDefault();if(await send(draft.trim()))setDraft("")}}><label>Your message<textarea value={draft} maxLength={2000} onChange={e=>setDraft(e.target.value)}/></label><button disabled={busy||!draft.trim()}>Send message</button></form></>:<p>Select a conversation to read or reply.</p>}</article></div></section>
}
