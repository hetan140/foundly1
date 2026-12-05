import {createClient} from 'npm:@supabase/supabase-js@2.119.2'
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type'}
const reply=(v:unknown,status:number)=>Response.json(v,{status,headers})
Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response(null,{headers})
 if(request.method!=='POST')return reply({error:'POST required'},405)
 try{
 const {username,password}=await request.json()
 if(typeof username!=='string'||!(/^[a-z][a-z0-9_]{2,23}$/).test(username)||typeof password!=='string'||password.length<10||password.length>72)return reply({error:'Invalid username or password length'},400)
 const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
 const address=request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()||'local'
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(address+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'))))
 const limit=await admin.rpc('reserve_username_signup',{bucket_key:Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')})
 if(!limit.data)return reply({error:'Please try later'},429)
 const {error}=await admin.auth.admin.createUser({email:username+'@handles.foundly.invalid',password,email_confirm:true})
 if(error)return reply({error:'Unable to create this username'},400)
 return reply({created:true},201)
 }catch{return reply({error:'Registration unavailable'},400)}
})
