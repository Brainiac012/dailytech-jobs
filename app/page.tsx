"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, MapPin, BriefcaseBusiness, Bookmark, RefreshCw, Layers3, Clock3, ArrowUpRight, SlidersHorizontal, X, Building2, Monitor } from "lucide-react";

type Job = {
  company_name: string; job_title: string; location_country: string; work_mode: string;
  application_url: string; job_description: string; source_name?: string;
  posted_at?: string | null; experience_level?: string; sponsorship_status?: string;
};

function plainText(value = "") {
  if (typeof window === "undefined") return value.replace(/<[^>]*>/g, " ");
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  const doc = new DOMParser().parseFromString(textarea.value, "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}

export default function Home() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("All work modes");
  const [place, setPlace] = useState("All locations");
  const [level, setLevel] = useState("All experience levels");
  const [sort, setSort] = useState("Newest first");
  const [saved, setSaved] = useState<string[]>([]);
  const [showSaved, setShowSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");
  const [expanded, setExpanded] = useState<string[]>([]);
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    fetch("/jobs.json", { cache: "no-store" })
      .then(r => r.ok ? r.json() : [])
      .then((data: Job[] | { jobs?: Job[]; updated_at?: string }) => {
        const list = Array.isArray(data) ? data : data.jobs ?? [];
        setJobs(list);
        if (!Array.isArray(data) && data.updated_at) setLastUpdated(data.updated_at);
      })
      .catch(() => setJobs([])).finally(() => setLoaded(true));
    try { setSaved(JSON.parse(localStorage.getItem("dailytech-saved") || "[]")); } catch {}
  }, []);

  const locations = useMemo(() => Array.from(new Set(jobs.map(j => j.location_country).filter(Boolean))).sort(), [jobs]);
  const levels = useMemo(() => Array.from(new Set(jobs.map(j => j.experience_level).filter((x): x is string => Boolean(x && x !== "Not specified")))).sort(), [jobs]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = jobs.filter(j => {
      const text = [j.company_name, j.job_title, j.location_country, plainText(j.job_description)].join(" ").toLowerCase();
      return (!q || text.includes(q)) &&
        (mode === "All work modes" || (j.work_mode || "Unknown") === mode) &&
        (place === "All locations" || j.location_country === place) &&
        (level === "All experience levels" || j.experience_level === level) &&
        (!showSaved || saved.includes(j.application_url));
    });
    return result.sort((a,b) => sort === "Company A-Z" ? a.company_name.localeCompare(b.company_name) : sort === "Title A-Z" ? a.job_title.localeCompare(b.job_title) : new Date(b.posted_at || 0).getTime() - new Date(a.posted_at || 0).getTime());
  }, [jobs, query, mode, place, level, sort, showSaved, saved]);

  const remote = jobs.filter(j => j.work_mode === "Remote").length;
  const companies = new Set(jobs.map(j => j.company_name)).size;
  const today = jobs.filter(j => j.posted_at && new Date(j.posted_at).toDateString() === new Date().toDateString()).length;

  function toggleSave(url: string) {
    const next = saved.includes(url) ? saved.filter(x => x !== url) : [...saved, url];
    setSaved(next); localStorage.setItem("dailytech-saved", JSON.stringify(next));
  }
  function reset() {
    setQuery(""); setMode("All work modes"); setPlace("All locations"); setLevel("All experience levels"); setSort("Newest first"); setShowSaved(false); setLimit(25);
  }
  function dateLabel(value?: string | null) {
    if (!value) return "Date not provided";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Date not provided" : date.toLocaleDateString(undefined, {month:"short",day:"numeric",year:"numeric"});
  }

  return <main className="shell">
    <aside className="sidebar">
      <a className="brand" href="#"><span className="brand-mark">D</span><span>DailyTech<span className="brand-muted"> Jobs</span></span></a>
      <div className="side-label">DISCOVER</div>
      <button className={!showSaved ? "nav-item active" : "nav-item"} onClick={() => {setShowSaved(false);setLimit(25);}}><Layers3 size={18}/> All opportunities</button>
      <button className={showSaved ? "nav-item active" : "nav-item"} onClick={() => {setShowSaved(true);setLimit(25);}}><Bookmark size={18}/> Saved jobs <span className="nav-count">{saved.length}</span></button>
      <div className="side-card"><div className="pulse"></div><b>Daily job collection</b><p>Public employer job feeds are checked automatically by our scheduled collector.</p><span className="side-status">AUTOMATED DAILY FEED</span></div>
      <div className="sidebar-foot"><span className="avatar">DT</span><span><b>DailyTech Jobs</b><small>US software roles</small></span></div>
    </aside>
    <section className="main">
      <header className="topbar"><div className="crumb">Home <span>/</span> {showSaved ? "Saved jobs" : "Job board"}</div><div className="top-right"><span className="live-dot"></span> UNITED STATES <span className="date-label">DAILY FEED</span></div></header>
      <div className="content">
        <section className="welcome-row"><div><div className="eyebrow">YOUR NEXT OPPORTUNITY STARTS HERE</div><h1>Find work that<br/><em>moves you forward.</em></h1><p className="subhead">Explore software opportunities from employers across the United States.</p></div><div className="hero-art"><div className="orbit orbit-one"></div><div className="orbit orbit-two"></div><div className="hero-core"><BriefcaseBusiness size={34}/></div><span className="float-tag tag-one">Discover</span><span className="float-tag tag-two">Grow</span></div></section>
        <section className="stats-grid">
          <div className="stat-card"><span className="stat-icon blue"><BriefcaseBusiness size={18}/></span><span className="stat-label">ALL LISTINGS</span><strong>{loaded ? jobs.length.toLocaleString() : "..."}</strong><small>Collected job records</small></div>
          <div className="stat-card"><span className="stat-icon green"><Monitor size={18}/></span><span className="stat-label">REMOTE ROLES</span><strong>{loaded ? remote.toLocaleString() : "..."}</strong><small>Marked as remote</small></div>
          <div className="stat-card"><span className="stat-icon violet"><Building2 size={18}/></span><span className="stat-label">COMPANIES</span><strong>{loaded ? companies.toLocaleString() : "..."}</strong><small>Companies represented</small></div>
          <div className="stat-card"><span className="stat-icon amber"><RefreshCw size={18}/></span><span className="stat-label">NEW TODAY</span><strong>{loaded ? today.toLocaleString() : "..."}</strong><small>{lastUpdated ? "Feed checked " + new Date(lastUpdated).toLocaleDateString() : "Daily feed status"}</small></div>
        </section>
        <section className="jobs-section">
          <div className="section-heading"><div><div className="eyebrow">EXPLORE THE OPPORTUNITIES</div><h2>{showSaved ? "Your saved jobs" : "Latest software jobs"}</h2><p className="section-subtitle">Search, compare and apply directly on employer websites.</p></div><span className="result-count">{filtered.length.toLocaleString()} MATCHES</span></div>
          <div className="filters-panel">
            <div className="search-box"><Search size={18}/><input value={query} onChange={e => {setQuery(e.target.value);setLimit(25);}} placeholder="Search job title, company or keyword..." aria-label="Search jobs"/></div>
            <div className="filter-grid">
              <label>Work arrangement<select value={mode} onChange={e => setMode(e.target.value)}><option>All work modes</option><option>Remote</option><option>Hybrid</option><option>On-site</option><option>Unknown</option></select></label>
              <label>Experience level<select value={level} onChange={e => setLevel(e.target.value)}><option>All experience levels</option>{levels.map(x => <option key={x}>{x}</option>)}</select></label>
              <label>Location<select value={place} onChange={e => setPlace(e.target.value)}><option>All locations</option>{locations.map(x => <option key={x}>{x}</option>)}</select></label>
              <label>Sort by<select value={sort} onChange={e => setSort(e.target.value)}><option>Newest first</option><option>Company A-Z</option><option>Title A-Z</option></select></label>
            </div>
            <div className="filter-footer"><span><SlidersHorizontal size={14}/> Refine your search</span><button onClick={reset}><X size={13}/> Clear filters</button></div>
          </div>
          <div className="list-heading"><span>{showSaved ? "SAVED OPPORTUNITIES" : "AVAILABLE POSITIONS"}</span><span>Showing {Math.min(limit,filtered.length)} of {filtered.length}</span></div>
          <div className="job-list">
            {filtered.slice(0,limit).map(job => {
              const isSaved = saved.includes(job.application_url);
              const isExpanded = expanded.includes(job.application_url);
              const description = plainText(job.job_description);
              return <article className="job-card" key={job.application_url}>
                <div className="company-logo">{(job.company_name || "?").slice(0,1).toUpperCase()}</div>
                <div className="job-main"><div className="job-company">{job.company_name}</div><h3>{job.job_title}</h3>
                  <div className="job-meta"><span><MapPin size={14}/>{job.location_country || "United States"}</span><span><BriefcaseBusiness size={14}/>{job.work_mode || "Unknown"}</span><span><Clock3 size={14}/>{dateLabel(job.posted_at)}</span></div>
                  <p className={isExpanded ? "job-description expanded" : "job-description"}>{description || "Visit the employer application page for the full description."}</p>
                  <div className="job-bottom"><div className="job-tags"><span>United States</span>{job.experience_level && job.experience_level !== "Not specified" && <span>{job.experience_level}</span>}{job.sponsorship_status && <span>{job.sponsorship_status}</span>}</div><button className="details-btn" onClick={() => setExpanded(old => isExpanded ? old.filter(x => x !== job.application_url) : [...old,job.application_url])}>{isExpanded ? "Show less" : "Read description"}</button></div>
                </div>
                <div className="job-actions"><button className={isSaved ? "save-btn saved" : "save-btn"} onClick={() => toggleSave(job.application_url)} aria-label="Save job" title="Save job"><Bookmark size={17} fill={isSaved ? "currentColor" : "none"}/></button><a className="apply-btn" href={job.application_url} target="_blank" rel="noreferrer">Apply <ArrowUpRight size={15}/></a></div>
              </article>;
            })}
            {filtered.length === 0 && <div className="empty-state"><div className="empty-icon"><Search size={25}/></div><h3>{jobs.length === 0 ? "Your job feed is getting ready" : "No matching opportunities"}</h3><p>{jobs.length === 0 ? "New listings will appear after the collector runs." : "Try changing your keywords or filters."}</p><button onClick={reset}>Clear search and filters</button></div>}
          </div>
          {limit < filtered.length && <button className="load-more" onClick={() => setLimit(n => n + 25)}>Load 25 more jobs</button>}
        </section>
        <footer>DailyTech Jobs <span>·</span> Listings come from public employer feeds. Confirm availability, eligibility and work authorization directly with each employer. {lastUpdated && <span>Last feed update: {new Date(lastUpdated).toLocaleString()}</span>}</footer>
      </div>
    </section>
  </main>;
}
