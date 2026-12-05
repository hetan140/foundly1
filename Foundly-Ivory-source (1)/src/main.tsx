import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { db, categories, webp, check } from "./client";
import "./style.css";
import "./workspace.css";
import {LayoutDashboard, CirclePlus, Search, Package, MessagesSquare, ClipboardList, Bell, UserRound, ShieldCheck, Handshake, CalendarDays, Menu, Moon, Sun, ArrowUpRight, MapPin, ScanLine} from "lucide-react";
import { CategoryFields, ColourField, PhotoFields } from "./ReportFields";
import {reportDate} from "./comparedDetails";
import { MatchEvidence } from "./MatchEvidence";
import { Inbox, type Conversation } from "./Inbox";
import { Thumbnail } from "./Thumbnail";
type Row = Record<string, any>;
const date = () => new Date().toLocaleDateString("en-CA");
function App() {
  const [uid, user] = useState(""),
    [page, nav] = useState("Browse"),
    [rows, list] = useState<Row[]>([]),
    [records, setRecords] = useState<Row[]>([]),
    [item, choose] = useState<Row | null>(null),
    [mode, auth] = useState("Sign in"),
    [note, say] = useState(""),
    [loading, busy] = useState(false),
    [epoch, reload] = useState(0),
    [search, query] = useState(""),
    [kind, filter] = useState("All"),
    [category, cat] = useState(""),
    [area, place] = useState(""),
    [after, since] = useState(""),
    [admin, role] = useState(false),
    [name, profile] = useState(""),
    [pics, photos] = useState<string[]>([]),
    [dark, theme] = useState(localStorage.theme === "dark");
  const [needsUsername, setNeedsUsername] = useState(false);
  const [thread,setThread]=useState<Conversation|null>(null);
  const [menu,setMenu]=useState(false);
  const [reportKind,setReportKind]=useState("lost");
  const refresh = () => reload((n) => n + 1);
  const go = (p: string, i: Row | null = null) => {
    setMenu(false);
    nav(p);
    choose(i);
    say("");
    setRecords([]);
    photos([]);
  };
  async function run(work: () => Promise<void>) {
    busy(true);
    say("");
    try {
      await work();
    } catch (e) {
      say(e instanceof Error ? e.message : "Request failed. Please retry.");
    } finally {
      busy(false);
    }
  }
  useEffect(() => {
    if (!db) return;
    const s = db.auth.onAuthStateChange((event, session) => {
      user(session?.user.id || "");
      setNeedsUsername(session?.user.user_metadata.needs_username === true);
      if (event === "PASSWORD_RECOVERY") {
        auth("New password");
        nav("Account");
      }
    });
    return () => s.data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    let live = true;
    if (!uid || !db) return;
    async function load() {
      const api = db!;
      const [p, a] = await Promise.all([
        api.from("profiles").select("name").eq("id", uid).single(),
        api.rpc("is_admin"),
      ]);
      if (!live) return;
      profile(p.data?.name || "");
      role(a.data === true);
      if (["Browse", "My listings"].includes(page)) {
        let request = api
          .from("listings")
          .select("*")
          .order("created_at", { ascending: false });
        if (page === "My listings") request = request.eq("owner", uid);
        else request = request.eq("status", "open").eq("kind","lost");
        if (kind !== "All") request = request.eq("kind", kind);
        if (category) request = request.eq("category", category);
        if (area) request = request.ilike("location", "%" + area + "%");
        if (after) request = request.gte("day", after);
        if (search) request = request.ilike("title", "%" + search + "%");
        const data = check(await request.limit(100));
        if (live) list(data);
      } else if (page === "Details" && item) {
        const folder = item.owner + "/" + item.id;
        const files = check(await api.storage.from("photos").list(folder));
        const paths = files
          .filter((f) => f.id)
          .map((f) => folder + "/" + f.name);
        const signed = paths.length
          ? check(await api.storage.from("photos").createSignedUrls(paths, 600))
          : [];
        if (live)
          photos(signed.flatMap((s) => (s.signedUrl ? [s.signedUrl] : [])));
        if (item.owner === uid) {
          const m = check(
            await api
              .from("matches")
              .select("result,target,listings!matches_target_fkey(*)")
              .eq("source", item.id),
          );
          if (live) setRecords(m.sort((a, b) => b.result.rank - a.result.rank));
        }
      } else if (
        ["Inbox", "Notifications", "Claims", "Moderation"].includes(page)
      ) {
        const table = {
          Inbox: "messages",
          Notifications: "notifications",
          Claims: "claims",
          Moderation: "reports",
        }[page]!;
        const data = check(
          await api
            .from(table)
            .select(page === "Claims" ? "*,listings(owner,title)" : page === "Inbox" ? "*,listings(title)" : page === "Notifications" ? "*,listings(title,day),messages(id,sender,listing)" : "*")
            .order("id", { ascending: false })
            .limit(100),
        );
        let visible=data as unknown as Row[];
        if(page==="Inbox" && thread?.messageId){
          const target=check(await api.from("messages").select("*,listings(title)").eq("id",thread.messageId).maybeSingle());
          if(target && !visible.some(row=>row.id===target.id)) visible=[...visible,target];
        }
        if (live) setRecords(visible);
      }
    }
    busy(true);
    load()
      .catch((e) => {
        if (live) say(e.message);
      })
      .finally(() => {
        if (live) busy(false);
      });
    return () => {
      live = false;
    };
  }, [uid, page, item, epoch, search, kind, category, area, after, thread?.messageId]);
  useEffect(()=>{
    if(page !== "Inbox" || !uid)return;
    const timer=setInterval(refresh,10000);
    return ()=>clearInterval(timer);
  },[page,uid]);
  function contact(listing:Row){
    setThread({listing:listing.id,peer:listing.owner,title:listing.title});
    go("Inbox");
  }
  async function form(
    e: React.FormEvent<HTMLFormElement>,
    fn: (v: Record<string, string>, f: FormData) => Promise<void>,
  ) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    await run(() => fn(Object.fromEntries(f) as Record<string, string>, f));
  }
  const field = (
    label: string,
    key: string,
    value = "",
    type = "text",
    required = true,
  ) => (
    <label>
      {label}
      <input name={key} defaultValue={value} type={type} required={required} />
    </label>
  );
  const handleMode = mode === "Register username" || mode === "Username sign in";
  const account = (
    <form
      onSubmit={(e) =>
        form(e, async (v) => {
          if (!db)
            throw Error(
              "Set the two VITE_SUPABASE values in .env.local and restart Vite.",
            );
          if(handleMode){
            const username=v.username.trim().toLowerCase();
            if(!/^[a-z][a-z0-9_]{2,23}$/.test(username))throw Error("Use 3–24 letters, numbers or underscores, starting with a letter.");
            if(mode==="Register username"){
              if(v.password.length<10||v.password.length>72)throw Error("Choose a password of 10–72 characters.");
              const r=await db.functions.invoke("username-register",{body:{username,password:v.password}});
              if(r.error)throw Error("Could not register. Try another username or try again later.");
            }
            check(await db.auth.signInWithPassword({email:username+"@handles.foundly.invalid",password:v.password}));
            go("Browse");return;
          }
          if (mode === "New password") {
            check(await db.auth.updateUser({ password: v.password }));
            auth("Sign in");
            go("Browse");
            return;
          }
          if (mode === "Reset password")
            check(
              await db.auth.resetPasswordForEmail(v.email, {
                redirectTo: location.origin,
              }),
            );
          else if (mode === "Create account")
            check(
              await db.auth.signUp({
                email: v.email,
                password: v.password,
                options: { emailRedirectTo: location.origin, data: { needs_username: true } },
              }),
            );
          else {
            check(
              await db.auth.signInWithPassword({
                email: v.email,
                password: v.password,
              }),
            );
            go("Browse");
            return;
          }
          say("Check your email to continue.");
        })
      }
    >
      <h2>{mode}</h2>
      {handleMode ? field("Username","username") : mode !== "New password" && field("Email", "email", "", "email")}
      {mode==="Register username" && <small>Save your password. Username accounts have no email recovery.</small>}
      {mode !== "Reset password" &&
        field("Password", "password", "", "password")}
      <button disabled={loading}>{mode}</button>
      <div className="links">
        {["Sign in", "Create account", "Register username", "Username sign in", "Reset password"]
          .filter((x) => x !== mode)
          .map((x) => (
            <button type="button" key={x} onClick={() => auth(x)}>
              {x}
            </button>
          ))}
      </div>
    </form>
  );
  const reportForm = (
    <form
      key={item?.id || "new"}
      onSubmit={(e) =>
        form(e, async (v, f) => {
          const files = f
            .getAll("files")
            .filter((x) => x instanceof File && x.size > 0) as File[];
          if (files.length > 3) throw Error("Choose up to three photos.");
          const occupied =
            item && files.length
              ? check(
                  await db!.storage.from("photos").list(uid + "/" + item.id),
                ).map((f) => f.name)
              : [];
          const slots = ["1.webp", "2.webp", "3.webp"].filter(
            (name) => !occupied.includes(name),
          );
          if (files.length > slots.length)
            throw Error(
              "This listing has room for " + slots.length + " more photos.",
            );
          const blobs = await Promise.all(files.map(webp));
          const data = {
            kind: v.kind,
            title: v.title.trim(),
            description: v.description,
            category: v.category,
            subcategory: v.subcategory.trim(),
            day: v.day,
            approximate: v.approximate === "on",
            primary_colour: v.primary_colour,
            secondary_colour: v.secondary_colour,
            location: v.location.trim(),
            ai_consent: v.ai_consent === "on",
          };
          const saved = check(
            await (
              item
                ? db!.from("listings").update(data).eq("id", item.id)
                : db!.from("listings").insert(data)
            )
              .select()
              .single(),
          );
          for (const [i, b] of blobs.entries()) {
            const r = await db!.storage
              .from("photos")
              .upload(uid + "/" + saved.id + "/" + slots[i], b, {
                contentType: "image/webp",
              });
            if (r.error) {
              go("Details", saved);
              throw Error(
                "Listing saved. Photo upload failed: " + r.error.message,
              );
            }
          }
          go("Details", saved);
          const job = await db!.functions.invoke("match", {
            body: { id: saved.id },
          });
          say(
            job.error
              ? "Listing saved. Use Refresh matches to retry matching."
              : "Listing saved. Matching requested.",
          );
        })
      }
    >
      <h2>{item ? "Edit listing" : "Report an item"}</h2>
      <div className="pair">
        <label>
          Report type
          <select name="kind" defaultValue={item?.kind || reportKind}>
            <option value="lost">I lost something</option>
            <option value="found">I found something</option>
          </select>
        </label>
        <CategoryFields category={item?.category} detail={item?.subcategory}/>
      </div>
      {field("Item title", "title", item?.title)}
      <label>
        Description
        <textarea
          required
          name="description"
          maxLength={2000}
          defaultValue={item?.description}
        />
      </label>
      <div className="pair">
        <ColourField label="Primary colour" name="primary_colour" value={item?.primary_colour} required/>
        <ColourField label="Secondary colour (optional)" name="secondary_colour" value={item?.secondary_colour}/>
      </div>
      {field("Date", "day", item?.day || date(), "date")}
      <label>
        <input
          type="checkbox"
          name="approximate"
          defaultChecked={item?.approximate}
        />{" "}
        Approximate date
      </label>
      {field("Area or landmark", "location", item?.location)}
      <PhotoFields/>
      <label>
        <input
          type="checkbox"
          name="ai_consent"
          defaultChecked={item?.ai_consent}
        />{" "}
        Allow external AI analysis of photos and description. Free services may
        use inputs to improve products. Omit faces, IDs and contact details.
      </label>
      <button disabled={loading}>Save listing</button>
    </form>
  );
  async function act(table: string, values: Row, id?: string) {
    check(
      await (id
        ? db!.from(table).update(values).eq("id", id)
        : db!.from(table).insert(values)),
    );
    refresh();
    say("Saved.");
  }
  const details = item && (
    <section>
      <span className="tag">
        {item.kind} · {item.status}
      </span>
      <h1>{item.title}</h1>
      <p>
        {item.location} · {item.day} {item.approximate ? "(approximate)" : ""}
      </p>
      <div className="gallery">
        {pics.map((x) => (
          <img key={x} src={x} alt={item.title} />
        ))}
      </div>
      <article>
        <h3>Item description</h3>
        <p>{item.description}</p>
        <p>
          {[
            item.category,
            item.subcategory,
            item.primary_colour,
            item.secondary_colour,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </article>
      {item.owner === uid ? (
        <>
          <div className="actions">
            <button onClick={() => go("Report", item)}>Edit</button>
            {item.ai_consent && (
              <button
                onClick={() =>
                  run(async () => {
                    const r = await db!.functions.invoke("match", {
                      body: { id: item.id, action: "describe" },
                    });
                    if (r.error)
                      throw Error(
                        "Photo analysis unavailable. You can still edit manually.",
                      );
                    go("Report", { ...item, description: r.data.description });
                    say("Review the suggested description before saving.");
                  })
                }
              >
                Suggest a description
              </button>
            )}
            <button
              onClick={() =>
                run(async () => {
                  await act(
                    "listings",
                    { status: item.status === "open" ? "recovered" : "open" },
                    item.id,
                  );
                  go("My listings");
                })
              }
            >
              {item.status === "open" ? "Mark recovered" : "Reopen"}
            </button>
            <button
              onClick={() =>
                run(async () => {
                  if (!confirm("Delete this listing and its conversations?"))
                    return;
                  const folder = uid + "/" + item.id;
                  const fs = check(
                    await db!.storage.from("photos").list(folder),
                  );
                  if (fs.length)
                    check(
                      await db!.storage
                        .from("photos")
                        .remove(fs.map((f) => folder + "/" + f.name)),
                    );
                  check(await db!.from("listings").delete().eq("id", item.id));
                  go("My listings");
                })
              }
            >
              Delete
            </button>
          </div>
          <h2 className="potential-title">Potential matches</h2>
          <button
            onClick={() =>
              run(async () => {
                const r = await db!.functions.invoke("match", {
                  body: { id: item.id },
                });
                if (r.error) throw r.error;
                refresh();
                say(r.data.status);
              })
            }
          >
            Refresh matches
          </button>
          {!records.length && <p>No suggestions yet.</p>}
          {records.map((r) => (
            <article className="match-result" key={r.target}>
              <div className="match-heading"><h3>{r.listings?.title || "Matched item"}</h3><strong>{r.result.score == null ? "Overall similarity unavailable" : Math.round(r.result.score*100)+"% overall similarity"}</strong></div>
              {r.listings && item && <>
                <div className="match-photos">{[item,r.listings].map((entry,index)=><figure key={entry.id}><Thumbnail owner={entry.owner} id={entry.id} title={entry.title}/><figcaption>{index===0?"Your report":"Possible match"}</figcaption></figure>)}</div>
                <MatchEvidence source={item as any} target={r.listings}/>
                {r.result.components?.flash?.sharedDetail && <section className="shared-detail"><h4>Shared detail</h4><p>Visible in both photos: {String(r.result.components.flash.sharedDetail).trim().replace(/[.!?]+$/, "")}.</p></section>}
                <button onClick={()=>contact(r.listings)}>Message about this item</button>
                <button onClick={()=>go("Details",r.listings)}>View report</button>
              </>}
            </article>
          ))}
        </>
      ) : (
        <form
          onSubmit={(e) =>
            form(e, async (v) => {
              if (v.action === "Message"){
                await act("messages", {
                  listing: item.id,
                  recipient: item.owner,
                  body: v.text.trim(),
                }); contact(item); say("Message sent."); }
              else if (v.action === "Claim")
                await act("claims", { listing: item.id, evidence: v.text });
              else
                await act("reports", {
                  [v.action === "Report listing" ? "listing" : "subject"]:
                    v.action === "Report listing" ? item.id : item.owner,
                  reason: v.text,
                });
            })
          }
        >
          <label>
            Contact or report
            <select name="action">
              {["Message", "Claim", "Report listing", "Report user"].map(
                (x) => (
                  <option key={x}>{x}</option>
                ),
              )}
            </select>
          </label>
          {field("Message, private ownership detail, or report reason", "text")}
          <button disabled={loading}>Submit</button>
        </form>
      )}
    </section>
  );
  const links=[
    {label:"Home / Dashboard",page:"Browse",icon:LayoutDashboard},
    {label:"Report an Item",page:"Report",icon:CirclePlus},
    {label:"All Lost Items",page:"Browse",kind:"lost",icon:Search},

    {label:"Messages",page:"Inbox",icon:MessagesSquare},
    {label:"My Reports",page:"My listings",icon:ClipboardList},
    {label:"Claims",page:"Claims",icon:Handshake},
    {label:"Notifications",page:"Notifications",icon:Bell},
    {label:"Profile & Settings",page:"Profile",icon:UserRound},
    ...(admin?[{label:"Moderation",page:"Moderation",icon:ShieldCheck}]:[])
  ];
  const current=links.find(l=>l.page===page && (page!=="Browse" || (l.kind||"All")===kind))?.label || page;
  const startReport=(k:string)=>{setReportKind(k);go("Report")};
  const hero=<section className="report-hero"><h2>Lost or found?<br/>Start here.</h2><p>A few details can help bring an item home.</p><div><button onClick={()=>startReport("lost")}><Search size={16}/> I lost something <ArrowUpRight size={14}/></button><button onClick={()=>startReport("found")}><CirclePlus size={16}/> I found something</button></div></section>;
  return (
    <div className={uid?"workspace":"guest"}>
      {uid&&<nav className={menu?"rail open":"rail"} aria-label="Workspace navigation"><strong className="brand"><ScanLine/> Foundly</strong>{links.map(l=><button key={l.label} className={current===l.label?"selected":""} onClick={()=>{filter(l.kind||"All");query("");place("");cat("");since("");go(l.page)}}><l.icon size={18}/>{l.label}</button>)}</nav>}
      <header className="topbar">{uid?<><button className="menu-toggle" aria-label="Toggle navigation" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Menu/></button><small>Workspace　/　<b>{current}</b></small></>:<strong className="brand"><ScanLine/> Foundly</strong>}
        <div><button aria-label={dark?"Light theme":"Dark theme"} onClick={()=>theme(!dark)}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button>{uid&&<><button aria-label="Open notifications" onClick={()=>go("Notifications")}><Bell size={18}/></button><button onClick={()=>go("Profile")}><UserRound size={17}/>{name||"Your account"}</button></>}</div>
      </header>
      <main>
        {note && <aside role="status">{note}</aside>}
        {uid && needsUsername && mode !== "New password" ? <form onSubmit={e=>form(e,async v=>{
          const username=v.username.trim();
          if(!/^[a-z][a-z0-9_]{2,23}$/i.test(username))throw Error("Use 3–24 letters, numbers or underscores, starting with a letter.");
          check(await db!.from("profiles").update({name:username}).eq("id",uid).select("id").single());
          check(await db!.auth.updateUser({data:{needs_username:false}}));
          profile(username);setNeedsUsername(false);go("Browse");
        })}><h1>Choose your profile username</h1>{field("Username","username")}<button disabled={loading}>Save username</button></form> : !uid || page === "Account" ? (
          <div className="welcome auth-scene">
            <section>
              <div className="return-orbit" aria-hidden="true"><i/><i/><b>⌖</b></div>
              <h1>Find your way back to what’s yours.</h1>
              <p>
                Report an item, compare possible matches and arrange a return
                with your community.
              </p>
              {!db && (
                <aside>
                  Local setup required. Connect Supabase using the project
                  README.
                </aside>
              )}
            </section>
            {account}
          </div>
        ) : ["Browse", "My listings"].includes(page) ? (
          <>
            <div className="page-intro"><div><small>LOST &amp; FOUND</small><h1>{page==="Browse" && kind==="All"?"Lost something? Find it here.":current}</h1><p>Report an item, explore possible matches and arrange a safe return.</p></div><span><CalendarDays size={15}/>{new Date().toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"})}</span></div>
            {page==="Browse" && kind==="All" && hero}
            <div className="community"><div><h2>{page==="My listings"?"Your reports":"Around the community"}</h2>
            <section className="filters">
              <input
                aria-label="Search titles"
                placeholder="Search item titles"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
              <select
                aria-label="Listing type"
                value={kind}
                onChange={(e) => filter(e.target.value)}
              >
                {(page==="My listings"?["All","lost","found"]:["lost"]).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <select
                aria-label="Category"
                value={category}
                onChange={(e) => cat(e.target.value)}
              >
                <option value="">All categories</option>
                {categories.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <input
                aria-label="Area"
                placeholder="Area or landmark"
                value={area}
                onChange={(e) => place(e.target.value)}
              />
              <label>
                From{" "}
                <input
                  type="date"
                  value={after}
                  onChange={(e) => since(e.target.value)}
                />
              </label>
            </section>
            {loading ? (
              <div className="skeleton">Loading listings…</div>
            ) : (
              <div className="grid">
                {rows.map((r) => (
                  <button
                    className="card"
                    key={r.id}
                    onClick={() => go("Details", r)}
                  >
                    <Thumbnail id={r.id} owner={r.owner} title={r.title} />
                    <span className="tag">
                      {r.kind} · {r.category}
                    </span>
                    <h2>{r.title}</h2>
                    <p><MapPin size={14}/> {r.location}</p>
                    <small>
                      {r.day} · {r.status}
                    </small>
                  </button>
                ))}
                {!rows.length && <p>No listings match these filters.</p>}
              </div>
            )}
            </div><section className="guide"><h3>How Foundly works</h3><ol><li>Report what you lost or found.</li><li>Review possible matches.</li><li>Message the other person to arrange a return.</li></ol></section></div>
          </>
        ) : page === "Report" ? (
          reportForm
        ) : page === "Details" ? (
          details
        ) : page === "Profile" ? (
          <form
            onSubmit={(e) =>
              form(e, async (v) => {
                await act("profiles", { name: v.name }, uid);
              })
            }
          >
            <h1>Profile</h1>
            {field("Display name", "name", name)}
            <button>Save profile</button>
            <button
              type="button"
              onClick={() =>
                run(async () => {
                  check(await db!.auth.signOut());
                  list([]);
                  go("Browse");
                })
              }
            >
              Sign out
            </button>
          </form>
        ) : page==="Inbox" ? <Inbox rows={records} uid={uid} active={thread} select={setThread} busy={loading} send={async body=>{
          if(!thread || !body)return false;
          let sent=false;
          await run(async()=>{await act("messages",{listing:thread.listing,recipient:thread.peer,body});sent=true;say("Message sent.");});
          return sent;
        }}/> : (
          <section>
            <h1>{page}</h1>
            <button onClick={refresh}>Refresh</button>
            {!records.length && (
              <p>{loading ? "Loading…" : "Nothing here yet."}</p>
            )}
            {records.map((r) => (
              <article key={r.id}>
                {page==="Notifications" ? <>
                  {r.messages && r.listings ? <button className="notice-link" onClick={()=>{
                    setThread({listing:r.messages.listing,peer:r.messages.sender,title:r.listings.title,messageId:r.messages.id});
                    go("Inbox");
                  }}>New message about “{r.listings.title}” →</button> : <p>{r.body}{r.listings && <> Report: “{r.listings.title}”.</>}</p>}
                  {r.listings?.day && <small>Report date · {reportDate(r.listings.day)}<br/></small>}
                  <small>{new Date(r.created_at).toLocaleString()}</small>
                </> : <p>{r.body || r.evidence || r.reason}</p>}
                {page === "Inbox" && (
                  <>
                    <small>
                      {r.sender === uid ? "Sent" : "Received"} ·{" "}
                      {new Date(r.created_at).toLocaleString()}
                    </small>
                    {r.sender !== uid && (
                      <form
                        onSubmit={(e) =>
                          form(e, async (v) =>
                            act("messages", {
                              listing: r.listing,
                              recipient: r.sender,
                              body: v.body,
                            }),
                          )
                        }
                      >
                        {field("Reply", "body")}
                        <button>Send</button>
                      </form>
                    )}
                  </>
                )}
                {page === "Claims" && (
                  <>
                    <p>
                      {r.listings?.title} · {r.state}
                    </p>
                    {r.listings?.owner === uid &&
                      r.state === "pending" &&
                      ["accepted", "declined"].map((x) => (
                        <button
                          key={x}
                          onClick={() =>
                            run(() => act("claims", { state: x }, r.id))
                          }
                        >
                          {x === "accepted" ? "Accept" : "Decline"}
                        </button>
                      ))}
                  </>
                )}
                {page === "Moderation" && (
                  <>
                    <p>
                      {r.resolved ? "Reviewed" : "Open"} ·{" "}
                      {r.listing || r.subject}
                    </p>
                    {!r.resolved && (
                      <>
                        <button
                          onClick={() =>
                            run(async () => {
                              const decision = r.listing ? "hide" : "suspend";
                              if (
                                !confirm(
                                  r.listing
                                    ? "Hide this reported listing?"
                                    : "Suspend this account and hide its listings?",
                                )
                              )
                                return;
                              check(
                                await db!.rpc("moderate_report", {
                                  report_id: r.id,
                                  decision,
                                }),
                              );
                              refresh();
                            })
                          }
                        >
                          {r.listing ? "Hide listing" : "Suspend account"}
                        </button>
                        <button
                          onClick={() =>
                            run(async () => {
                              check(
                                await db!.rpc("moderate_report", {
                                  report_id: r.id,
                                  decision: "dismiss",
                                }),
                              );
                              refresh();
                            })
                          }
                        >
                          Dismiss report
                        </button>
                      </>
                    )}
                  </>
                )}
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
