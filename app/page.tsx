"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";

type Job = {
  application_url: string; company_name: string; job_title: string;
  location_country: string | null; work_mode: string | null;
  job_description: string | null; posted_at: string | null;
  experience_level: string | null; sponsorship_status: string | null;
};
type Profile = { id: string; email: string; full_name: string | null; role: string; approval_status: string; created_at: string };

export default function Home() {
  const router = useRouter();
  const supabase = createClient() as any;
  const [status, setStatus] = useState("checking");
  const [role, setRole] = useState("member");
  const [email, setEmail] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [pending, setPending] = useState<Profile[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.replace("/login"); return; }
      if (!active) return;
      setEmail(session.user.email || "");
      const { data: profileData, error: profileError } = await supabase
        .from("profiles").select("role,approval_status").eq("id", session.user.id).single();
      const profile = profileData as { role: string; approval_status: string } | null;
      if (profileError || !profile) { setStatus("profile-error"); setLoading(false); return; }
      if (!active) return;
      setRole(profile.role);
      setStatus(profile.approval_status);
      if (profile.approval_status === "approved") {
        const { data, error } = await supabase.from("jobs").select("*").order("posted_at", { ascending: false });
        if (!active) return;
        if (error) setNotice("We couldn't load the job listings: " + error.message);
        else setJobs((data || []) as Job[]);
        if (profile.role === "admin") {
          const { data: members } = await supabase.from("profiles")
            .select("id,email,full_name,role,approval_status,created_at")
            .eq("approval_status", "pending").order("created_at", { ascending: true });
          if (active) setPending((members || []) as Profile[]);
        }
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [router]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(j => [j.company_name,j.job_title,j.location_country,j.job_description].join(" ").toLowerCase().includes(q));
  }, [jobs, query]);

  async function updateMember(id: string, approval_status: "approved" | "rejected") {
    setNotice("");
    const { error } = await supabase.from("profiles").update({approval_status}).eq("id", id);
    if (error) { setNotice("Update failed: " + error.message); return; }
    setPending(current => current.filter(member => member.id !== id));
    setNotice("Membership status updated.");
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  if (loading || status === "checking") return <main style={page}><section style={panel}><h1>DailyTech Jobs</h1><p>Checking your membership...</p></section></main>;
  if (status === "pending") return <main style={page}><section style={panel}><p style={eyebrow}>MEMBERSHIP REVIEW</p><h1>Application received</h1><p>Your account is waiting for administrator approval. We'll unlock the job board once your membership is approved.</p><p style={muted}>{email}</p><button style={buttonSecondary} onClick={signOut}>Sign out</button></section></main>;
  if (status === "rejected") return <main style={page}><section style={panel}><h1>Membership not approved</h1><p>Your registration was not approved. Please contact the platform administrator if you believe this is a mistake.</p><button style={buttonSecondary} onClick={signOut}>Sign out</button></section></main>;
  if (status === "suspended") return <main style={page}><section style={panel}><h1>Account suspended</h1><p>Your access has been suspended. Please contact the platform administrator.</p><button style={buttonSecondary} onClick={signOut}>Sign out</button></section></main>;
  if (status !== "approved") return <main style={page}><section style={panel}><h1>We couldn't verify your membership</h1><p>Please sign out and sign in again. If the issue continues, contact the administrator.</p><button style={buttonSecondary} onClick={signOut}>Sign out</button></section></main>;

  return <main style={{...page,display:"block",padding:0}}>
    <header style={header}><div><strong style={{fontSize:21}}>DailyTech <span style={{color:"#315ede"}}>Jobs</span></strong><div style={muted}>Members-only US software opportunities</div></div><div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}><span style={muted}>{email}{role === "admin" ? " · Administrator" : ""}</span><button style={buttonSecondary} onClick={signOut}>Sign out</button></div></header>
    <section style={{maxWidth:1050,margin:"38px auto",padding:"0 22px"}}>
      <p style={eyebrow}>MEMBER JOB BOARD</p><h1 style={{fontSize:36,margin:"8px 0"}}>Find your next opportunity.</h1>
      <p style={muted}>Browse current US software vacancies collected from employer career sites.</p>
      {role === "admin" && <section style={{...panel,maxWidth:"none",margin:"28px 0"}}><h2 style={{marginTop:0}}>Pending membership requests ({pending.length})</h2>{pending.length === 0 ? <p style={muted}>No pending registrations.</p> : pending.map(member => <div key={member.id} style={memberRow}><div><strong>{member.full_name || "Name not provided"}</strong><div style={muted}>{member.email}</div></div><div style={{display:"flex",gap:8}}><button style={button} onClick={()=>updateMember(member.id,"approved")}>Approve</button><button style={buttonSecondary} onClick={()=>updateMember(member.id,"rejected")}>Reject</button></div></div>)}</section>}
      {notice && <p role="status" style={muted}>{notice}</p>}
      <div style={{...panel,maxWidth:"none",margin:"24px 0 16px"}}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search title, company, location or keyword..." style={search}/><p style={muted}>{filtered.length.toLocaleString()} available listings · {jobs.length.toLocaleString()} total</p></div>
      {jobs.length === 0 ? <section style={panel}><h2>No job listings yet</h2><p style={muted}>The next successful daily collection will populate this board.</p></section> : filtered.map(job => <article key={job.application_url} style={jobCard}><div style={{display:"flex",justifyContent:"space-between",gap:15,flexWrap:"wrap"}}><div><p style={eyebrow}>{job.company_name}</p><h2 style={{fontSize:19,margin:"5px 0 9px"}}>{job.job_title}</h2><p style={muted}>{job.location_country || "United States"} · {job.work_mode || "Work mode not specified"}{job.experience_level ? " · " + job.experience_level : ""}</p></div><a href={job.application_url} target="_blank" rel="noreferrer" style={applyLink}>Apply on employer site ↗</a></div><p style={{fontSize:14,lineHeight:1.65,color:"#59657b"}}>{job.job_description || "Visit the employer website for the full description."}</p>{job.sponsorship_status && <small style={muted}>{job.sponsorship_status}</small>}</article>)}
    </section>
  </main>;
}

const page: React.CSSProperties = {minHeight:"100vh",background:"#f5f7fc",display:"grid",placeItems:"center",padding:22,fontFamily:"Arial,sans-serif",color:"#14213d"};
const panel: React.CSSProperties = {width:"100%",maxWidth:480,background:"#fff",padding:30,border:"1px solid #e4e9f2",borderRadius:16,boxShadow:"0 14px 40px #15284b0a"};
const header: React.CSSProperties = {background:"#fff",borderBottom:"1px solid #e5eaf2",padding:"18px max(22px,calc((100% - 1050px)/2))",display:"flex",justifyContent:"space-between",alignItems:"center",gap:18,flexWrap:"wrap"};
const eyebrow: React.CSSProperties = {fontSize:10,letterSpacing:1.6,fontWeight:700,color:"#315ede"};
const muted: React.CSSProperties = {fontSize:13,color:"#7c879b",lineHeight:1.6};
const button: React.CSSProperties = {background:"#315ede",color:"#fff",border:0,borderRadius:8,padding:"10px 14px",fontWeight:700,cursor:"pointer"};
const buttonSecondary: React.CSSProperties = {background:"#fff",color:"#315ede",border:"1px solid #d9e1f1",borderRadius:8,padding:"10px 14px",fontWeight:700,cursor:"pointer"};
const memberRow: React.CSSProperties = {display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"14px 0",borderTop:"1px solid #edf0f5",flexWrap:"wrap"};
const search: React.CSSProperties = {width:"100%",padding:14,border:"1px solid #dfe5ef",borderRadius:9,fontSize:14};
const jobCard: React.CSSProperties = {background:"#fff",border:"1px solid #e4e9f2",borderRadius:13,padding:22,marginBottom:12};
const applyLink: React.CSSProperties = {background:"#315ede",color:"#fff",textDecoration:"none",padding:"11px 15px",borderRadius:8,fontSize:12,fontWeight:700,height:"fit-content"};
