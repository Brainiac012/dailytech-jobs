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
  const [savedJobUrls, setSavedJobUrls] = useState<string[]>([]);
  const [jobView, setJobView] = useState<"all" | "saved">("all");
  const [savingUrl, setSavingUrl] = useState("");
  const [members, setMembers] = useState<Profile[]>([]);
  const [query, setQuery] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [workModeFilter, setWorkModeFilter] = useState("");
  const [experienceFilter, setExperienceFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [sponsorshipFilter, setSponsorshipFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("any");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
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
        const { data: savedData, error: savedError } = await supabase.from("saved_jobs")
          .select("application_url").eq("user_id", session.user.id);
        if (!active) return;
        if (savedError) setNotice("Couldn't load your saved jobs: " + savedError.message);
        else setSavedJobUrls((savedData || []).map((item: {application_url:string}) => item.application_url));
        if (profile.role === "admin") {
          const { data: allMembers, error: membersError } = await supabase.from("profiles")
            .select("id,email,full_name,role,approval_status,created_at")
            .order("created_at", { ascending: false });
          if (active && !membersError) setMembers((allMembers || []) as Profile[]);
          if (active && membersError) setNotice("Couldn't load members: " + membersError.message);
        }
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [router]);

  const categories = ["Frontend", "Backend", "Full Stack", "Mobile", "DevOps / Cloud", "Data / AI", "QA / Testing", "Security", "Design", "Other"];
  function getCategory(job: Job) {
    const title = job.job_title.toLowerCase();
    if (/frontend|front-end|react|angular|vue|web ui/.test(title)) return "Frontend";
    if (/backend|back-end|api|server/.test(title)) return "Backend";
    if (/full.?stack/.test(title)) return "Full Stack";
    if (/mobile|ios|android|flutter|react native/.test(title)) return "Mobile";
    if (/devops|cloud|platform|site reliability|sre|infrastructure/.test(title)) return "DevOps / Cloud";
    if (/data|machine learning|artificial intelligence|ml engineer/.test(title)) return "Data / AI";
    if (/qa|quality assurance|test engineer|testing|automation engineer/.test(title)) return "QA / Testing";
    if (/security|cybersecurity/.test(title)) return "Security";
    if (/ux|ui designer|product designer/.test(title)) return "Design";
    return "Other";
  }
  const filterOptions = useMemo(() => ({
    companies: [...new Set(jobs.map(j => j.company_name).filter(Boolean))].sort(),
    locations: [...new Set(jobs.map(j => j.location_country || "").filter(Boolean))].sort(),
    workModes: [...new Set(jobs.map(j => j.work_mode || "").filter(Boolean))].sort(),
    experience: [...new Set(jobs.map(j => j.experience_level || "").filter(Boolean))].sort(),
    sponsorship: [...new Set(jobs.map(j => j.sponsorship_status || "").filter(Boolean))].sort(),
  }), [jobs]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter(j => {
      const matchesQuery = !q || [j.company_name,j.job_title,j.location_country,j.job_description].join(" ").toLowerCase().includes(q);
      const postedTime = j.posted_at ? new Date(j.posted_at).getTime() : NaN;
      let matchesDate = true;
      if (dateFilter !== "any") {
        matchesDate = Number.isFinite(postedTime);
        const now = Date.now();
        if (dateFilter === "24h") matchesDate = matchesDate && postedTime >= now - 24 * 60 * 60 * 1000 && postedTime <= now;
        if (dateFilter === "3d") matchesDate = matchesDate && postedTime >= now - 3 * 24 * 60 * 60 * 1000 && postedTime <= now;
        if (dateFilter === "7d") matchesDate = matchesDate && postedTime >= now - 7 * 24 * 60 * 60 * 1000 && postedTime <= now;
        if (dateFilter === "30d") matchesDate = matchesDate && postedTime >= now - 30 * 24 * 60 * 60 * 1000 && postedTime <= now;
        if (dateFilter === "custom") {
          if (dateFrom) matchesDate = matchesDate && postedTime >= new Date(dateFrom + "T00:00:00").getTime();
          if (dateTo) matchesDate = matchesDate && postedTime < new Date(dateTo + "T00:00:00").getTime() + 24 * 60 * 60 * 1000;
        }
      }
      return matchesQuery
        && matchesDate
        && (!companyFilter || j.company_name === companyFilter)
        && (!workModeFilter || (j.work_mode || "") === workModeFilter)
        && (!experienceFilter || (j.experience_level || "") === experienceFilter)
        && (!locationFilter || (j.location_country || "") === locationFilter)
        && (!sponsorshipFilter || (j.sponsorship_status || "") === sponsorshipFilter)
        && (!categoryFilter || getCategory(j) === categoryFilter);
    });
  }, [jobs, query, companyFilter, workModeFilter, experienceFilter, locationFilter, sponsorshipFilter, categoryFilter, dateFilter, dateFrom, dateTo]);

  const visibleJobs = jobView === "saved" ? filtered.filter(job => savedJobUrls.includes(job.application_url)) : filtered;

  const jobAnalytics = useMemo(() => {
    const countMode = (mode: string) => jobs.filter(job => (job.work_mode || "").toLowerCase().includes(mode)).length;
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentJobs = jobs.filter(job => job.posted_at && new Date(job.posted_at).getTime() >= sevenDaysAgo);
    const latestJobs = [...jobs]
      .filter(job => job.posted_at)
      .sort((a, b) => new Date(b.posted_at as string).getTime() - new Date(a.posted_at as string).getTime())
      .slice(0, 5);
    return {
      companies: new Set(jobs.map(job => job.company_name.trim().toLowerCase()).filter(Boolean)).size,
      remote: countMode("remote"),
      hybrid: countMode("hybrid"),
      onsite: jobs.filter(job => {
        const mode = (job.work_mode || "").toLowerCase();
        return mode.includes("on-site") || mode.includes("onsite") || mode.includes("on site");
      }).length,
      recentCount: recentJobs.length,
      latestJobs,
    };
  }, [jobs]);

  async function toggleSavedJob(applicationUrl: string) {
    if (savingUrl) return;
    setSavingUrl(applicationUrl);
    setNotice("");
    const alreadySaved = savedJobUrls.includes(applicationUrl);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setNotice("Please sign in again to manage saved jobs."); setSavingUrl(""); return; }
    const result = alreadySaved
      ? await supabase.from("saved_jobs").delete().eq("user_id", user.id).eq("application_url", applicationUrl)
      : await supabase.from("saved_jobs").insert({ application_url: applicationUrl, user_id: user.id });
    if (result.error) setNotice("Couldn't update saved jobs: " + result.error.message);
    else setSavedJobUrls(current => alreadySaved ? current.filter(url => url !== applicationUrl) : [...current, applicationUrl]);
    setSavingUrl("");
  }

  async function updateMember(id: string, approval_status: "approved" | "rejected" | "suspended") {
    setNotice("");
    const { error } = await supabase.from("profiles").update({approval_status}).eq("id", id);
    if (error) { setNotice("Update failed: " + error.message); return; }
    setMembers(current => current.map(member => member.id === id ? {...member, approval_status} : member));
    setNotice("Member status updated successfully.");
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
      {role === "admin" && <section style={{...panel,maxWidth:"none",margin:"28px 0"}}>
        <p style={eyebrow}>PLATFORM OVERVIEW</p><h2 style={{marginTop:0}}>Job board analytics</h2>
        <div style={statsGrid}>
          <div style={statCard}><strong style={statNumber}>{jobs.length.toLocaleString()}</strong><span style={muted}>Total jobs</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.companies.toLocaleString()}</strong><span style={muted}>Companies hiring</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.remote.toLocaleString()}</strong><span style={muted}>Remote</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.hybrid.toLocaleString()}</strong><span style={muted}>Hybrid</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.onsite.toLocaleString()}</strong><span style={muted}>On-site</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.recentCount.toLocaleString()}</strong><span style={muted}>Posted in last 7 days</span></div>
          <div style={statCard}><strong style={statNumber}>{members.filter(m=>m.approval_status==="approved").length.toLocaleString()}</strong><span style={muted}>Approved members</span></div>
        </div>
        <h3 style={{marginTop:26}}>Recently posted jobs</h3>
        {jobAnalytics.latestJobs.length === 0 ? <p style={muted}>No dated job postings are available yet.</p> : jobAnalytics.latestJobs.map(job => <div key={job.application_url} style={memberRow}>
          <div style={{minWidth:210,flex:1}}><strong>{job.job_title}</strong><div style={muted}>{job.company_name}</div></div>
          <span style={muted}>{new Date(job.posted_at as string).toLocaleDateString()}</span>
        </div>)}
      </section>}
      {role === "admin" && <section style={{...panel,maxWidth:"none",margin:"28px 0"}}>
        <p style={eyebrow}>ADMINISTRATION</p><h2 style={{marginTop:0}}>Member management</h2>
        <div style={statsGrid}>
          <div style={statCard}><strong style={statNumber}>{members.length}</strong><span style={muted}>Total members</span></div>
          <div style={statCard}><strong style={statNumber}>{members.filter(m=>m.approval_status==="pending").length}</strong><span style={muted}>Pending</span></div>
          <div style={statCard}><strong style={statNumber}>{members.filter(m=>m.approval_status==="approved").length}</strong><span style={muted}>Approved</span></div>
          <div style={statCard}><strong style={statNumber}>{members.filter(m=>m.approval_status==="suspended").length}</strong><span style={muted}>Suspended</span></div>
        </div>
        <h3 style={{marginTop:26}}>All registered members</h3>
        {members.length === 0 ? <p style={muted}>No member accounts found.</p> : members.map(member => <div key={member.id} style={memberRow}>
          <div style={{minWidth:210,flex:1}}><strong>{member.full_name || "Name not provided"}</strong><div style={muted}>{member.email}</div><span style={statusPill}>{member.approval_status.toUpperCase()}</span></div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {member.approval_status !== "approved" && <button style={button} onClick={()=>updateMember(member.id,"approved")}>Approve</button>}
            {member.approval_status !== "rejected" && member.approval_status !== "suspended" && <button style={buttonSecondary} onClick={()=>updateMember(member.id,"rejected")}>Reject</button>}
            {member.approval_status === "approved" && member.role !== "admin" && <button style={buttonDanger} onClick={()=>updateMember(member.id,"suspended")}>Suspend</button>}
            {member.approval_status === "suspended" && <button style={button} onClick={()=>updateMember(member.id,"approved")}>Restore access</button>}
          </div>
        </div>)}
      </section>}
      {notice && <p role="status" style={muted}>{notice}</p>}
      <div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"24px 0 14px"}}>
        <button style={jobView === "all" ? button : buttonSecondary} onClick={()=>setJobView("all")}>All jobs ({jobs.length.toLocaleString()})</button>
        <button style={jobView === "saved" ? button : buttonSecondary} onClick={()=>setJobView("saved")}>Saved jobs ({savedJobUrls.length})</button>
      </div>
      <div style={{...panel,maxWidth:"none",margin:"0 0 16px"}}>
        <h2 style={{marginTop:0,fontSize:20}}>Find jobs that match your goals</h2>
        <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search job title, company, location or keyword..." style={search}/>
        <div style={filterGrid}>
          <label style={filterLabel}>Job category<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)} style={filterSelect}><option value="">All categories</option>{categories.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Company<select value={companyFilter} onChange={e=>setCompanyFilter(e.target.value)} style={filterSelect}><option value="">All companies</option>{filterOptions.companies.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Work arrangement<select value={workModeFilter} onChange={e=>setWorkModeFilter(e.target.value)} style={filterSelect}><option value="">All arrangements</option>{filterOptions.workModes.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Experience level<select value={experienceFilter} onChange={e=>setExperienceFilter(e.target.value)} style={filterSelect}><option value="">All experience levels</option>{filterOptions.experience.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Location<select value={locationFilter} onChange={e=>setLocationFilter(e.target.value)} style={filterSelect}><option value="">All locations</option>{filterOptions.locations.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Visa sponsorship<select value={sponsorshipFilter} onChange={e=>setSponsorshipFilter(e.target.value)} style={filterSelect}><option value="">Any sponsorship status</option>{filterOptions.sponsorship.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Date posted<select value={dateFilter} onChange={e=>setDateFilter(e.target.value)} style={filterSelect}><option value="any">Any time</option><option value="24h">Past 24 hours</option><option value="3d">Past 3 days</option><option value="7d">Past 7 days</option><option value="30d">Past 30 days</option><option value="custom">Custom date range</option></select></label>
          {dateFilter === "custom" && <>
            <label style={filterLabel}>Posted from<input type="date" value={dateFrom} max={dateTo || undefined} onChange={e=>setDateFrom(e.target.value)} style={filterSelect}/></label>
            <label style={filterLabel}>Posted until<input type="date" value={dateTo} min={dateFrom || undefined} onChange={e=>setDateTo(e.target.value)} style={filterSelect}/></label>
          </>}
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginTop:14}}>
          <p style={muted}>{filtered.length.toLocaleString()} matching listings · {jobs.length.toLocaleString()} total</p>
          <button style={buttonSecondary} onClick={()=>{setQuery("");setCompanyFilter("");setWorkModeFilter("");setExperienceFilter("");setLocationFilter("");setSponsorshipFilter("");setCategoryFilter("");setDateFilter("any");setDateFrom("");setDateTo("");}}>Clear all filters</button>
        </div>
      </div>
      {jobs.length === 0 ? <section style={panel}><h2>No job listings yet</h2><p style={muted}>The next successful daily collection will populate this board.</p></section> : visibleJobs.length === 0 ? <section style={panel}><h2>{jobView === "saved" ? "No saved jobs yet" : "No matching jobs"}</h2><p style={muted}>{jobView === "saved" ? "Use the Save job button on any listing to keep it here for later." : "Try changing or clearing your filters."}</p></section> : visibleJobs.map(job => <article key={job.application_url} style={jobCard}><div style={{display:"flex",justifyContent:"space-between",gap:15,flexWrap:"wrap"}}><div><div style={{display:"flex",alignItems:"center",gap:9,flexWrap:"wrap"}}><p style={{...eyebrow,margin:0}}>{job.company_name}</p>{isNewToday(job.posted_at) && <span style={newTodayBadge}>NEW TODAY</span>}</div><h2 style={{fontSize:19,margin:"9px 0"}}>{job.job_title}</h2><p style={muted}>{job.location_country || "United States"} · {job.work_mode || "Work mode not specified"}{job.experience_level ? " · " + job.experience_level : ""}</p><p style={{fontSize:12,color:"#315ede",margin:"7px 0 0",fontWeight:700}}>{formatPostedAt(job.posted_at)}</p></div><div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><button style={savedJobUrls.includes(job.application_url) ? buttonSecondary : button} onClick={()=>toggleSavedJob(job.application_url)} disabled={savingUrl === job.application_url}>{savingUrl === job.application_url ? "Saving..." : savedJobUrls.includes(job.application_url) ? "♥ Saved" : "♡ Save job"}</button><a href={job.application_url} target="_blank" rel="noreferrer" style={applyLink}>Apply on employer site ↗</a></div></div><p style={{fontSize:14,lineHeight:1.65,color:"#59657b"}}>{job.job_description || "Visit the employer website for the full description."}</p>{job.sponsorship_status && <small style={muted}>{job.sponsorship_status}</small>}</article>)}
    </section>
  </main>;
}

function isNewToday(value: string | null) {
  if (!value) return false;
  const timestamp = new Date(value).getTime();
  const elapsed = Date.now() - timestamp;
  return Number.isFinite(timestamp) && elapsed >= 0 && elapsed < 24 * 60 * 60 * 1000;
}

function formatPostedAt(value: string | null) {
  if (!value) return "Posting date unavailable";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Posting date unavailable";
  const elapsed = Date.now() - timestamp;
  if (elapsed < 0) return "Recently posted";
  if (elapsed < 60 * 60 * 1000) {
    const minutes = Math.max(1, Math.floor(elapsed / 60000));
    return "Posted " + minutes + " minute" + (minutes === 1 ? "" : "s") + " ago";
  }
  if (elapsed < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(elapsed / (60 * 60 * 1000));
    return "Posted " + hours + " hour" + (hours === 1 ? "" : "s") + " ago";
  }
  const days = Math.floor(elapsed / (24 * 60 * 60 * 1000));
  if (days < 30) return "Posted " + days + " day" + (days === 1 ? "" : "s") + " ago";
  return "Posted on " + new Date(timestamp).toLocaleDateString();
}

const page: React.CSSProperties = {minHeight:"100vh",background:"#f5f7fc",display:"grid",placeItems:"center",padding:22,fontFamily:"Arial,sans-serif",color:"#14213d"};
const panel: React.CSSProperties = {width:"100%",maxWidth:480,background:"#fff",padding:30,border:"1px solid #e4e9f2",borderRadius:16,boxShadow:"0 14px 40px #15284b0a"};
const header: React.CSSProperties = {background:"#fff",borderBottom:"1px solid #e5eaf2",padding:"18px max(22px,calc((100% - 1050px)/2))",display:"flex",justifyContent:"space-between",alignItems:"center",gap:18,flexWrap:"wrap"};
const eyebrow: React.CSSProperties = {fontSize:10,letterSpacing:1.6,fontWeight:700,color:"#315ede"};
const muted: React.CSSProperties = {fontSize:13,color:"#7c879b",lineHeight:1.6};
const button: React.CSSProperties = {background:"#315ede",color:"#fff",border:0,borderRadius:8,padding:"10px 14px",fontWeight:700,cursor:"pointer"};
const buttonSecondary: React.CSSProperties = {background:"#fff",color:"#315ede",border:"1px solid #d9e1f1",borderRadius:8,padding:"10px 14px",fontWeight:700,cursor:"pointer"};
const memberRow: React.CSSProperties = {display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"14px 0",borderTop:"1px solid #edf0f5",flexWrap:"wrap"};
const statsGrid: React.CSSProperties = {display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:12,marginTop:18};
const statCard: React.CSSProperties = {background:"#f5f7fc",borderRadius:10,padding:16,display:"flex",flexDirection:"column",gap:5};
const statNumber: React.CSSProperties = {fontSize:27,color:"#14213d"};
const newTodayBadge: React.CSSProperties = {display:"inline-block",fontSize:10,fontWeight:800,letterSpacing:0.7,color:"#176b45",background:"#e7f7ee",border:"1px solid #bce8ce",padding:"5px 8px",borderRadius:20};
const statusPill: React.CSSProperties = {display:"inline-block",fontSize:10,fontWeight:700,letterSpacing:1,color:"#315ede",background:"#edf2ff",padding:"4px 7px",borderRadius:5,marginTop:7};
const buttonDanger: React.CSSProperties = {background:"#fff5f5",color:"#c0392b",border:"1px solid #f1cccc",borderRadius:8,padding:"10px 14px",fontWeight:700,cursor:"pointer"};
const search: React.CSSProperties = {width:"100%",padding:14,border:"1px solid #dfe5ef",borderRadius:9,fontSize:14,boxSizing:"border-box"};
const filterGrid: React.CSSProperties = {display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginTop:16};
const filterLabel: React.CSSProperties = {display:"flex",flexDirection:"column",gap:6,fontSize:12,fontWeight:700,color:"#59657b"};
const filterSelect: React.CSSProperties = {width:"100%",padding:12,border:"1px solid #dfe5ef",borderRadius:8,fontSize:13,background:"#fff",color:"#14213d"};
const jobCard: React.CSSProperties = {background:"#fff",border:"1px solid #e4e9f2",borderRadius:13,padding:22,marginBottom:12};
const applyLink: React.CSSProperties = {background:"#315ede",color:"#fff",textDecoration:"none",padding:"11px 15px",borderRadius:8,fontSize:12,fontWeight:700,height:"fit-content"};
