"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, MapPin, BriefcaseBusiness, Bookmark, ExternalLink, RefreshCw, Layers3, Clock3, ArrowUpRight, SlidersHorizontal } from "lucide-react";

type Job = {
  company_name: string;
  job_title: string;
  location_country: string;
  work_mode: string;
  application_url: string;
  job_description: string;
  source_name?: string;
  posted_at?: string | null;
  experience_level?: string;
  sponsorship_status?: string;
  work_authorization?: string;
};

const starterJobs: Job[] = [];

export default function Home() {
  const [jobs, setJobs] = useState<Job[]>(starterJobs);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState("All work modes");
  const [saved, setSaved] = useState<string[]>([]);
  const [showSaved, setShowSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");

  useEffect(() => {
    fetch("/jobs.json", { cache: "no-store" })
      .then((r) => r.ok ? r.json() : [])
      .then((data: Job[] | { jobs?: Job[]; updated_at?: string }) => {
        const list = Array.isArray(data) ? data : data.jobs ?? [];
        setJobs(list);
        if (!Array.isArray(data) && data.updated_at) setLastUpdated(data.updated_at);
      })
      .catch(() => setJobs([]))
      .finally(() => setLoaded(true));
    try { setSaved(JSON.parse(localStorage.getItem("dailytech-saved") || "[]")); } catch {}
  }, []);

  const filtered = useMemo(() => jobs.filter((job) => {
    const haystack = [job.company_name, job.job_title, job.location_country, job.job_description].join(" ").toLowerCase();
    return haystack.includes(query.toLowerCase()) &&
      (mode === "All work modes" || job.work_mode === mode) &&
      (!showSaved || saved.includes(job.application_url));
  }), [jobs, query, mode, showSaved, saved]);

  function toggleSave(url: string) {
    const next = saved.includes(url) ? saved.filter((x) => x !== url) : [...saved, url];
    setSaved(next);
    localStorage.setItem("dailytech-saved", JSON.stringify(next));
  }

  return (
    <main className="shell">
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brand-mark">D</span><span>DailyTech<span className="brand-muted"> Jobs</span></span></a>
        <div className="side-label">WORKSPACE</div>
        <button className={!showSaved ? "nav-item active" : "nav-item"} onClick={() => setShowSaved(false)}><Layers3 size={18}/> All opportunities</button>
        <button className={showSaved ? "nav-item active" : "nav-item"} onClick={() => setShowSaved(true)}><Bookmark size={18}/> Saved jobs <span className="nav-count">{saved.length}</span></button>
        <div className="side-card"><div className="pulse"></div><b>Daily collection</b><p>Job sources are checked automatically by the scheduled GitHub workflow.</p><span className="side-status">WORKFLOW CONNECTED AFTER FIRST RUN</span></div>
        <div className="sidebar-foot"><span className="avatar">DT</span><span><b>DailyTech Workspace</b><small>US software roles</small></span></div>
      </aside>

      <section className="main">
        <header className="topbar"><div className="crumb">Workspace <span>/</span> Opportunities</div><div className="top-right"><span className="live-dot"></span> US JOB MARKET <span className="date-label">DAILY FEED</span></div></header>
        <div className="content">
          <div className="welcome-row"><div><div className="eyebrow">YOUR NEXT OPPORTUNITY STARTS HERE</div><h1>Find work that<br/><em>moves you forward.</em></h1><p className="subhead">A focused feed of software engineering opportunities across the United States.</p></div><div className="hero-art"><div className="orbit orbit-one"></div><div className="orbit orbit-two"></div><div className="hero-core"><BriefcaseBusiness size={34}/></div><span className="float-tag tag-one">Build</span><span className="float-tag tag-two">Grow</span></div></div>

          <div className="stats-grid">
            <div className="stat-card"><span className="stat-icon blue"><BriefcaseBusiness size={18}/></span><span className="stat-label">AVAILABLE LISTINGS</span><strong>{jobs.length}</strong><small>Collected job records</small></div>
            <div className="stat-card"><span className="stat-icon violet"><Bookmark size={18}/></span><span className="stat-label">SAVED BY YOU</span><strong>{saved.length}</strong><small>Your shortlist</small></div>
            <div className="stat-card"><span className="stat-icon green"><RefreshCw size={18}/></span><span className="stat-label">FEED STATUS</span><strong className="status-word">{loaded ? "Ready" : "Loading"}</strong><small>{lastUpdated ? "Updated " + new Date(lastUpdated).toLocaleString() : "Waiting for first collection"}</small></div>
          </div>

          <div className="section-heading"><div><div className="eyebrow">CURATED FOR YOUR SEARCH</div><h2>{showSaved ? "Your saved jobs" : "Latest opportunities"}</h2></div><span className="result-count">{filtered.length} RESULTS</span></div>
          <div className="filters"><div className="search-box"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search role, company or location..."/></div><div className="select-wrap"><SlidersHorizontal size={16}/><select value={mode} onChange={(e) => setMode(e.target.value)}><option>All work modes</option><option>Remote</option><option>Hybrid</option><option>On-site</option><option>Unknown</option></select></div></div>

          <div className="job-list">
            {filtered.map((job) => <article className="job-card" key={job.application_url}>
              <div className="company-logo">{job.company_name.slice(0, 1).toUpperCase()}</div>
              <div className="job-main"><div className="job-company">{job.company_name}</div><h3>{job.job_title}</h3><div className="job-meta"><span><MapPin size={14}/>{job.location_country}</span><span><BriefcaseBusiness size={14}/>{job.work_mode || "Unknown"}</span>{job.experience_level && <span><Clock3 size={14}/>{job.experience_level}</span>}</div><p className="job-description">{job.job_description}</p><div className="job-tags"><span>United States</span>{job.sponsorship_status && <span>{job.sponsorship_status}</span>}</div></div>
              <div className="job-actions"><button className={saved.includes(job.application_url) ? "save-btn saved" : "save-btn"} onClick={() => toggleSave(job.application_url)} aria-label="Save job"><Bookmark size={17} fill={saved.includes(job.application_url) ? "currentColor" : "none"}/></button><a className="apply-btn" href={job.application_url} target="_blank" rel="noreferrer">Apply <ArrowUpRight size={15}/></a></div>
            </article>)}
            {filtered.length === 0 && <div className="empty-state"><div className="empty-icon"><Search size={25}/></div><h3>{jobs.length === 0 ? "Your job feed is getting ready" : "No matching opportunities"}</h3><p>{jobs.length === 0 ? "The dashboard is live. Run the daily collector to bring in verified US software engineering vacancies." : "Try another search or clear your filters."}</p><button onClick={() => {setQuery("");setMode("All work modes");setShowSaved(false);}}>Clear filters</button></div>}
          </div>
          <footer>DailyTech Jobs <span>·</span> Listings are sourced from public employer job feeds. Always confirm eligibility and details on the employer's application page.</footer>
        </div>
      </section>
    </main>
  );
}