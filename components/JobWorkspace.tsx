"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";

type Job = {
  application_url: string; company_name: string; job_title: string;
  location_country: string | null; work_mode: string | null;
  job_description: string | null; posted_at: string | null; source_name: string | null;
  experience_level: string | null; sponsorship_status: string | null;
};
type JobAlert = { id: string; alert_name: string; keywords: string; location: string | null; work_mode: string | null; frequency: "daily" | "weekly"; is_active: boolean; };
type Profile = { id: string; email: string; full_name: string | null; role: string; approval_status: string; created_at: string };
type JobBid = { id: string; client_name: string; opportunity_title: string; company_name: string | null; platform: string | null; opportunity_url: string | null; bid_amount: number | null; currency: string; status: string; deadline_at: string | null; submitted_at: string | null; follow_up_at: string | null; proposal: string | null; notes: string | null; created_at: string };
type Section = "dashboard" | "find-jobs" | "saved-jobs" | "alerts" | "applications" | "profile" | "settings" | "job-quality";


async function fetchAllJobs(supabase: any): Promise<{ data: Job[] | null; error: any }> {
  const allJobs: Job[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .order("posted_at", { ascending: false })
      .range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const page = (data || []) as Job[];
    allJobs.push(...page);
    if (page.length < pageSize) break;
  }
  return { data: allJobs, error: null };
}

export default function JobWorkspace({ initialSection = "dashboard" }: { initialSection?: Section }) {
  const router = useRouter();
  const supabase = createClient() as any;
  const [status, setStatus] = useState("checking");
  const [role, setRole] = useState("member");
  const [email, setEmail] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [savedJobUrls, setSavedJobUrls] = useState<string[]>([]);
  const [selectedJobUrls, setSelectedJobUrls] = useState<string[]>([]);
  const [expandedDescriptionUrls, setExpandedDescriptionUrls] = useState<string[]>([]);
  const [showSelectionReview, setShowSelectionReview] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [sheetsNotice, setSheetsNotice] = useState("");
  const [alerts, setAlerts] = useState<JobAlert[]>([]);
  const [alertName, setAlertName] = useState("");
  const [alertKeywords, setAlertKeywords] = useState("");
  const [alertLocation, setAlertLocation] = useState("");
  const [alertWorkMode, setAlertWorkMode] = useState("");
  const [alertFrequency, setAlertFrequency] = useState<"daily" | "weekly">("daily");
  const [alertBusy, setAlertBusy] = useState(false);
  const [activeSection, setActiveSection] = useState<Section>(initialSection);
  const [savingUrl, setSavingUrl] = useState("");
  const [selectedJobForDetails, setSelectedJobForDetails] = useState<Job | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [qualityRuns, setQualityRuns] = useState<any[]>([]);
  const [sourceHealth, setSourceHealth] = useState<any[]>([]);
  const [qualityMonitorError, setQualityMonitorError] = useState("");
  const [expandedSourceProviders, setExpandedSourceProviders] = useState<string[]>([]);
  const [bids, setBids] = useState<JobBid[]>([]);
  const [bidBusy, setBidBusy] = useState(false);
  const [bidClient, setBidClient] = useState("");
  const [bidTitle, setBidTitle] = useState("");
  const [bidCompany, setBidCompany] = useState("");
  const [bidPlatform, setBidPlatform] = useState("");
  const [bidUrl, setBidUrl] = useState("");
  const [bidAmount, setBidAmount] = useState("");
  const [bidDeadline, setBidDeadline] = useState("");
  const [bidNotes, setBidNotes] = useState("");
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");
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
  const [lastJobsRefresh, setLastJobsRefresh] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;
    let jobsRefreshTimer: ReturnType<typeof setInterval> | null = null;
    let jobsRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;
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
        const { data, error } = await fetchAllJobs(supabase);
        if (!active) return;
        if (error) setNotice("We couldn't load the job listings: " + error.message);
        else { setJobs((data || []) as Job[]); setLastJobsRefresh(new Date()); }
        // Refresh the live job list every five minutes while the member keeps the site open.
        jobsRefreshTimer = setInterval(async () => {
          const { data: refreshedJobs, error: refreshError } = await fetchAllJobs(supabase);
          if (active && !refreshError) { setJobs((refreshedJobs || []) as Job[]); setLastJobsRefresh(new Date()); }
        }, 5 * 60 * 1000);
        // Subscribe to database changes so new or updated jobs appear without waiting for polling.
        jobsRealtimeChannel = supabase
          .channel("live-jobs-feed")
          .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, async () => {
            const { data: liveJobs, error: liveError } = await fetchAllJobs(supabase);
            if (active && !liveError) {
              setJobs((liveJobs || []) as Job[]);
              setLastJobsRefresh(new Date());
            }
          })
          .subscribe();
        const { data: savedData, error: savedError } = await supabase.from("saved_jobs")
          .select("application_url").eq("user_id", session.user.id);
        if (!active) return;
        if (savedError) setNotice("Couldn't load your saved jobs: " + savedError.message);
        else setSavedJobUrls((savedData || []).map((item: {application_url:string}) => item.application_url));
        const { data: alertData, error: alertError } = await supabase.from("job_alerts").select("*").eq("user_id", session.user.id).order("created_at", { ascending: false });
        if (!active) return;
        if (alertError) setNotice("Couldn't load job alerts: " + alertError.message);
        else setAlerts((alertData || []) as JobAlert[]);
        const { data: bidData, error: bidError } = await supabase.from("job_bids").select("*").eq("user_id", session.user.id).order("created_at", { ascending: false });
        if (!active) return;
        if (bidError) setNotice("Couldn't load your bids: " + bidError.message);
        else setBids((bidData || []) as JobBid[]);
        if (profile.role === "admin") {
          const { data: allMembers, error: membersError } = await supabase.from("profiles")
            .select("id,email,full_name,role,approval_status,created_at")
            .order("created_at", { ascending: false });
          if (active && !membersError) setMembers((allMembers || []) as Profile[]);
          if (active && membersError) setNotice("Couldn't load members: " + membersError.message);
          const [{ data: runData, error: runsError }, { data: sourceData, error: sourceError }] = await Promise.all([
            supabase.from("job_quality_runs").select("*").order("completed_at", { ascending: false }).limit(400),
            supabase.from("job_source_health").select("*").order("checked_at", { ascending: false }).limit(1000),
          ]);
          if (active && !runsError) setQualityRuns(runData || []);
          if (active && !sourceError) setSourceHealth(sourceData || []);
          if (active && (runsError || sourceError)) {
            const error = runsError || sourceError;
            setQualityMonitorError(error.message || "The delivery metrics tables are not ready.");
          }
        }
      }
      setLoading(false);
    }
    load();
    return () => {
      active = false;
      if (jobsRefreshTimer) clearInterval(jobsRefreshTimer);
      if (jobsRealtimeChannel) void supabase.removeChannel(jobsRealtimeChannel);
    };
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
    sources: [...new Set(jobs.map(j => j.source_name || "").filter(Boolean))].sort(),
  }), [jobs]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter(j => {
      const matchesQuery = !q || [j.company_name,j.job_title,j.location_country,j.job_description,j.source_name,j.experience_level,j.sponsorship_status,j.work_mode].join(" ").toLowerCase().includes(q);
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
        && (!categoryFilter || getCategory(j) === categoryFilter)
        && (!sourceFilter || (j.source_name || "") === sourceFilter);
    });
  }, [jobs, query, companyFilter, workModeFilter, experienceFilter, locationFilter, sponsorshipFilter, categoryFilter, sourceFilter, dateFilter, dateFrom, dateTo]);

  const visibleJobs = useMemo(() => {
    const list = activeSection === "saved-jobs" ? filtered.filter(job => savedJobUrls.includes(job.application_url)) : [...filtered];
    return list.sort((a, b) => {
      const aDate = a.posted_at ? new Date(a.posted_at).getTime() : 0;
      const bDate = b.posted_at ? new Date(b.posted_at).getTime() : 0;
      if (sortOrder === "oldest") return aDate - bDate;
      if (sortOrder === "company") return a.company_name.localeCompare(b.company_name);
      if (sortOrder === "title") return a.job_title.localeCompare(b.job_title);
      if (sortOrder === "relevance" && query.trim()) {
        const terms = query.toLowerCase().split(/\\s+/).filter(Boolean);
        const score = (job: Job) => terms.reduce((total, term) => total + ([job.job_title, job.company_name, job.location_country, job.job_description, job.source_name].join(" ").toLowerCase().includes(term) ? (job.job_title.toLowerCase().includes(term) ? 4 : 1) : 0), 0);
        return score(b) - score(a) || bDate - aDate;
      }
      return bDate - aDate;
    });
  }, [activeSection, filtered, savedJobUrls, sortOrder, query]);
  const selectedJobs = jobs.filter(job => selectedJobUrls.includes(job.application_url));
  const allVisibleSelected = visibleJobs.length > 0 && visibleJobs.every(job => selectedJobUrls.includes(job.application_url));

  function toggleJobSelection(applicationUrl: string) {
    setSelectedJobUrls(current => current.includes(applicationUrl)
      ? current.filter(url => url !== applicationUrl)
      : [...current, applicationUrl]);
  }

  function toggleSelectAllVisible() {
    setSelectedJobUrls(current => allVisibleSelected
      ? current.filter(url => !visibleJobs.some(job => job.application_url === url))
      : [...new Set([...current, ...visibleJobs.map(job => job.application_url)])]);
  }

  async function saveSelectedJobs() {
    if (bulkBusy || selectedJobs.length === 0) return;
    setBulkBusy(true); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setNotice("Please sign in again to save jobs."); setBulkBusy(false); return; }
    const toSave = selectedJobs.filter(job => !savedJobUrls.includes(job.application_url));
    if (toSave.length === 0) {
      setNotice("All selected jobs are already in Saved Jobs.");
      setBulkBusy(false);
      return;
    }
    const { error } = await supabase.from("saved_jobs").insert(toSave.map(job => ({ user_id: user.id, application_url: job.application_url })));
    if (error) setNotice("Couldn't save selected jobs: " + error.message);
    else {
      setSavedJobUrls(current => [...new Set([...current, ...toSave.map(job => job.application_url)])]);
      setNotice(toSave.length + " selected job" + (toSave.length === 1 ? " has" : "s have") + " been added to Saved Jobs.");
    }
    setBulkBusy(false);
  }

  async function sendSelectedJobsToSheets() {
    if (sheetsBusy || selectedJobs.length === 0) return;
    setSheetsBusy(true);
    setSheetsNotice("Sending selected jobs to Google Sheets…");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Please sign in again before sending jobs.");
      const response = await fetch("/api/admin/export-to-sheets", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ application_urls: selectedJobs.map(job => job.application_url) })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Google Sheets transfer failed.");
      const sheet = result.spreadsheet || {};
      const added = Number(sheet.added ?? 0);
      const updated = Number(sheet.updated ?? 0);
      const skipped = Number(sheet.skipped ?? 0);
      const received = Number(sheet.received ?? result.sent ?? selectedJobs.length);
      if (added + updated === 0 && skipped > 0) {
        setSheetsNotice(`Google Sheets received ${received} job(s), but skipped all ${skipped}. Check the 7-day date rule and make sure each job has a valid posting date.`);
      } else {
        setSheetsNotice(`Google Sheets confirmed: ${added} added, ${updated} updated, ${skipped} skipped (of ${received} received).`);
      }
      if (skipped === 0 && added + updated > 0) {
        setSelectedJobUrls([]);
        setShowSelectionReview(false);
      }
    } catch (error) {
      setSheetsNotice("Transfer error: " + (error instanceof Error ? error.message : "Google Sheets transfer failed. Please try again."));
    } finally {
      setSheetsBusy(false);
    }
  }

  function exportSelectedJobs() {
    if (selectedJobs.length === 0) return;
    const columns: (keyof Job)[] = ["company_name", "job_title", "location_country", "work_mode", "experience_level", "posted_at", "source_name", "application_url", "job_description", "sponsorship_status"];
    const csvCell = (value: unknown) => '"' + String(value ?? "").replace(/"/g, '""') + '"';
    const csv = [columns.join(","), ...selectedJobs.map(job => columns.map(column => csvCell(job[column])).join(","))].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dailytech-selected-jobs-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }

  const jobQuality = useMemo(() => {
    const normalizedUrls = jobs.map(job => {
      try {
        const url = new URL(job.application_url);
        url.hash = "";
        url.search = "";
        return url.toString().replace(/\/$/, "").toLowerCase();
      } catch {
        return (job.application_url || "").trim().toLowerCase();
      }
    });
    const urlCounts = new Map<string, number>();
    normalizedUrls.forEach(url => { if (url) urlCounts.set(url, (urlCounts.get(url) || 0) + 1); });
    const duplicateGroups = [...urlCounts.values()].filter(count => count > 1).length;
    const missingDates = jobs.filter(job => !job.posted_at || !Number.isFinite(new Date(job.posted_at).getTime())).length;
    const sourceCounts = [...jobs.reduce((counts, job) => {
      const source = job.source_name || "Source not recorded";
      counts.set(source, (counts.get(source) || 0) + 1);
      return counts;
    }, new Map<string, number>()).entries()].map(([name, count]) => ({ name, count })).sort((a,b) => b.count-a.count);
    return { duplicateGroups, missingDates, sourceCounts };
  }, [jobs]);

  const groupedSourceHealth = useMemo(() => {
    const groups = new Map<string, any[]>();
    sourceHealth.forEach(source => {
      const provider = String(source.source_name || "Other").trim() || "Other";
      const rows = groups.get(provider) || [];
      rows.push(source);
      groups.set(provider, rows);
    });
    return [...groups.entries()].map(([provider, rows]) => ({
      provider, rows, checked: rows.length,
      healthy: rows.filter(row => row.status === "healthy").length,
      empty: rows.filter(row => row.status === "empty").length,
      failed: rows.filter(row => row.status === "error").length,
      jobs: rows.reduce((sum, row) => sum + Number(row.jobs_found || 0), 0),
      latest: rows.reduce((value, row) => !value || (row.checked_at && new Date(row.checked_at) > new Date(value)) ? row.checked_at : value, null as string | null)
    })).sort((a, b) => b.checked - a.checked || a.provider.localeCompare(b.provider));
  }, [sourceHealth]);

  function toggleSourceProvider(provider: string) {
    setExpandedSourceProviders(current => current.includes(provider)
      ? current.filter(item => item !== provider)
      : [...current, provider]);
  }

  const jobAnalytics = useMemo(() => {
    const countMode = (mode: string) => jobs.filter(job => (job.work_mode || "").toLowerCase().includes(mode)).length;
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentJobs = jobs.filter(job => job.posted_at && new Date(job.posted_at).getTime() >= sevenDaysAgo);
    const latestJobs = [...jobs]
      .filter(job => job.posted_at)
      .sort((a, b) => new Date(b.posted_at as string).getTime() - new Date(a.posted_at as string).getTime())
      .slice(0, 5);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayCount = jobs.filter(job => job.posted_at && new Date(job.posted_at).getTime() >= todayStart.getTime()).length;
    const weeklyTrend = Array.from({ length: 7 }, (_, index) => {
      const day = new Date();
      day.setHours(0, 0, 0, 0);
      day.setDate(day.getDate() - (6 - index));
      const nextDay = new Date(day);
      nextDay.setDate(nextDay.getDate() + 1);
      return {
        label: day.toLocaleDateString("en-US", { weekday: "short" }),
        count: jobs.filter(job => {
          if (!job.posted_at) return false;
          const timestamp = new Date(job.posted_at).getTime();
          return timestamp >= day.getTime() && timestamp < nextDay.getTime();
        }).length,
      };
    });
    const topCompanies = [...jobs.reduce((counts, job) => {
      const name = job.company_name.trim();
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
      return counts;
    }, new Map<string, number>()).entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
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
      todayCount,
      weeklyTrend,
      topCompanies,
      latestJobs,
    };
  }, [jobs]);

  const recommendedJobs = useMemo(() => {
    const activeAlerts = alerts.filter(alert => alert.is_active);
    const scored = jobs.map(job => {
      const searchable = [job.job_title, job.company_name, job.job_description, job.location_country, job.work_mode]
        .join(" ").toLowerCase();
      let score = 0;
      for (const alert of activeAlerts) {
        const terms = (alert.keywords || "").split(/[,;\\n]+/).map(term => term.trim().toLowerCase()).filter(term => term.length > 1);
        const keywordMatches = terms.filter(term => searchable.includes(term));
        score += keywordMatches.length * 3;
        if (alert.location && (job.location_country || "").toLowerCase().includes(alert.location.toLowerCase())) score += 2;
        if (alert.work_mode && (job.work_mode || "").toLowerCase().includes(alert.work_mode.toLowerCase())) score += 2;
      }
      const posted = job.posted_at ? new Date(job.posted_at).getTime() : 0;
      const recencyBonus = posted > 0 ? Math.max(0, 2 - (Date.now() - posted) / (7 * 24 * 60 * 60 * 1000)) : 0;
      return { job, score, posted, rank: score + recencyBonus };
    }).filter(item => !savedJobUrls.includes(item.job.application_url));
    const hasInterests = activeAlerts.some(alert => (alert.keywords || "").trim() || alert.location || alert.work_mode);
    return scored
      .filter(item => !hasInterests || item.score > 0)
      .sort((a, b) => b.rank - a.rank || b.posted - a.posted)
      .slice(0, 4)
      .map(item => item.job);
  }, [jobs, alerts, savedJobUrls]);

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

  async function createJobAlert(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (alertBusy) return;
    setAlertBusy(true); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setNotice("Please sign in again."); setAlertBusy(false); return; }
    const { data, error } = await supabase.from("job_alerts").insert({
      user_id: user.id, alert_name: alertName.trim(), keywords: alertKeywords.trim(),
      location: alertLocation.trim() || null, work_mode: alertWorkMode || null, frequency: alertFrequency
    }).select("*").single();
    if (error) setNotice("Couldn't create alert: " + error.message);
    else {
      setAlerts(current => [data as JobAlert, ...current]);
      setAlertName(""); setAlertKeywords(""); setAlertLocation(""); setAlertWorkMode("");
      setAlertFrequency("daily"); setNotice("Your job alert has been created.");
    }
    setAlertBusy(false);
  }

  async function changeAlert(id: string, changes: Partial<JobAlert>) {
    setNotice("");
    const { data, error } = await supabase.from("job_alerts").update(changes).eq("id", id).select("*").single();
    if (error) setNotice("Couldn't update alert: " + error.message);
    else setAlerts(current => current.map(alert => alert.id === id ? data as JobAlert : alert));
  }

  async function deleteAlert(id: string) {
    const { error } = await supabase.from("job_alerts").delete().eq("id", id);
    if (error) setNotice("Couldn't delete alert: " + error.message);
    else { setAlerts(current => current.filter(alert => alert.id !== id)); setNotice("Alert deleted."); }
  }

  async function createBid(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (bidBusy) return;
    setBidBusy(true); setNotice("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setNotice("Please sign in again."); setBidBusy(false); return; }
    const { data, error } = await supabase.from("job_bids").insert({
      user_id: user.id,
      client_name: bidClient.trim(),
      opportunity_title: bidTitle.trim(),
      company_name: bidCompany.trim() || null,
      platform: bidPlatform.trim() || null,
      opportunity_url: bidUrl.trim() || null,
      bid_amount: bidAmount ? Number(bidAmount) : null,
      deadline_at: bidDeadline ? new Date(bidDeadline + "T23:59:00").toISOString() : null,
      notes: bidNotes.trim() || null
    }).select("*").single();
    if (error) setNotice("Couldn't save bid: " + error.message);
    else {
      setBids(current => [data as JobBid, ...current]);
      setBidClient(""); setBidTitle(""); setBidCompany(""); setBidPlatform("");
      setBidUrl(""); setBidAmount(""); setBidDeadline(""); setBidNotes("");
      setNotice("Opportunity added to Bid Management.");
    }
    setBidBusy(false);
  }

  async function updateBidStatus(id: string, nextStatus: string) {
    setNotice("");
    const changes: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === "Submitted") changes.submitted_at = new Date().toISOString();
    const { data, error } = await supabase.from("job_bids").update(changes).eq("id", id).select("*").single();
    if (error) setNotice("Couldn't update bid: " + error.message);
    else setBids(current => current.map(bid => bid.id === id ? data as JobBid : bid));
  }

  async function deleteBid(id: string) {
    if (!window.confirm("Delete this bid record? This cannot be undone.")) return;
    const { error } = await supabase.from("job_bids").delete().eq("id", id);
    if (error) setNotice("Couldn't delete bid: " + error.message);
    else { setBids(current => current.filter(bid => bid.id !== id)); setNotice("Bid record deleted."); }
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

  const navigation = [
    {id:"dashboard",label:"Dashboard",symbol:"▦"},
    {id:"find-jobs",label:"Find Jobs",symbol:"⌕"},
    {id:"saved-jobs",label:"Saved Jobs",symbol:"♡"},
    {id:"alerts",label:"Job Alerts",symbol:"♧"},
    {id:"applications",label:"Bid Management",symbol:"▤"},
    {id:"profile",label:"My Profile",symbol:"○"},
    {id:"settings",label:"Settings",symbol:"⚙"},
    {id:"job-quality",label:"Job Quality Monitor",symbol:"✓"},
  ] as const;
  return <main style={appShell}>
    <aside style={sidebar}>
      <div style={brandBlock}><div style={brandMark}>D</div><div><strong style={{fontSize:17}}>DailyTech <span style={{color:"#8eacff"}}>Jobs</span></strong><div style={sidebarSub}>CAREER WORKSPACE</div></div></div>
      <div style={navCaption}>WORKSPACE</div>
      {navigation.slice(0,5).map(item=><button key={item.id} onClick={()=>router.push(item.id === "find-jobs" ? "/jobs" : item.id === "saved-jobs" ? "/saved-jobs" : "/" + item.id)} style={navButton(activeSection===item.id)}><span style={navIcon}>{item.symbol}</span>{item.label}{item.id==="saved-jobs" && <span style={navCount}>{savedJobUrls.length}</span>}</button>)}
      <div style={navCaption}>ACCOUNT</div>
      {navigation.slice(5).map(item=><button key={item.id} onClick={()=>router.push("/" + item.id)} style={navButton(activeSection===item.id)}><span style={navIcon}>{item.symbol}</span>{item.label}</button>)}
      <div style={sidebarFooter}><div style={avatar}>{(email[0]||"M").toUpperCase()}</div><div style={{minWidth:0,flex:1}}><strong style={{fontSize:11,display:"block",overflow:"hidden",textOverflow:"ellipsis"}}>{email}</strong><span style={sidebarSub}>{role==="admin"?"Administrator":"Member"}</span></div><button title="Sign out" style={logoutButton} onClick={signOut}>↗</button></div>
    </aside>
    <section style={workspace}>
      <header style={workspaceHeader}><div><div style={muted}>MEMBERS-ONLY US SOFTWARE OPPORTUNITIES</div><h1 style={{fontSize:24,margin:"5px 0"}}>{navigation.find(item=>item.id===activeSection)?.label}</h1></div><span style={muted}>Daily updates · United States opportunities</span></header>
      <div style={workspaceContent}>
        {activeSection==="dashboard" && <>
          <section style={{background:"linear-gradient(120deg,#101b35 0%,#1d3975 58%,#315ede 100%)",borderRadius:20,padding:"30px 32px",color:"#fff",display:"flex",justifyContent:"space-between",alignItems:"center",gap:24,flexWrap:"wrap",boxShadow:"0 14px 34px rgba(25,55,115,.16)"}}>
            <div style={{maxWidth:560}}>
              <div style={{fontSize:11,fontWeight:800,letterSpacing:1.6,color:"#b9ccff"}}>DAILYTECH JOBS · OVERVIEW</div>
              <h2 style={{fontSize:32,lineHeight:1.15,margin:"12px 0 9px",color:"#fff"}}>Welcome back.</h2>
              <p style={{fontSize:14,lineHeight:1.7,color:"#e0e9ff",margin:"0 0 20px"}}>Your next opportunity starts here. Explore fresh US software roles, keep track of promising jobs, and stay focused on your career goals.</p>
              <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
                <button style={{...button,background:"#fff",color:"#19336b",border:"1px solid #fff"}} onClick={()=>router.push("/jobs")}>Explore jobs ↗</button>
                <button style={{...buttonSecondary,background:"rgba(255,255,255,.1)",color:"#fff",border:"1px solid rgba(255,255,255,.35)"}} onClick={()=>router.push("/saved-jobs")}>View saved jobs</button>
              </div>
            </div>
            <div style={{minWidth:160,padding:18,borderRadius:16,background:"rgba(255,255,255,.10)",border:"1px solid rgba(255,255,255,.18)"}}>
              <div style={{fontSize:11,color:"#c7d7ff",fontWeight:700,letterSpacing:1}}>NEW THIS WEEK</div>
              <div style={{fontSize:42,fontWeight:800,letterSpacing:-1,margin:"5px 0"}}>{jobAnalytics.recentCount.toLocaleString()}</div>
              <div style={{fontSize:12,color:"#e0e9ff"}}>recent opportunities</div>
            </div>
          </section>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"end",gap:12,flexWrap:"wrap",margin:"26px 0 13px"}}>
            <div><div style={eyebrow}>YOUR ACTIVITY</div><h3 style={{fontSize:19,margin:"5px 0 0"}}>Workspace at a glance</h3></div>
            <span style={{fontSize:12,color:"#77839a"}}>Updated from the live job board</span>
          </div>
          <div style={statsGrid}>
            <div style={{...statCard,borderTop:"3px solid #315ede"}}><strong style={statNumber}>{jobs.length.toLocaleString()}</strong><span style={muted}>Available jobs</span></div>
            <div style={{...statCard,borderTop:"3px solid #16a078"}}><strong style={statNumber}>{savedJobUrls.length.toLocaleString()}</strong><span style={muted}>Saved jobs</span></div>
            <div style={{...statCard,borderTop:"3px solid #8b5cf6"}}><strong style={statNumber}>{jobAnalytics.companies.toLocaleString()}</strong><span style={muted}>Hiring companies</span></div>
            <div style={{...statCard,borderTop:"3px solid #e69a32"}}><strong style={statNumber}>{jobAnalytics.todayCount.toLocaleString()}</strong><span style={muted}>New or updated today</span></div>
            <div style={{...statCard,borderTop:"3px solid #0f9f91"}}><strong style={statNumber}>{alerts.filter(alert=>alert.is_active).length.toLocaleString()}</strong><span style={muted}>Active job alerts</span></div>
          </div>
          <section style={{...panel,maxWidth:"none",margin:"20px 0 0"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginBottom:8}}>
              <div><div style={eyebrow}>MATCHED TO YOUR INTERESTS</div><h3 style={{margin:"5px 0 0",fontSize:18}}>Recommended for you</h3></div>
              <button style={buttonSecondary} onClick={()=>router.push("/alerts")}>{alerts.some(alert=>alert.is_active) ? "Manage interests" : "Set job preferences"}</button>
            </div>
            <p style={{...muted,margin:"4px 0 12px"}}>{alerts.some(alert=>alert.is_active) ? "Ranked using your active job-alert keywords, location and work-mode preferences." : "Create a job alert to personalize recommendations. Until then, we show the latest opportunities."}</p>
            {recommendedJobs.length===0 ? <div style={{padding:"18px 0",color:"#77839a",fontSize:13}}>No matching recommendations right now. Try broadening your job-alert keywords or explore all available jobs.</div> : recommendedJobs.map(job=><div key={job.application_url} style={{...memberRow,padding:"12px 0"}}>
              <div style={{minWidth:0,flex:1}}>
                <strong style={{fontSize:13,color:"#14213d"}}>{job.job_title}</strong>
                <div style={muted}>{job.company_name} · {job.location_country || "United States"} · {job.work_mode || "Work mode not specified"}</div>
              </div>
              <div style={{display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}>
                <span style={{fontSize:10,color:"#77839a"}}>{formatJobDate(job.posted_at,job.source_name)}</span>
                <button style={buttonSecondary} onClick={()=>setSelectedJobForDetails(job)}>Details</button>
                <a href={job.application_url} target="_blank" rel="noreferrer" style={compactApplyLink}>Apply ↗</a>
              </div>
            </div>)}
            <div style={{marginTop:12}}><button style={button} onClick={()=>router.push("/jobs")}>Browse all jobs ↗</button></div>
          </section>
          <div style={{display:"grid",gridTemplateColumns:"minmax(0,1.5fr) minmax(240px,1fr)",gap:18,marginTop:22}}>
            <section style={{...panel,maxWidth:"none",margin:0}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,marginBottom:12}}><div><div style={eyebrow}>FRESH OPPORTUNITIES</div><h3 style={{margin:"5px 0 0",fontSize:18}}>Latest jobs</h3></div><button style={buttonSecondary} onClick={()=>router.push("/jobs")}>View all</button></div>
              {jobAnalytics.latestJobs.length===0 ? <p style={muted}>No dated job activity is available yet.</p> : jobAnalytics.latestJobs.slice(0,4).map(job=><div key={job.application_url} style={{...memberRow,padding:"13px 0"}}><div style={{minWidth:0,flex:1}}><strong style={{fontSize:13}}>{job.job_title}</strong><div style={muted}>{job.company_name} · {job.location_country || "United States"}</div></div><span style={{fontSize:11,color:"#315ede",fontWeight:700,whiteSpace:"nowrap"}}>{formatJobDate(job.posted_at, job.source_name)}</span></div>)}
            </section>
            <section style={{...panel,maxWidth:"none",margin:0}}>
              <div style={eyebrow}>QUICK ACCESS</div><h3 style={{margin:"5px 0 14px",fontSize:18}}>Your workspace</h3>
              {[{label:"Find opportunities",detail:"Search and filter all jobs",path:"/jobs",symbol:"⌕"},{label:"Saved jobs",detail:savedJobUrls.length+" jobs bookmarked",path:"/saved-jobs",symbol:"♡"},{label:"Job alerts",detail:alerts.length+" alerts configured",path:"/alerts",symbol:"♧"}].map(item=><button key={item.path} onClick={()=>router.push(item.path)} style={{width:"100%",display:"flex",alignItems:"center",gap:12,textAlign:"left",padding:"13px 0",border:0,borderBottom:"1px solid #edf0f5",background:"transparent",cursor:"pointer",color:"#1c2940"}}><span style={{width:34,height:34,borderRadius:10,display:"grid",placeItems:"center",background:"#eef3ff",color:"#315ede",fontSize:18}}>{item.symbol}</span><span style={{flex:1}}><strong style={{display:"block",fontSize:13}}>{item.label}</strong><span style={{fontSize:11,color:"#77839a"}}>{item.detail}</span></span><span style={{color:"#8792a6"}}>›</span></button>)}
            </section>
          </div>
        </>}

      {activeSection==="job-quality" && <>
        <p style={eyebrow}>TRANSPARENCY & DATA HEALTH</p>
        <h1 style={{fontSize:32,margin:"8px 0"}}>Job Quality Monitor</h1>
        <p style={muted}>A shared overview of the job data currently available on DailyTech Jobs. We only show checks that have actually been performed.</p>
        <div style={statsGrid}>
          <div style={{...statCard,borderTop:"3px solid #315ede"}}><strong style={statNumber}>{jobs.length.toLocaleString()}</strong><span style={muted}>Listings currently available</span></div>
          <div style={{...statCard,borderTop:"3px solid #16a078"}}><strong style={statNumber}>{jobAnalytics.recentCount.toLocaleString()}</strong><span style={muted}>Updated or posted in 7 days</span></div>
          <div style={{...statCard,borderTop:"3px solid #e69a32"}}><strong style={statNumber}>{jobQuality.duplicateGroups.toLocaleString()}</strong><span style={muted}>Possible duplicate URL groups</span></div>
          <div style={{...statCard,borderTop:"3px solid #8b5cf6"}}><strong style={statNumber}>{jobQuality.missingDates.toLocaleString()}</strong><span style={muted}>Listings without a usable date</span></div>
        </div>
        <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
          <h2 style={{marginTop:0,fontSize:18}}>Application link checks</h2>
          <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:8}}><span style={{width:9,height:9,borderRadius:20,background:"#e69a32"}}/><strong style={{fontSize:13}}>Automated link verification is not enabled yet</strong></div>
          <p style={muted}>We haven't tested every employer application link, so we won't label links as working or broken until an actual link-checking process is added.</p>
        </section>
        <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
          <h2 style={{marginTop:0,fontSize:18}}>Job collection sources</h2>
          <p style={muted}>Breakdown of the source labels attached to the current listings.</p>
          {jobQuality.sourceCounts.length===0 ? <p style={muted}>Source information is not available yet.</p> : jobQuality.sourceCounts.map(source=><div key={source.name} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"11px 0",borderBottom:"1px solid #edf0f5"}}><span style={{fontSize:13,color:"#59657b"}}>{source.name}</span><strong>{source.count.toLocaleString()}</strong></div>)}
        </section>
        {role === "admin" && <>
          <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
            <p style={eyebrow}>COLLECTOR DELIVERY REPORT</p>
            <h2 style={{margin:"5px 0 8px",fontSize:20}}>New jobs vs. updates</h2>
            <p style={muted}>Counts come from comparing each collected vacancy with the existing Supabase record before syncing. They are not inferred from the posting date.</p>
            {qualityMonitorError ? <div style={{background:"#fff8e8",border:"1px solid #f1dfb6",borderRadius:10,padding:14,color:"#76531b",fontSize:13,lineHeight:1.6}}>
              Delivery metrics are not available yet: {qualityMonitorError}. If the original <strong>supabase/job_quality_monitoring.sql</strong> has not been run before, run that first. Then run <strong>supabase/job_delivery_accuracy.sql</strong> in the Supabase SQL Editor and wait for the next collector run.
            </div> : qualityRuns.length === 0 ? <p style={muted}>No collector delivery reports have been recorded yet. The next successful run will appear here.</p> : <>
              {(() => {
                const latest = qualityRuns[0];
                const today = new Date(); today.setHours(0,0,0,0);
                const newToday = qualityRuns.filter(run => run.completed_at && new Date(run.completed_at).getTime() >= today.getTime()).reduce((sum,run)=>sum+Number(run.new_jobs||0),0);
                return <>
                  <div style={statsGrid}>
                    <div style={{...statCard,borderTop:"3px solid #16a078"}}><strong style={statNumber}>{Number(latest.new_jobs||0).toLocaleString()}</strong><span style={muted}>New in latest run</span></div>
                    <div style={{...statCard,borderTop:"3px solid #315ede"}}><strong style={statNumber}>{Number(latest.updated_jobs||0).toLocaleString()}</strong><span style={muted}>Updated in latest run</span></div>
                    <div style={{...statCard,borderTop:"3px solid #8b5cf6"}}><strong style={statNumber}>{Number(latest.unchanged_jobs||0).toLocaleString()}</strong><span style={muted}>Unchanged in latest run</span></div>
                    <div style={{...statCard,borderTop:"3px solid #e69a32"}}><strong style={statNumber}>{newToday.toLocaleString()}</strong><span style={muted}>New records today*</span></div>
                    <div style={statCard}><strong style={statNumber}>{Number(latest.active_jobs_after_sync||0).toLocaleString()}</strong><span style={muted}>Active after cleanup</span></div>
                    <div style={statCard}><strong style={statNumber}>{Number(latest.duplicates_removed||0).toLocaleString()}</strong><span style={muted}>Duplicates removed</span></div>
                    <div style={statCard}><strong style={statNumber}>{Number(latest.invalid_removed||0).toLocaleString()}</strong><span style={muted}>Invalid listings rejected</span></div>
                    <div style={statCard}><strong style={statNumber}>{(Number(latest.old_removed||0)+(() => { try { return Number(JSON.parse(latest.notes||"{}").undated_rows_removed||0); } catch { return 0; } })()).toLocaleString()}</strong><span style={muted}>Expired / undated removed</span></div>
                  </div>
                  <p style={{...muted,marginTop:12}}>*Sum of newly inserted database records across today's recorded runs. Latest run completed: {latest.completed_at ? new Date(latest.completed_at).toLocaleString() : "time unavailable"} · Status: {latest.status}.</p>
                  <div style={{display:"flex",gap:10,flexWrap:"wrap",marginTop:10}}>
                    <span style={statusPill}>Sources checked: {latest.source_total ?? 0}</span>
                    <span style={statusPill}>Healthy: {latest.source_healthy ?? 0}</span>
                    <span style={statusPill}>Empty: {latest.source_empty ?? 0}</span>
                    <span style={statusPill}>Failed: {latest.source_failed ?? 0}</span>
                    <span style={statusPill}>Skipped: {latest.source_skipped ?? 0}</span>
                  </div>
                </>;
              })()}
            </>}
          </section>
          <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
            <h2 style={{marginTop:0,fontSize:18}}>Source health by provider</h2>
            <p style={muted}>Providers are grouped for a quick overview. Expand any provider to inspect its individual employer boards and feeds.</p>
            {sourceHealth.length===0 ? <p style={muted}>Source health data will appear after the collector completes its next run.</p> : <>
              <div style={statsGrid}>
                <div style={statCard}><strong style={statNumber}>{sourceHealth.length.toLocaleString()}</strong><span style={muted}>Boards checked</span></div>
                <div style={statCard}><strong style={statNumber}>{sourceHealth.filter(source=>source.status==="healthy").length.toLocaleString()}</strong><span style={muted}>Healthy</span></div>
                <div style={statCard}><strong style={statNumber}>{sourceHealth.filter(source=>source.status==="empty").length.toLocaleString()}</strong><span style={muted}>Empty</span></div>
                <div style={statCard}><strong style={statNumber}>{sourceHealth.filter(source=>source.status==="error").length.toLocaleString()}</strong><span style={muted}>Failed</span></div>
              </div>
              {groupedSourceHealth.map(group=><div key={group.provider} style={{borderTop:"1px solid #edf0f5",padding:"12px 0"}}>
                <button type="button" onClick={()=>toggleSourceProvider(group.provider)} aria-expanded={expandedSourceProviders.includes(group.provider)} style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,textAlign:"left",border:0,background:"transparent",padding:0,cursor:"pointer",color:"#14213d"}}>
                  <span style={{minWidth:0,flex:1}}><strong style={{fontSize:14}}>{group.provider}</strong><span style={{display:"block",fontSize:11,color:"#7c879b",marginTop:4}}>{group.checked} boards · {group.jobs} matching jobs · Last checked {group.latest ? new Date(group.latest).toLocaleString() : "unknown"}</span></span>
                  <span style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",justifyContent:"flex-end"}}>
                    <span style={{fontSize:10,fontWeight:800,color:"#176b45",background:"#e7f7ee",padding:"5px 7px",borderRadius:20}}>{group.healthy} healthy</span>
                    <span style={{fontSize:10,fontWeight:800,color:"#8a641c",background:"#fff8e8",padding:"5px 7px",borderRadius:20}}>{group.empty} empty</span>
                    {group.failed>0 && <span style={{fontSize:10,fontWeight:800,color:"#b42318",background:"#fff0ef",padding:"5px 7px",borderRadius:20}}>{group.failed} failed</span>}
                    <span style={{fontSize:17,color:"#68758d"}}>{expandedSourceProviders.includes(group.provider) ? "−" : "+"}</span>
                  </span>
                </button>
                {expandedSourceProviders.includes(group.provider) && <div style={{marginTop:12,paddingLeft:10,borderLeft:"2px solid #e4e9f2"}}>
                  {[...group.rows].sort((a:any,b:any)=>String(a.company_name||"").localeCompare(String(b.company_name||""))).map((source:any)=><div key={source.source_key} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,padding:"9px 0",borderBottom:"1px solid #f0f2f6"}}>
                    <div style={{minWidth:0,flex:1}}><strong style={{fontSize:12}}>{source.company_name || source.source_key}</strong><div style={muted}>{source.jobs_found||0} matching jobs · {source.checked_at ? new Date(source.checked_at).toLocaleString() : "time unavailable"}</div>{source.error_message && <div style={{fontSize:11,color:"#b45309",marginTop:3,overflowWrap:"anywhere"}}>{source.error_message}</div>}</div>
                    <span style={{fontSize:10,fontWeight:800,color:source.status==="healthy"?"#176b45":source.status==="error"?"#b42318":source.status==="empty"?"#8a641c":"#68758d",background:source.status==="healthy"?"#e7f7ee":source.status==="error"?"#fff0ef":source.status==="empty"?"#fff8e8":"#f1f4f9",padding:"5px 8px",borderRadius:20,textTransform:"uppercase"}}>{source.status}</span>
                  </div>)}
                </div>}
              </div>)}
            </>}
          </section>
          <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
            <h2 style={{marginTop:0,fontSize:18}}>Recent collection runs</h2>
            {qualityRuns.slice(0,12).map(run=><div key={run.id} style={{display:"grid",gridTemplateColumns:"minmax(130px,1.2fr) repeat(4,minmax(65px,1fr))",gap:8,alignItems:"center",padding:"10px 0",borderBottom:"1px solid #edf0f5",fontSize:11}}>
              <span style={{color:"#59657b"}}>{run.completed_at ? new Date(run.completed_at).toLocaleString() : "—"}</span><strong>{Number(run.new_jobs||0)} new</strong><span>{Number(run.updated_jobs||0)} updated</span><span>{Number(run.duplicates_removed||0)} dupes</span><span style={{fontWeight:800,color:run.status==="success"?"#176b45":run.status==="partial"?"#8a641c":"#b42318"}}>{run.status}</span>
            </div>)}
          </section>
        </>}
        <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
          <h2 style={{marginTop:0,fontSize:18}}>Last successful page refresh</h2>
          <strong style={{fontSize:15,color:"#14213d"}}>{lastJobsRefresh ? lastJobsRefresh.toLocaleString() : "Not available"}</strong>
          <p style={muted}>The job list refreshes automatically every five minutes while this page remains open. This timestamp reflects the last successful refresh in your current session, not the collector's last run.</p>
        </section>
      </>}
      {(activeSection==="find-jobs" || activeSection==="saved-jobs") && <>
        <p style={eyebrow}>MEMBER JOB BOARD</p><h1 style={{fontSize:36,margin:"8px 0"}}>Find your next opportunity.</h1>
        <p style={muted}>Browse current US software vacancies collected from employer career sites.</p>
      </>}
      {activeSection==="dashboard" && role === "admin" && <section style={{...panel,maxWidth:"none",margin:"28px 0"}}>
        <p style={eyebrow}>PLATFORM OVERVIEW</p><h2 style={{marginTop:0}}>Job board analytics</h2>
        <p style={muted}>A live snapshot of the opportunities currently available in DailyTech Jobs.</p>
        <div style={statsGrid}>
          <div style={statCard}><strong style={statNumber}>{jobs.length.toLocaleString()}</strong><span style={muted}>Available jobs</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.todayCount.toLocaleString()}</strong><span style={muted}>New or updated today</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.recentCount.toLocaleString()}</strong><span style={muted}>New or updated in 7 days</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.companies.toLocaleString()}</strong><span style={muted}>Hiring companies</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.remote.toLocaleString()}</strong><span style={muted}>Remote jobs</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.hybrid.toLocaleString()}</strong><span style={muted}>Hybrid jobs</span></div>
          <div style={statCard}><strong style={statNumber}>{jobAnalytics.onsite.toLocaleString()}</strong><span style={muted}>On-site jobs</span></div>
          <div style={statCard}><strong style={statNumber}>{members.filter(m=>m.approval_status==="approved").length.toLocaleString()}</strong><span style={muted}>Approved members</span></div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:18,marginTop:24}}>
          <div style={{background:"#f8faff",border:"1px solid #e8edf7",borderRadius:12,padding:18}}>
            <h3 style={{margin:"0 0 5px",fontSize:16}}>Seven-day posting trend</h3>
            <p style={muted}>Number of jobs by posting date.</p>
            <div style={{display:"grid",gap:12,marginTop:18}}>
              {jobAnalytics.weeklyTrend.map(day=><div key={day.label} style={{display:"grid",gridTemplateColumns:"34px 1fr 28px",gap:9,alignItems:"center"}}>
                <span style={{fontSize:12,color:"#68758d"}}>{day.label}</span>
                <div style={{height:10,background:"#e7ecf5",borderRadius:20,overflow:"hidden"}}>
                  <div style={{height:"100%",width:(day.count / Math.max(1,...jobAnalytics.weeklyTrend.map(item=>item.count)) * 100)+"%",background:"#315ede",borderRadius:20}} />
                </div>
                <strong style={{fontSize:12,textAlign:"right"}}>{day.count}</strong>
              </div>)}
            </div>
          </div>
          <div style={{background:"#f8faff",border:"1px solid #e8edf7",borderRadius:12,padding:18}}>
            <h3 style={{margin:"0 0 5px",fontSize:16}}>Work arrangement</h3>
            <p style={muted}>Breakdown based on the work-mode data available.</p>
            {[{label:"Remote",count:jobAnalytics.remote},{label:"Hybrid",count:jobAnalytics.hybrid},{label:"On-site",count:jobAnalytics.onsite}].map(item=><div key={item.label} style={{display:"flex",justifyContent:"space-between",padding:"11px 0",borderBottom:"1px solid #e8edf5"}}>
              <span style={{fontSize:13,color:"#59657b"}}>{item.label}</span><strong>{item.count.toLocaleString()}</strong>
            </div>)}
          </div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:18,marginTop:18}}>
          <div style={{background:"#f8faff",border:"1px solid #e8edf7",borderRadius:12,padding:18}}>
            <h3 style={{marginTop:0,fontSize:16}}>Top hiring companies</h3>
            {jobAnalytics.topCompanies.length===0 ? <p style={muted}>No company data available.</p> : jobAnalytics.topCompanies.map((company,index)=><div key={company.name} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:"1px solid #e8edf5"}}>
              <span style={{fontSize:13,color:"#59657b"}}>{index+1}. {company.name}</span><strong>{company.count}</strong>
            </div>)}
          </div>
          <div style={{background:"#f8faff",border:"1px solid #e8edf7",borderRadius:12,padding:18}}>
            <h3 style={{marginTop:0,fontSize:16}}>Recent job activity</h3>
            {jobAnalytics.latestJobs.length === 0 ? <p style={muted}>No dated job activity is available yet.</p> : jobAnalytics.latestJobs.map(job => <div key={job.application_url} style={{padding:"10px 0",borderBottom:"1px solid #e8edf5"}}>
              <strong style={{fontSize:13}}>{job.job_title}</strong><div style={muted}>{job.company_name} · {new Date(job.posted_at as string).toLocaleDateString()}</div>
            </div>)}
          </div>
        </div>
      </section>}
      {activeSection==="dashboard" && role === "admin" && <section style={{...panel,maxWidth:"none",margin:"28px 0"}}>
        <p style={eyebrow}>SYSTEM HEALTH & ALERTS</p><h2 style={{marginTop:0}}>Admin control centre</h2>
        <p style={muted}>Operational signals from the latest recorded collection runs and source checks.</p>
        <div style={statsGrid}>
          <div style={statCard}><strong style={statNumber}>{qualityRuns.length.toLocaleString()}</strong><span style={muted}>Recorded collection runs</span></div>
          <div style={statCard}><strong style={statNumber}>{sourceHealth.filter(source=>source.status==="error").length.toLocaleString()}</strong><span style={muted}>Sources currently reporting errors</span></div>
          <div style={statCard}><strong style={statNumber}>{qualityRuns.filter(run=>run.status==="partial"||run.status==="error"||run.status==="failed").length.toLocaleString()}</strong><span style={muted}>Partial / failed recorded runs</span></div>
        </div>
        <div style={{marginTop:16}}>
          <strong style={{fontSize:14}}>Latest system signals</strong>
          {sourceHealth.filter(source=>source.status==="error").slice(0,5).map((source,index)=><div key={source.source_key||index} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"10px 0",borderBottom:"1px solid #edf0f5"}}>
            <span style={{minWidth:0,fontSize:12,color:"#59657b"}}><strong style={{color:"#14213d"}}>{source.source_name || "Source"}:</strong> {source.company_name || source.source_key} {source.error_message ? "· "+source.error_message : ""}</span><span style={{fontSize:10,fontWeight:800,color:"#b42318"}}>SOURCE ERROR</span>
          </div>)}
          {qualityRuns.length>0 && (qualityRuns[0].status==="partial" || qualityRuns[0].status==="error" || qualityRuns[0].status==="failed") && <p style={{fontSize:12,color:"#b42318",margin:"10px 0"}}>Latest collection run reports {qualityRuns[0].status} status ({qualityRuns[0].completed_at ? new Date(qualityRuns[0].completed_at).toLocaleString() : "time unavailable"}).</p>}
          {sourceHealth.every(source=>source.status!=="error") && (!qualityRuns.length || !["partial","error","failed"].includes(qualityRuns[0].status)) && <p style={{fontSize:12,color:"#176b45",margin:"10px 0"}}>No source errors or unsuccessful latest runs are currently recorded.</p>}
        </div>
        <div style={{display:"flex",gap:9,flexWrap:"wrap",marginTop:12}}>
          <button style={button} onClick={()=>router.push("/job-quality")}>Open job quality & collection history ↗</button>
          <button style={buttonSecondary} onClick={()=>document.getElementById("member-management")?.scrollIntoView({behavior:"smooth"})}>Manage members ↓</button>
        </div>
      </section>}
      {activeSection==="dashboard" && role === "admin" && <section style={{...panel,maxWidth:"none",margin:"28px 0"}}>
        <div id="member-management"><p style={eyebrow}>ADMINISTRATION</p><h2 style={{marginTop:0}}>Member management</h2></div>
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

      {(activeSection==="find-jobs" || activeSection==="saved-jobs") && <>
        <p style={eyebrow}>{activeSection==="saved-jobs"?"YOUR SHORTLIST":"OPPORTUNITIES"}</p><h2 style={{fontSize:28,margin:"8px 0"}}>{activeSection==="saved-jobs"?"Saved jobs":"Find your next opportunity"}</h2><p style={muted}>{activeSection==="saved-jobs"?"Your bookmarked opportunities.":"Browse and filter current US software vacancies."}</p>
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
          <label style={filterLabel}>Listing source<select value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)} style={filterSelect}><option value="">All sources</option>{filterOptions.sources.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Date posted / updated<select value={dateFilter} onChange={e=>setDateFilter(e.target.value)} style={filterSelect}><option value="any">Any time</option><option value="24h">Past 24 hours</option><option value="3d">Past 3 days</option><option value="7d">Past 7 days</option><option value="30d">Past 30 days</option><option value="custom">Custom date range</option></select></label>
          {dateFilter === "custom" && <>
            <label style={filterLabel}>Date from<input type="date" value={dateFrom} max={dateTo || undefined} onChange={e=>setDateFrom(e.target.value)} style={filterSelect}/></label>
            <label style={filterLabel}>Date until<input type="date" value={dateTo} min={dateFrom || undefined} onChange={e=>setDateTo(e.target.value)} style={filterSelect}/></label>
          </>}
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginTop:14}}>
          <span style={{fontSize:12,fontWeight:700,color:"#59657b"}}>Quick view:</span>
          <button type="button" style={dateFilter==="24h"?button:buttonSecondary} onClick={()=>{setDateFilter("24h");setSortOrder("newest");}}>Past 24 hours</button>
          <button type="button" style={dateFilter==="7d"?button:buttonSecondary} onClick={()=>{setDateFilter("7d");setSortOrder("newest");}}>Recently posted · 7 days</button>
          <button type="button" style={buttonSecondary} onClick={()=>{setDateFilter("any");setSortOrder("newest");}}>All recent jobs</button>
          <label style={{display:"flex",alignItems:"center",gap:7,fontSize:12,color:"#59657b",marginLeft:"auto"}}>Sort by
            <select aria-label="Sort jobs" value={sortOrder} onChange={e=>setSortOrder(e.target.value)} style={{...filterSelect,minWidth:145}}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="relevance" disabled={!query.trim()}>Keyword relevance</option><option value="company">Company A–Z</option><option value="title">Job title A–Z</option>
            </select>
          </label>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginTop:14}}>
          <p style={muted}>{filtered.length.toLocaleString()} matching listings · {jobs.length.toLocaleString()} total</p>
          <button style={buttonSecondary} onClick={()=>{setQuery("");setCompanyFilter("");setWorkModeFilter("");setExperienceFilter("");setLocationFilter("");setSponsorshipFilter("");setCategoryFilter("");setSourceFilter("");setDateFilter("any");setDateFrom("");setDateTo("");setSortOrder("newest");}}>Clear all filters</button>
        </div>
      </div>
      {role === "admin" && <section style={{...panel,maxWidth:"none",margin:"0 0 16px",padding:18}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <label style={{display:"flex",alignItems:"center",gap:9,fontSize:13,fontWeight:700,color:"#263653",cursor:"pointer"}}>
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} disabled={visibleJobs.length===0} /> Select all {visibleJobs.length ? visibleJobs.length.toLocaleString() + " visible jobs" : "jobs"}
          </label>
          <strong style={{fontSize:13,color:"#315ede"}}>{selectedJobs.length} selected</strong>
        </div>
        {selectedJobs.length > 0 && <>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:14}}>
            <button style={button} onClick={saveSelectedJobs} disabled={bulkBusy}>{bulkBusy ? "Saving..." : "♡ Save selected"}</button>
            <button style={button} onClick={sendSelectedJobsToSheets} disabled={sheetsBusy}>{sheetsBusy ? "Sending..." : "↗ Send selected to Google Sheets"}</button>
            {sheetsNotice && <p role="status" aria-live="polite" style={{...muted,flexBasis:"100%",margin:"4px 0",padding:"10px",border:"1px solid #cbd5e1",borderRadius:8,whiteSpace:"normal"}}>{sheetsNotice}</p>}
            <button style={buttonSecondary} onClick={exportSelectedJobs}>↓ Export CSV</button>
            <button style={buttonSecondary} onClick={()=>setShowSelectionReview(value=>!value)}>{showSelectionReview ? "Hide review" : "Review selected"}</button>
            <button style={buttonDanger} onClick={()=>{setSelectedJobUrls([]);setShowSelectionReview(false);}}>Clear selection</button>
          </div>
          {showSelectionReview && <div style={{marginTop:14,borderTop:"1px solid #edf0f5",paddingTop:12}}>
            <strong style={{fontSize:13}}>Your selected jobs</strong>
            {selectedJobs.map(job=><div key={job.application_url} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"9px 0",borderBottom:"1px solid #f0f2f6"}}>
              <div style={{minWidth:0}}><strong style={{fontSize:12}}>{job.job_title}</strong><div style={muted}>{job.company_name} · {job.location_country || "United States"}</div></div>
              <button style={buttonSecondary} onClick={()=>toggleJobSelection(job.application_url)}>Remove</button>
            </div>)}
          </div>}
        </>}
      </section>}
      {jobs.length === 0 ? <section style={panel}><h2>No job listings yet</h2><p style={muted}>The next successful daily collection will populate this board.</p></section> : visibleJobs.length === 0 ? <section style={panel}><h2>{activeSection === "saved-jobs" ? "No saved jobs yet" : "No matching jobs"}</h2><p style={muted}>{activeSection === "saved-jobs" ? "Use the Save job button on any listing to keep it here for later." : "Try changing or clearing your filters."}</p></section> : <div className="desktop-job-table" style={{...jobTableWrap, maxWidth:"none"}}>
        <table style={jobTable}>
          <thead><tr>
            {role === "admin" && <th style={jobTh}><input aria-label="Select all visible jobs" type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} /></th>}
            <th style={jobTh}>Company</th><th style={jobTh}>Job title & description</th><th style={jobTh}>Location</th><th style={jobTh}>Work mode</th><th style={jobTh}>Date</th><th style={jobTh}>Experience</th><th style={jobTh}>Actions</th>
          </tr></thead>
          <tbody>{visibleJobs.map(job => {
            const expanded = expandedDescriptionUrls.includes(job.application_url);
            const description = (job.job_description || "Visit the employer website for the full description.").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
            const shortDescription = description.length > 115 ? description.slice(0, 115).trimEnd() + "…" : description;
            return <tr key={job.application_url} style={{background:selectedJobUrls.includes(job.application_url)?"#f1f5ff":"#fff"}}>
              {role === "admin" && <td style={jobTd}><input aria-label={"Select " + job.job_title + " at " + job.company_name} type="checkbox" checked={selectedJobUrls.includes(job.application_url)} onChange={()=>toggleJobSelection(job.application_url)} /></td>}
              <td style={jobTd}><strong>{job.company_name}</strong>{job.source_name && <span style={{display:"block",fontSize:10,color:"#7c879b",marginTop:4}}>Source: {job.source_name === "YubHub" ? <a href="https://yubhub.co" target="_blank" rel="noreferrer" style={{color:"#315ede",textDecoration:"underline"}}>YubHub</a> : job.source_name === "StrideRecruit" ? <a href="https://striderecruit.com" target="_blank" rel="noreferrer" style={{color:"#315ede",textDecoration:"underline"}}>StrideRecruit</a> : job.source_name === "Himalayas" || job.source_name === "Jobs Every Hour" || job.source_name === "USAJOBS" || job.source_name === "Jobicy" || job.source_name === "JobTech Dev" || job.source_name === "Remote First Jobs" ? <a href={job.application_url} target="_blank" rel="noreferrer" style={{color:"#315ede",textDecoration:"underline"}}>{job.source_name}</a> : job.source_name}</span>}{isNewToday(job.posted_at, job.source_name) && <span style={{...newTodayBadge,display:"block",width:"fit-content",marginTop:5}}>NEW TODAY</span>}</td>
              <td style={{...jobTd,minWidth:260,maxWidth:390}}><strong style={{color:"#14213d"}}>{job.job_title}</strong><div style={{fontSize:11,color:"#7c879b",lineHeight:1.45,marginTop:4,overflowWrap:"anywhere"}}>{expanded ? description : shortDescription}{description.length > 115 && <button type="button" onClick={()=>setExpandedDescriptionUrls(current=>expanded?current.filter(url=>url!==job.application_url):[...current,job.application_url])} style={descriptionToggle}>{expanded ? " Show less" : " More"}</button>}</div></td>
              <td style={jobTd}>{job.location_country || "United States"}</td>
              <td style={jobTd}>{job.work_mode || "—"}</td>
              <td style={{...jobTd,whiteSpace:"nowrap"}}>{formatJobDate(job.posted_at, job.source_name)}</td>
              <td style={jobTd}>{job.experience_level || "—"}</td>
              <td style={jobTd}><div style={{display:"flex",gap:6,alignItems:"center",whiteSpace:"nowrap"}}><button style={buttonSecondary} onClick={()=>setSelectedJobForDetails(job)}>Details</button><button style={compactSaveButton} onClick={()=>toggleSavedJob(job.application_url)} disabled={savingUrl === job.application_url}>{savingUrl === job.application_url ? "..." : savedJobUrls.includes(job.application_url) ? "♥ Saved" : "♡ Save"}</button><a href={job.application_url} target="_blank" rel="noreferrer" style={compactApplyLink}>Apply ↗</a></div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}

      </>}
            {visibleJobs.length > 0 && <div className="mobile-job-cards">
        {visibleJobs.map(job => {
          const description = (job.job_description || "Visit the employer website for the full description.").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim();
          const expanded = expandedDescriptionUrls.includes(job.application_url);
          return <article className="mobile-job-card" key={job.application_url}>
            <div className="mobile-card-heading"><strong>{job.company_name}</strong>{isNewToday(job.posted_at, job.source_name) && <span>NEW</span>}</div>
            <h3>{job.job_title}</h3>
            <div className="mobile-job-meta"><span>{job.location_country || "United States"}</span><span>{job.work_mode || "Not specified"}</span><span>{formatJobDate(job.posted_at, job.source_name)}</span></div>
            <p>{expanded ? description : description.slice(0, 160) + (description.length > 160 ? "…" : "")}
              {description.length > 160 && <button type="button" onClick={() => setExpandedDescriptionUrls(current => expanded ? current.filter(url => url !== job.application_url) : [...current, job.application_url])}>{expanded ? "Show less" : "Read more"}</button>}
            </p>
            <div className="mobile-job-actions">
              {role === "admin" && <label><input type="checkbox" checked={selectedJobUrls.includes(job.application_url)} onChange={() => toggleJobSelection(job.application_url)} /> Select</label>}
              <button type="button" className="mobile-details-button" onClick={() => setSelectedJobForDetails(job)}>View details</button>
              <button type="button" onClick={() => toggleSavedJob(job.application_url)} disabled={savingUrl === job.application_url}>{savingUrl === job.application_url ? "Saving…" : savedJobUrls.includes(job.application_url) ? "♥ Saved" : "♡ Save"}</button>
              <a href={job.application_url} target="_blank" rel="noreferrer">Apply now ↗</a>
            </div>
          </article>;
        })}
      </div>}
      {selectedJobForDetails && <div className="job-details-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedJobForDetails(null); }}>
        <section className="job-details-sheet" role="dialog" aria-modal="true" aria-labelledby="job-details-title">
          <div className="job-details-topbar">
            <span>JOB DETAILS</span>
            <button type="button" aria-label="Close job details" onClick={() => setSelectedJobForDetails(null)}>✕</button>
          </div>
          <div className="job-details-content">
            <p className="job-details-company">{selectedJobForDetails.company_name}</p>
            <h2 id="job-details-title">{selectedJobForDetails.job_title}</h2>
            <div className="job-details-tags">
              <span>⌖ {selectedJobForDetails.location_country || "United States"}</span>
              <span>{selectedJobForDetails.work_mode || "Work mode not specified"}</span>
              <span>{formatJobDate(selectedJobForDetails.posted_at, selectedJobForDetails.source_name)}</span>
              {selectedJobForDetails.experience_level && <span>{selectedJobForDetails.experience_level}</span>}
              {selectedJobForDetails.sponsorship_status && <span>Visa: {selectedJobForDetails.sponsorship_status}</span>}
            </div>
            <div className="job-details-section">
              <h3>Job description & requirements</h3>
              <div className="job-details-description">{(selectedJobForDetails.job_description || "The employer has not provided a description in this listing. Open the employer's application page for complete details.").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim()}</div>
            </div>
            <div className="job-details-source">Listing source: {selectedJobForDetails.source_name ? <a href={selectedJobForDetails.source_name === "YubHub" ? "https://yubhub.co" : selectedJobForDetails.source_name === "StrideRecruit" ? "https://striderecruit.com" : selectedJobForDetails.application_url} target="_blank" rel="noreferrer">{selectedJobForDetails.source_name}</a> : "Not specified"}</div>
          </div>
          <div className="job-details-footer">
            <button type="button" onClick={() => toggleSavedJob(selectedJobForDetails.application_url)} disabled={savingUrl === selectedJobForDetails.application_url}>{savingUrl === selectedJobForDetails.application_url ? "Saving…" : savedJobUrls.includes(selectedJobForDetails.application_url) ? "♥ Saved" : "♡ Save job"}</button>
            <a href={selectedJobForDetails.application_url} target="_blank" rel="noreferrer">Apply on employer site ↗</a>
          </div>
        </section>
      </div>}
      {activeSection==="alerts" && <>
        <section style={{...panel,maxWidth:"none",marginBottom:18}}>
          <p style={eyebrow}>PERSONALIZED NOTIFICATIONS</p><h2 style={{marginTop:0}}>Create a job alert</h2>
          <p style={muted}>Save the roles you want to hear about. Email delivery will be connected after your preferences are working.</p>
          <form onSubmit={createJobAlert} style={{display:"grid",gap:12}}>
            <label style={filterLabel}>Alert name<input required value={alertName} onChange={e=>setAlertName(e.target.value)} placeholder="e.g. Remote React Developer" style={filterSelect}/></label>
            <label style={filterLabel}>Keywords<input required value={alertKeywords} onChange={e=>setAlertKeywords(e.target.value)} placeholder="e.g. React, frontend, junior" style={filterSelect}/></label>
            <label style={filterLabel}>Location<input value={alertLocation} onChange={e=>setAlertLocation(e.target.value)} placeholder="e.g. United States or Remote" style={filterSelect}/></label>
            <label style={filterLabel}>Work arrangement<select value={alertWorkMode} onChange={e=>setAlertWorkMode(e.target.value)} style={filterSelect}><option value="">Any arrangement</option><option value="Remote">Remote</option><option value="Hybrid">Hybrid</option><option value="On-site">On-site</option></select></label>
            <label style={filterLabel}>Email frequency<select value={alertFrequency} onChange={e=>setAlertFrequency(e.target.value as "daily"|"weekly")} style={filterSelect}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
            <div><button type="submit" style={button} disabled={alertBusy}>{alertBusy ? "Creating..." : "Create alert"}</button></div>
          </form>
        </section>
        <section style={{...panel,maxWidth:"none"}}>
          <h2 style={{marginTop:0}}>Your saved alerts ({alerts.length})</h2>
          {alerts.length===0 ? <p style={muted}>You haven't created any alerts yet. Create your first alert above.</p> : alerts.map(alert=><div key={alert.id} style={memberRow}>
            <div style={{minWidth:220,flex:1}}>
              <strong>{alert.alert_name}</strong>
              <div style={muted}>Keywords: {alert.keywords}</div>
              <div style={muted}>{alert.location || "Any location"} · {alert.work_mode || "Any work arrangement"} · {alert.frequency}</div>
              <span style={statusPill}>{alert.is_active ? "ACTIVE" : "PAUSED"}</span>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button style={buttonSecondary} onClick={()=>changeAlert(alert.id,{is_active:!alert.is_active})}>{alert.is_active ? "Pause" : "Activate"}</button>
              <button style={buttonDanger} onClick={()=>deleteAlert(alert.id)}>Delete</button>
            </div>
          </div>)}
        </section>
      </>}
      {activeSection==="applications" && <>
        <p style={eyebrow}>BIDDER WORKSPACE</p>
        <h2 style={{fontSize:28,margin:"8px 0"}}>Manage your client opportunities</h2>
        <p style={muted}>Record opportunities, track proposal progress and keep an eye on deadlines. Each member sees only their own bid records.</p>
        <div style={statsGrid}>
          <div style={statCard}><strong style={statNumber}>{bids.length}</strong><span style={muted}>Total bids</span></div>
          <div style={statCard}><strong style={statNumber}>{bids.filter(b=>b.status==="Submitted"||b.status==="In discussion").length}</strong><span style={muted}>In progress</span></div>
          <div style={statCard}><strong style={statNumber}>{bids.filter(b=>b.status==="Won").length}</strong><span style={muted}>Won</span></div>
          <div style={statCard}><strong style={statNumber}>{bids.filter(b=>b.status==="Lost").length}</strong><span style={muted}>Lost</span></div>
        </div>
        <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
          <h3 style={{marginTop:0}}>Add an opportunity</h3>
          <form onSubmit={createBid} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
            <label style={filterLabel}>Client name *<input required value={bidClient} onChange={e=>setBidClient(e.target.value)} placeholder="Client or account name" style={filterSelect}/></label>
            <label style={filterLabel}>Opportunity title *<input required value={bidTitle} onChange={e=>setBidTitle(e.target.value)} placeholder="e.g. Frontend developer contract" style={filterSelect}/></label>
            <label style={filterLabel}>Company<input value={bidCompany} onChange={e=>setBidCompany(e.target.value)} placeholder="Hiring company" style={filterSelect}/></label>
            <label style={filterLabel}>Platform<input value={bidPlatform} onChange={e=>setBidPlatform(e.target.value)} placeholder="e.g. Upwork, LinkedIn" style={filterSelect}/></label>
            <label style={filterLabel}>Opportunity link<input type="url" value={bidUrl} onChange={e=>setBidUrl(e.target.value)} placeholder="https://..." style={filterSelect}/></label>
            <label style={filterLabel}>Bid amount (USD)<input type="number" min="0" step="0.01" value={bidAmount} onChange={e=>setBidAmount(e.target.value)} placeholder="0.00" style={filterSelect}/></label>
            <label style={filterLabel}>Deadline<input type="date" value={bidDeadline} onChange={e=>setBidDeadline(e.target.value)} style={filterSelect}/></label>
            <label style={{...filterLabel,gridColumn:"1 / -1"}}>Notes<textarea value={bidNotes} onChange={e=>setBidNotes(e.target.value)} rows={3} placeholder="Requirements, next steps or internal notes..." style={filterSelect}/></label>
            <div><button type="submit" style={button} disabled={bidBusy}>{bidBusy ? "Saving..." : "Add opportunity"}</button></div>
          </form>
        </section>
        <section style={{...panel,maxWidth:"none"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h3 style={{margin:0}}>Your bid pipeline ({bids.length})</h3><span style={muted}>Change status as work progresses</span></div>
          {bids.length===0 ? <p style={muted}>No opportunities added yet. Use the form above to create your first bid record.</p> : bids.map(bid=><div key={bid.id} style={{...memberRow,alignItems:"flex-start"}}>
            <div style={{minWidth:220,flex:1}}>
              <strong>{bid.opportunity_title}</strong>
              <div style={muted}>{bid.client_name}{bid.company_name ? " · "+bid.company_name : ""}{bid.platform ? " · "+bid.platform : ""}</div>
              <div style={muted}>{bid.bid_amount !== null ? bid.currency+" "+Number(bid.bid_amount).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+" · " : ""}{bid.deadline_at ? "Deadline: "+new Date(bid.deadline_at).toLocaleDateString() : "No deadline set"}</div>
              {bid.notes && <p style={{...muted,margin:"6px 0"}}>{bid.notes}</p>}
              {bid.opportunity_url && <a href={bid.opportunity_url} target="_blank" rel="noreferrer" style={{fontSize:12,color:"#315ede"}}>Open opportunity ↗</a>}
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
              <select aria-label={"Status for "+bid.opportunity_title} value={bid.status} onChange={e=>updateBidStatus(bid.id,e.target.value)} style={{...filterSelect,width:"auto",minWidth:145}}>
                {["Draft","Ready to submit","Submitted","In discussion","Won","Lost","Cancelled"].map(value=><option key={value}>{value}</option>)}
              </select>
              <button style={buttonDanger} onClick={()=>deleteBid(bid.id)}>Delete</button>
            </div>
          </div>)}
        </section>
      </>}
      {activeSection==="profile" && <section style={{...panel,maxWidth:"none"}}><p style={eyebrow}>YOUR ACCOUNT</p><h2>My Profile</h2><p style={muted}>Signed in as {email}.</p></section>}
      {activeSection==="settings" && <section style={{...panel,maxWidth:"none"}}><p style={eyebrow}>PREFERENCES</p><h2>Settings</h2><p style={muted}>Account and notification preferences will be managed here.</p></section>}
      </div>
    </section>
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      {[
        {id:"dashboard",label:"Home",symbol:"⌂",path:"/"},
        {id:"find-jobs",label:"Jobs",symbol:"⌕",path:"/jobs"},
        {id:"saved-jobs",label:"Saved",symbol:"♡",path:"/saved-jobs"},
        {id:"alerts",label:"Alerts",symbol:"♧",path:"/alerts"},
        {id:"applications",label:"Bids",symbol:"▤",path:"/applications"}
      ].map(item => <button key={item.id} type="button" className={activeSection === item.id ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => router.push(item.path)}>
        <span className="mobile-nav-icon">{item.symbol}</span><span>{item.label}</span>
        {item.id === "saved-jobs" && savedJobUrls.length > 0 && <i>{savedJobUrls.length}</i>}
      </button>)}
    </nav>
    <style jsx global>{`
      @media (max-width: 760px) {
        aside { display:none !important; }
        .desktop-job-table { display:none !important; }
        .mobile-job-cards { display:grid; gap:12px; margin-bottom:22px; }
        .mobile-job-card { background:#fff; border:1px solid #e4e9f2; border-radius:16px; padding:16px; box-shadow:0 5px 18px rgba(16,27,53,.04); min-width:0; }
        .mobile-card-heading { display:flex; justify-content:space-between; align-items:center; gap:8px; color:#315ede; font-size:12px; }
        .mobile-card-heading span { background:#e7f7ee; color:#176b45; border-radius:20px; padding:4px 7px; font-size:9px; }
        .mobile-job-card h3 { font-size:17px; line-height:1.35; margin:9px 0 11px; color:#14213d; overflow-wrap:anywhere; }
        .mobile-job-meta { display:flex; flex-wrap:wrap; gap:6px; }
        .mobile-job-meta span { background:#f3f6fc; color:#59657b; padding:6px 8px; border-radius:7px; font-size:10px; }
        .mobile-job-card p { color:#68758d; font-size:12px; line-height:1.6; margin:12px 0; overflow-wrap:anywhere; }
        .mobile-job-card p button { border:0; background:transparent; color:#315ede; font-weight:800; padding-left:5px; }
        .mobile-job-actions { display:flex; align-items:center; gap:8px; border-top:1px solid #edf0f5; padding-top:12px; }
        .mobile-job-actions button,.mobile-job-actions a { min-height:40px; display:inline-flex; align-items:center; justify-content:center; border-radius:9px; padding:0 13px; font-size:12px; font-weight:800; }
        .mobile-job-actions button { background:#fff; border:1px solid #d9e1f1; color:#315ede; }
        .mobile-job-actions .mobile-details-button { background:#eef3ff; border-color:#dbe5ff; }
        .mobile-job-actions a { flex:1; background:#315ede; color:#fff; text-decoration:none; }
        .mobile-job-actions label { font-size:11px; display:flex; align-items:center; gap:4px; }
        header { padding:15px 16px !important; }
        header h1 { font-size:20px !important; }
        header > span { display:none; }
        div[style*="maxWidth: 1120px"] { padding:18px 14px 100px !important; }
        div[style*="repeat(auto-fit,minmax(130px,1fr))"] { grid-template-columns:repeat(2,minmax(0,1fr)) !important; }
        div[style*="repeat(auto-fit,minmax(210px,1fr))"] { grid-template-columns:1fr !important; }
        .mobile-bottom-nav { position:fixed; z-index:1000; left:0; right:0; bottom:0; display:grid; grid-template-columns:repeat(5,1fr); padding:8px 5px calc(8px + env(safe-area-inset-bottom)); background:rgba(255,255,255,.97); border-top:1px solid #e5eaf2; box-shadow:0 -6px 22px rgba(16,27,53,.08); backdrop-filter:blur(12px); }
        .mobile-nav-item { position:relative; border:0; background:transparent; color:#7c879b; display:flex; flex-direction:column; align-items:center; gap:3px; font-size:10px; font-weight:700; padding:4px 0; }
        .mobile-nav-icon { font-size:20px; line-height:1.2; }
        .mobile-nav-item.active { color:#315ede; }
        .mobile-nav-item i { position:absolute; top:0; right:15%; background:#315ede; color:white; border-radius:20px; font-size:9px; font-style:normal; padding:2px 5px; }
      }
      .job-details-backdrop { position:fixed; inset:0; z-index:2000; background:rgba(8,18,39,.62); display:flex; justify-content:center; align-items:center; padding:24px; }
      .job-details-sheet { width:min(760px,100%); max-height:min(88vh,900px); background:#fff; border-radius:20px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,.25); }
      .job-details-topbar { display:flex; justify-content:space-between; align-items:center; padding:16px 22px; border-bottom:1px solid #e9edf4; color:#315ede; font-size:10px; font-weight:800; letter-spacing:1.5px; }
      .job-details-topbar button { width:36px; height:36px; border:0; border-radius:10px; background:#f1f4f9; color:#33415c; font-size:18px; }
      .job-details-content { padding:26px; overflow-y:auto; }
      .job-details-company { margin:0 0 8px; color:#315ede; font-weight:800; font-size:13px; }
      .job-details-content h2 { margin:0; color:#14213d; font-size:27px; line-height:1.25; overflow-wrap:anywhere; }
      .job-details-tags { display:flex; flex-wrap:wrap; gap:8px; margin-top:18px; }
      .job-details-tags span { padding:8px 10px; background:#f2f5fb; border-radius:8px; color:#59657b; font-size:12px; }
      .job-details-section { margin-top:26px; }
      .job-details-section h3 { margin:0 0 12px; font-size:16px; color:#14213d; }
      .job-details-description { color:#526078; font-size:14px; line-height:1.8; white-space:pre-wrap; overflow-wrap:anywhere; }
      .job-details-source { margin-top:24px; color:#8993a5; font-size:11px; }
      .job-details-footer { display:flex; gap:10px; padding:16px 22px; border-top:1px solid #e9edf4; background:#fff; }
      .job-details-footer button,.job-details-footer a { flex:1; min-height:46px; display:flex; align-items:center; justify-content:center; border-radius:10px; font-size:13px; font-weight:800; text-decoration:none; }
      .job-details-footer button { background:#fff; color:#315ede; border:1px solid #d9e1f1; }
      .job-details-footer a { background:#315ede; color:#fff; }
      @media (max-width:760px) {
        .job-details-backdrop { padding:0; align-items:stretch; }
        .job-details-sheet { width:100%; max-height:100dvh; height:100dvh; border-radius:0; }
        .job-details-topbar { padding:calc(12px + env(safe-area-inset-top)) 18px 12px; }
        .job-details-content { padding:22px 18px; }
        .job-details-content h2 { font-size:23px; }
        .job-details-footer { padding:12px 14px calc(12px + env(safe-area-inset-bottom)); }
      }
      @media (min-width:761px) { .mobile-bottom-nav,.mobile-job-cards { display:none !important; } }
    `}</style>
  </main>;
}

function isNewToday(value: string | null, sourceName: string | null) {
  if (sourceName === "Greenhouse (last updated)") return false;
  if (!value) return false;
  const timestamp = new Date(value).getTime();
  const elapsed = Date.now() - timestamp;
  return Number.isFinite(timestamp) && elapsed >= 0 && elapsed < 24 * 60 * 60 * 1000;
}

function formatJobDate(value: string | null, sourceName: string | null) {
  const datePrefix = sourceName === "Greenhouse (last updated)" ? "Last updated" : "Posted";
  if (!value) return "Date unavailable";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Date unavailable";
  const elapsed = Date.now() - timestamp;
  if (elapsed < 0) return datePrefix + " recently";
  if (elapsed < 60 * 60 * 1000) {
    const minutes = Math.max(1, Math.floor(elapsed / 60000));
    return datePrefix + " " + minutes + " minute" + (minutes === 1 ? "" : "s") + " ago";
  }
  if (elapsed < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(elapsed / (60 * 60 * 1000));
    return datePrefix + " " + hours + " hour" + (hours === 1 ? "" : "s") + " ago";
  }
  const days = Math.floor(elapsed / (24 * 60 * 60 * 1000));
  if (days < 30) return datePrefix + " " + days + " day" + (days === 1 ? "" : "s") + " ago";
  return datePrefix + " on " + new Date(timestamp).toLocaleDateString();
}

const appShell: React.CSSProperties = {minHeight:"100vh",background:"#f4f6fb",display:"flex",fontFamily:"Arial,sans-serif",color:"#14213d"};
const sidebar: React.CSSProperties = {width:250,background:"#101b35",color:"#fff",minHeight:"100vh",padding:"24px 15px",display:"flex",flexDirection:"column",boxSizing:"border-box",flexShrink:0};
const brandBlock: React.CSSProperties = {display:"flex",alignItems:"center",gap:11,padding:"4px 8px 30px"};
const brandMark: React.CSSProperties = {width:36,height:36,borderRadius:10,background:"#315ede",display:"grid",placeItems:"center",fontWeight:800,fontSize:20};
const sidebarSub: React.CSSProperties = {fontSize:9,letterSpacing:1.1,color:"#8fa0c2",marginTop:4};
const navCaption: React.CSSProperties = {fontSize:9,letterSpacing:1.4,color:"#7183a8",fontWeight:800,padding:"12px 12px 6px"};
const navIcon: React.CSSProperties = {width:19,fontSize:18,textAlign:"center"};
const navCount: React.CSSProperties = {marginLeft:"auto",fontSize:10,background:"#344b78",padding:"3px 7px",borderRadius:20};
const sidebarFooter: React.CSSProperties = {marginTop:"auto",padding:"18px 5px 4px",borderTop:"1px solid #293b60",display:"flex",alignItems:"center",gap:9};
const avatar: React.CSSProperties = {width:32,height:32,borderRadius:20,background:"#344b78",display:"grid",placeItems:"center",fontWeight:700};
const logoutButton: React.CSSProperties = {background:"transparent",border:0,color:"#c5d1e8",fontSize:17,cursor:"pointer"};
const workspace: React.CSSProperties = {flex:1,minWidth:0};
const workspaceHeader: React.CSSProperties = {background:"#fff",borderBottom:"1px solid #e5eaf2",padding:"20px 32px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap"};
const workspaceContent: React.CSSProperties = {maxWidth:1120,margin:"0 auto",padding:"30px 32px"};
const navButton = (active:boolean): React.CSSProperties => ({width:"100%",display:"flex",alignItems:"center",gap:12,textAlign:"left",padding:"11px 12px",margin:"3px 0",border:0,borderRadius:9,background:active?"#263b66":"transparent",color:active?"#fff":"#b9c5dd",fontSize:13,fontWeight:active?700:500,cursor:"pointer"});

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
const jobTableWrap: React.CSSProperties = {background:"#fff",border:"1px solid #e4e9f2",borderRadius:10,overflowX:"auto",marginBottom:18};
const jobTable: React.CSSProperties = {width:"100%",borderCollapse:"collapse",fontSize:12,textAlign:"left",minWidth:1000};
const jobTh: React.CSSProperties = {padding:"11px 10px",background:"#f5f7fc",color:"#59657b",fontSize:10,textTransform:"uppercase",letterSpacing:".5px",borderBottom:"1px solid #e4e9f2",whiteSpace:"nowrap"};
const jobTd: React.CSSProperties = {padding:"10px",borderBottom:"1px solid #edf0f5",verticalAlign:"middle",color:"#59657b",lineHeight:1.4};
const descriptionToggle: React.CSSProperties = {border:0,background:"transparent",color:"#315ede",fontWeight:700,fontSize:11,cursor:"pointer",padding:0};
const compactSaveButton: React.CSSProperties = {background:"#fff",color:"#315ede",border:"1px solid #d9e1f1",borderRadius:6,padding:"6px 8px",fontWeight:700,fontSize:10,cursor:"pointer",whiteSpace:"nowrap"};
const compactApplyLink: React.CSSProperties = {background:"#315ede",color:"#fff",textDecoration:"none",padding:"7px 9px",borderRadius:6,fontSize:10,fontWeight:700,whiteSpace:"nowrap"};
const applyLink: React.CSSProperties = {background:"#315ede",color:"#fff",textDecoration:"none",padding:"11px 15px",borderRadius:8,fontSize:12,fontWeight:700,height:"fit-content"};
<h2 style={{marginTop:0}}>Member management</h2>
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

      {(activeSection==="find-jobs" || activeSection==="saved-jobs") && <>
        <p style={eyebrow}>{activeSection==="saved-jobs"?"YOUR SHORTLIST":"OPPORTUNITIES"}</p><h2 style={{fontSize:28,margin:"8px 0"}}>{activeSection==="saved-jobs"?"Saved jobs":"Find your next opportunity"}</h2><p style={muted}>{activeSection==="saved-jobs"?"Your bookmarked opportunities.":"Browse and filter current US software vacancies."}</p>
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
          <label style={filterLabel}>Listing source<select value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)} style={filterSelect}><option value="">All sources</option>{filterOptions.sources.map(v=><option key={v}>{v}</option>)}</select></label>
          <label style={filterLabel}>Date posted / updated<select value={dateFilter} onChange={e=>setDateFilter(e.target.value)} style={filterSelect}><option value="any">Any time</option><option value="24h">Past 24 hours</option><option value="3d">Past 3 days</option><option value="7d">Past 7 days</option><option value="30d">Past 30 days</option><option value="custom">Custom date range</option></select></label>
          {dateFilter === "custom" && <>
            <label style={filterLabel}>Date from<input type="date" value={dateFrom} max={dateTo || undefined} onChange={e=>setDateFrom(e.target.value)} style={filterSelect}/></label>
            <label style={filterLabel}>Date until<input type="date" value={dateTo} min={dateFrom || undefined} onChange={e=>setDateTo(e.target.value)} style={filterSelect}/></label>
          </>}
        </div>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginTop:14}}>
          <span style={{fontSize:12,fontWeight:700,color:"#59657b"}}>Quick view:</span>
          <button type="button" style={dateFilter==="24h"?button:buttonSecondary} onClick={()=>{setDateFilter("24h");setSortOrder("newest");}}>Past 24 hours</button>
          <button type="button" style={dateFilter==="7d"?button:buttonSecondary} onClick={()=>{setDateFilter("7d");setSortOrder("newest");}}>Recently posted · 7 days</button>
          <button type="button" style={buttonSecondary} onClick={()=>{setDateFilter("any");setSortOrder("newest");}}>All recent jobs</button>
          <label style={{display:"flex",alignItems:"center",gap:7,fontSize:12,color:"#59657b",marginLeft:"auto"}}>Sort by
            <select aria-label="Sort jobs" value={sortOrder} onChange={e=>setSortOrder(e.target.value)} style={{...filterSelect,minWidth:145}}>
              <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="relevance" disabled={!query.trim()}>Keyword relevance</option><option value="company">Company A–Z</option><option value="title">Job title A–Z</option>
            </select>
          </label>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",marginTop:14}}>
          <p style={muted}>{filtered.length.toLocaleString()} matching listings · {jobs.length.toLocaleString()} total</p>
          <button style={buttonSecondary} onClick={()=>{setQuery("");setCompanyFilter("");setWorkModeFilter("");setExperienceFilter("");setLocationFilter("");setSponsorshipFilter("");setCategoryFilter("");setSourceFilter("");setDateFilter("any");setDateFrom("");setDateTo("");setSortOrder("newest");}}>Clear all filters</button>
        </div>
      </div>
      {role === "admin" && <section style={{...panel,maxWidth:"none",margin:"0 0 16px",padding:18}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <label style={{display:"flex",alignItems:"center",gap:9,fontSize:13,fontWeight:700,color:"#263653",cursor:"pointer"}}>
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} disabled={visibleJobs.length===0} /> Select all {visibleJobs.length ? visibleJobs.length.toLocaleString() + " visible jobs" : "jobs"}
          </label>
          <strong style={{fontSize:13,color:"#315ede"}}>{selectedJobs.length} selected</strong>
        </div>
        {selectedJobs.length > 0 && <>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:14}}>
            <button style={button} onClick={saveSelectedJobs} disabled={bulkBusy}>{bulkBusy ? "Saving..." : "♡ Save selected"}</button>
            <button style={button} onClick={sendSelectedJobsToSheets} disabled={sheetsBusy}>{sheetsBusy ? "Sending..." : "↗ Send selected to Google Sheets"}</button>
            {sheetsNotice && <p role="status" aria-live="polite" style={{...muted,flexBasis:"100%",margin:"4px 0",padding:"10px",border:"1px solid #cbd5e1",borderRadius:8,whiteSpace:"normal"}}>{sheetsNotice}</p>}
            <button style={buttonSecondary} onClick={exportSelectedJobs}>↓ Export CSV</button>
            <button style={buttonSecondary} onClick={()=>setShowSelectionReview(value=>!value)}>{showSelectionReview ? "Hide review" : "Review selected"}</button>
            <button style={buttonDanger} onClick={()=>{setSelectedJobUrls([]);setShowSelectionReview(false);}}>Clear selection</button>
          </div>
          {showSelectionReview && <div style={{marginTop:14,borderTop:"1px solid #edf0f5",paddingTop:12}}>
            <strong style={{fontSize:13}}>Your selected jobs</strong>
            {selectedJobs.map(job=><div key={job.application_url} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"9px 0",borderBottom:"1px solid #f0f2f6"}}>
              <div style={{minWidth:0}}><strong style={{fontSize:12}}>{job.job_title}</strong><div style={muted}>{job.company_name} · {job.location_country || "United States"}</div></div>
              <button style={buttonSecondary} onClick={()=>toggleJobSelection(job.application_url)}>Remove</button>
            </div>)}
          </div>}
        </>}
      </section>}
      {jobs.length === 0 ? <section style={panel}><h2>No job listings yet</h2><p style={muted}>The next successful daily collection will populate this board.</p></section> : visibleJobs.length === 0 ? <section style={panel}><h2>{activeSection === "saved-jobs" ? "No saved jobs yet" : "No matching jobs"}</h2><p style={muted}>{activeSection === "saved-jobs" ? "Use the Save job button on any listing to keep it here for later." : "Try changing or clearing your filters."}</p></section> : <div className="desktop-job-table" style={{...jobTableWrap, maxWidth:"none"}}>
        <table style={jobTable}>
          <thead><tr>
            {role === "admin" && <th style={jobTh}><input aria-label="Select all visible jobs" type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} /></th>}
            <th style={jobTh}>Company</th><th style={jobTh}>Job title & description</th><th style={jobTh}>Location</th><th style={jobTh}>Work mode</th><th style={jobTh}>Date</th><th style={jobTh}>Experience</th><th style={jobTh}>Actions</th>
          </tr></thead>
          <tbody>{visibleJobs.map(job => {
            const expanded = expandedDescriptionUrls.includes(job.application_url);
            const description = (job.job_description || "Visit the employer website for the full description.").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
            const shortDescription = description.length > 115 ? description.slice(0, 115).trimEnd() + "…" : description;
            return <tr key={job.application_url} style={{background:selectedJobUrls.includes(job.application_url)?"#f1f5ff":"#fff"}}>
              {role === "admin" && <td style={jobTd}><input aria-label={"Select " + job.job_title + " at " + job.company_name} type="checkbox" checked={selectedJobUrls.includes(job.application_url)} onChange={()=>toggleJobSelection(job.application_url)} /></td>}
              <td style={jobTd}><strong>{job.company_name}</strong>{job.source_name && <span style={{display:"block",fontSize:10,color:"#7c879b",marginTop:4}}>Source: {job.source_name === "YubHub" ? <a href="https://yubhub.co" target="_blank" rel="noreferrer" style={{color:"#315ede",textDecoration:"underline"}}>YubHub</a> : job.source_name === "StrideRecruit" ? <a href="https://striderecruit.com" target="_blank" rel="noreferrer" style={{color:"#315ede",textDecoration:"underline"}}>StrideRecruit</a> : job.source_name === "Himalayas" || job.source_name === "Jobs Every Hour" || job.source_name === "USAJOBS" || job.source_name === "Jobicy" || job.source_name === "JobTech Dev" || job.source_name === "Remote First Jobs" ? <a href={job.application_url} target="_blank" rel="noreferrer" style={{color:"#315ede",textDecoration:"underline"}}>{job.source_name}</a> : job.source_name}</span>}{isNewToday(job.posted_at, job.source_name) && <span style={{...newTodayBadge,display:"block",width:"fit-content",marginTop:5}}>NEW TODAY</span>}</td>
              <td style={{...jobTd,minWidth:260,maxWidth:390}}><strong style={{color:"#14213d"}}>{job.job_title}</strong><div style={{fontSize:11,color:"#7c879b",lineHeight:1.45,marginTop:4,overflowWrap:"anywhere"}}>{expanded ? description : shortDescription}{description.length > 115 && <button type="button" onClick={()=>setExpandedDescriptionUrls(current=>expanded?current.filter(url=>url!==job.application_url):[...current,job.application_url])} style={descriptionToggle}>{expanded ? " Show less" : " More"}</button>}</div></td>
              <td style={jobTd}>{job.location_country || "United States"}</td>
              <td style={jobTd}>{job.work_mode || "—"}</td>
              <td style={{...jobTd,whiteSpace:"nowrap"}}>{formatJobDate(job.posted_at, job.source_name)}</td>
              <td style={jobTd}>{job.experience_level || "—"}</td>
              <td style={jobTd}><div style={{display:"flex",gap:6,alignItems:"center",whiteSpace:"nowrap"}}><button style={buttonSecondary} onClick={()=>setSelectedJobForDetails(job)}>Details</button><button style={compactSaveButton} onClick={()=>toggleSavedJob(job.application_url)} disabled={savingUrl === job.application_url}>{savingUrl === job.application_url ? "..." : savedJobUrls.includes(job.application_url) ? "♥ Saved" : "♡ Save"}</button><a href={job.application_url} target="_blank" rel="noreferrer" style={compactApplyLink}>Apply ↗</a></div></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}

      </>}
            {visibleJobs.length > 0 && <div className="mobile-job-cards">
        {visibleJobs.map(job => {
          const description = (job.job_description || "Visit the employer website for the full description.").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim();
          const expanded = expandedDescriptionUrls.includes(job.application_url);
          return <article className="mobile-job-card" key={job.application_url}>
            <div className="mobile-card-heading"><strong>{job.company_name}</strong>{isNewToday(job.posted_at, job.source_name) && <span>NEW</span>}</div>
            <h3>{job.job_title}</h3>
            <div className="mobile-job-meta"><span>{job.location_country || "United States"}</span><span>{job.work_mode || "Not specified"}</span><span>{formatJobDate(job.posted_at, job.source_name)}</span></div>
            <p>{expanded ? description : description.slice(0, 160) + (description.length > 160 ? "…" : "")}
              {description.length > 160 && <button type="button" onClick={() => setExpandedDescriptionUrls(current => expanded ? current.filter(url => url !== job.application_url) : [...current, job.application_url])}>{expanded ? "Show less" : "Read more"}</button>}
            </p>
            <div className="mobile-job-actions">
              {role === "admin" && <label><input type="checkbox" checked={selectedJobUrls.includes(job.application_url)} onChange={() => toggleJobSelection(job.application_url)} /> Select</label>}
              <button type="button" className="mobile-details-button" onClick={() => setSelectedJobForDetails(job)}>View details</button>
              <button type="button" onClick={() => toggleSavedJob(job.application_url)} disabled={savingUrl === job.application_url}>{savingUrl === job.application_url ? "Saving…" : savedJobUrls.includes(job.application_url) ? "♥ Saved" : "♡ Save"}</button>
              <a href={job.application_url} target="_blank" rel="noreferrer">Apply now ↗</a>
            </div>
          </article>;
        })}
      </div>}
      {selectedJobForDetails && <div className="job-details-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedJobForDetails(null); }}>
        <section className="job-details-sheet" role="dialog" aria-modal="true" aria-labelledby="job-details-title">
          <div className="job-details-topbar">
            <span>JOB DETAILS</span>
            <button type="button" aria-label="Close job details" onClick={() => setSelectedJobForDetails(null)}>✕</button>
          </div>
          <div className="job-details-content">
            <p className="job-details-company">{selectedJobForDetails.company_name}</p>
            <h2 id="job-details-title">{selectedJobForDetails.job_title}</h2>
            <div className="job-details-tags">
              <span>⌖ {selectedJobForDetails.location_country || "United States"}</span>
              <span>{selectedJobForDetails.work_mode || "Work mode not specified"}</span>
              <span>{formatJobDate(selectedJobForDetails.posted_at, selectedJobForDetails.source_name)}</span>
              {selectedJobForDetails.experience_level && <span>{selectedJobForDetails.experience_level}</span>}
              {selectedJobForDetails.sponsorship_status && <span>Visa: {selectedJobForDetails.sponsorship_status}</span>}
            </div>
            <div className="job-details-section">
              <h3>Job description & requirements</h3>
              <div className="job-details-description">{(selectedJobForDetails.job_description || "The employer has not provided a description in this listing. Open the employer's application page for complete details.").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ").trim()}</div>
            </div>
            <div className="job-details-source">Listing source: {selectedJobForDetails.source_name ? <a href={selectedJobForDetails.source_name === "YubHub" ? "https://yubhub.co" : selectedJobForDetails.source_name === "StrideRecruit" ? "https://striderecruit.com" : selectedJobForDetails.application_url} target="_blank" rel="noreferrer">{selectedJobForDetails.source_name}</a> : "Not specified"}</div>
          </div>
          <div className="job-details-footer">
            <button type="button" onClick={() => toggleSavedJob(selectedJobForDetails.application_url)} disabled={savingUrl === selectedJobForDetails.application_url}>{savingUrl === selectedJobForDetails.application_url ? "Saving…" : savedJobUrls.includes(selectedJobForDetails.application_url) ? "♥ Saved" : "♡ Save job"}</button>
            <a href={selectedJobForDetails.application_url} target="_blank" rel="noreferrer">Apply on employer site ↗</a>
          </div>
        </section>
      </div>}
      {activeSection==="alerts" && <>
        <section style={{...panel,maxWidth:"none",marginBottom:18}}>
          <p style={eyebrow}>PERSONALIZED NOTIFICATIONS</p><h2 style={{marginTop:0}}>Create a job alert</h2>
          <p style={muted}>Save the roles you want to hear about. Email delivery will be connected after your preferences are working.</p>
          <form onSubmit={createJobAlert} style={{display:"grid",gap:12}}>
            <label style={filterLabel}>Alert name<input required value={alertName} onChange={e=>setAlertName(e.target.value)} placeholder="e.g. Remote React Developer" style={filterSelect}/></label>
            <label style={filterLabel}>Keywords<input required value={alertKeywords} onChange={e=>setAlertKeywords(e.target.value)} placeholder="e.g. React, frontend, junior" style={filterSelect}/></label>
            <label style={filterLabel}>Location<input value={alertLocation} onChange={e=>setAlertLocation(e.target.value)} placeholder="e.g. United States or Remote" style={filterSelect}/></label>
            <label style={filterLabel}>Work arrangement<select value={alertWorkMode} onChange={e=>setAlertWorkMode(e.target.value)} style={filterSelect}><option value="">Any arrangement</option><option value="Remote">Remote</option><option value="Hybrid">Hybrid</option><option value="On-site">On-site</option></select></label>
            <label style={filterLabel}>Email frequency<select value={alertFrequency} onChange={e=>setAlertFrequency(e.target.value as "daily"|"weekly")} style={filterSelect}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
            <div><button type="submit" style={button} disabled={alertBusy}>{alertBusy ? "Creating..." : "Create alert"}</button></div>
          </form>
        </section>
        <section style={{...panel,maxWidth:"none"}}>
          <h2 style={{marginTop:0}}>Your saved alerts ({alerts.length})</h2>
          {alerts.length===0 ? <p style={muted}>You haven't created any alerts yet. Create your first alert above.</p> : alerts.map(alert=><div key={alert.id} style={memberRow}>
            <div style={{minWidth:220,flex:1}}>
              <strong>{alert.alert_name}</strong>
              <div style={muted}>Keywords: {alert.keywords}</div>
              <div style={muted}>{alert.location || "Any location"} · {alert.work_mode || "Any work arrangement"} · {alert.frequency}</div>
              <span style={statusPill}>{alert.is_active ? "ACTIVE" : "PAUSED"}</span>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button style={buttonSecondary} onClick={()=>changeAlert(alert.id,{is_active:!alert.is_active})}>{alert.is_active ? "Pause" : "Activate"}</button>
              <button style={buttonDanger} onClick={()=>deleteAlert(alert.id)}>Delete</button>
            </div>
          </div>)}
        </section>
      </>}
      {activeSection==="applications" && <>
        <p style={eyebrow}>BIDDER WORKSPACE</p>
        <h2 style={{fontSize:28,margin:"8px 0"}}>Manage your client opportunities</h2>
        <p style={muted}>Record opportunities, track proposal progress and keep an eye on deadlines. Each member sees only their own bid records.</p>
        <div style={statsGrid}>
          <div style={statCard}><strong style={statNumber}>{bids.length}</strong><span style={muted}>Total bids</span></div>
          <div style={statCard}><strong style={statNumber}>{bids.filter(b=>b.status==="Submitted"||b.status==="In discussion").length}</strong><span style={muted}>In progress</span></div>
          <div style={statCard}><strong style={statNumber}>{bids.filter(b=>b.status==="Won").length}</strong><span style={muted}>Won</span></div>
          <div style={statCard}><strong style={statNumber}>{bids.filter(b=>b.status==="Lost").length}</strong><span style={muted}>Lost</span></div>
        </div>
        <section style={{...panel,maxWidth:"none",margin:"20px 0"}}>
          <h3 style={{marginTop:0}}>Add an opportunity</h3>
          <form onSubmit={createBid} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12}}>
            <label style={filterLabel}>Client name *<input required value={bidClient} onChange={e=>setBidClient(e.target.value)} placeholder="Client or account name" style={filterSelect}/></label>
            <label style={filterLabel}>Opportunity title *<input required value={bidTitle} onChange={e=>setBidTitle(e.target.value)} placeholder="e.g. Frontend developer contract" style={filterSelect}/></label>
            <label style={filterLabel}>Company<input value={bidCompany} onChange={e=>setBidCompany(e.target.value)} placeholder="Hiring company" style={filterSelect}/></label>
            <label style={filterLabel}>Platform<input value={bidPlatform} onChange={e=>setBidPlatform(e.target.value)} placeholder="e.g. Upwork, LinkedIn" style={filterSelect}/></label>
            <label style={filterLabel}>Opportunity link<input type="url" value={bidUrl} onChange={e=>setBidUrl(e.target.value)} placeholder="https://..." style={filterSelect}/></label>
            <label style={filterLabel}>Bid amount (USD)<input type="number" min="0" step="0.01" value={bidAmount} onChange={e=>setBidAmount(e.target.value)} placeholder="0.00" style={filterSelect}/></label>
            <label style={filterLabel}>Deadline<input type="date" value={bidDeadline} onChange={e=>setBidDeadline(e.target.value)} style={filterSelect}/></label>
            <label style={{...filterLabel,gridColumn:"1 / -1"}}>Notes<textarea value={bidNotes} onChange={e=>setBidNotes(e.target.value)} rows={3} placeholder="Requirements, next steps or internal notes..." style={filterSelect}/></label>
            <div><button type="submit" style={button} disabled={bidBusy}>{bidBusy ? "Saving..." : "Add opportunity"}</button></div>
          </form>
        </section>
        <section style={{...panel,maxWidth:"none"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}><h3 style={{margin:0}}>Your bid pipeline ({bids.length})</h3><span style={muted}>Change status as work progresses</span></div>
          {bids.length===0 ? <p style={muted}>No opportunities added yet. Use the form above to create your first bid record.</p> : bids.map(bid=><div key={bid.id} style={{...memberRow,alignItems:"flex-start"}}>
            <div style={{minWidth:220,flex:1}}>
              <strong>{bid.opportunity_title}</strong>
              <div style={muted}>{bid.client_name}{bid.company_name ? " · "+bid.company_name : ""}{bid.platform ? " · "+bid.platform : ""}</div>
              <div style={muted}>{bid.bid_amount !== null ? bid.currency+" "+Number(bid.bid_amount).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+" · " : ""}{bid.deadline_at ? "Deadline: "+new Date(bid.deadline_at).toLocaleDateString() : "No deadline set"}</div>
              {bid.notes && <p style={{...muted,margin:"6px 0"}}>{bid.notes}</p>}
              {bid.opportunity_url && <a href={bid.opportunity_url} target="_blank" rel="noreferrer" style={{fontSize:12,color:"#315ede"}}>Open opportunity ↗</a>}
            </div>
            <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
              <select aria-label={"Status for "+bid.opportunity_title} value={bid.status} onChange={e=>updateBidStatus(bid.id,e.target.value)} style={{...filterSelect,width:"auto",minWidth:145}}>
                {["Draft","Ready to submit","Submitted","In discussion","Won","Lost","Cancelled"].map(value=><option key={value}>{value}</option>)}
              </select>
              <button style={buttonDanger} onClick={()=>deleteBid(bid.id)}>Delete</button>
            </div>
          </div>)}
        </section>
      </>}
      {activeSection==="profile" && <section style={{...panel,maxWidth:"none"}}><p style={eyebrow}>YOUR ACCOUNT</p><h2>My Profile</h2><p style={muted}>Signed in as {email}.</p></section>}
      {activeSection==="settings" && <section style={{...panel,maxWidth:"none"}}><p style={eyebrow}>PREFERENCES</p><h2>Settings</h2><p style={muted}>Account and notification preferences will be managed here.</p></section>}
      </div>
    </section>
    <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
      {[
        {id:"dashboard",label:"Home",symbol:"⌂",path:"/"},
        {id:"find-jobs",label:"Jobs",symbol:"⌕",path:"/jobs"},
        {id:"saved-jobs",label:"Saved",symbol:"♡",path:"/saved-jobs"},
        {id:"alerts",label:"Alerts",symbol:"♧",path:"/alerts"},
        {id:"applications",label:"Bids",symbol:"▤",path:"/applications"}
      ].map(item => <button key={item.id} type="button" className={activeSection === item.id ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => router.push(item.path)}>
        <span className="mobile-nav-icon">{item.symbol}</span><span>{item.label}</span>
        {item.id === "saved-jobs" && savedJobUrls.length > 0 && <i>{savedJobUrls.length}</i>}
      </button>)}
    </nav>
    <style jsx global>{`
      @media (max-width: 760px) {
        aside { display:none !important; }
        .desktop-job-table { display:none !important; }
        .mobile-job-cards { display:grid; gap:12px; margin-bottom:22px; }
        .mobile-job-card { background:#fff; border:1px solid #e4e9f2; border-radius:16px; padding:16px; box-shadow:0 5px 18px rgba(16,27,53,.04); min-width:0; }
        .mobile-card-heading { display:flex; justify-content:space-between; align-items:center; gap:8px; color:#315ede; font-size:12px; }
        .mobile-card-heading span { background:#e7f7ee; color:#176b45; border-radius:20px; padding:4px 7px; font-size:9px; }
        .mobile-job-card h3 { font-size:17px; line-height:1.35; margin:9px 0 11px; color:#14213d; overflow-wrap:anywhere; }
        .mobile-job-meta { display:flex; flex-wrap:wrap; gap:6px; }
        .mobile-job-meta span { background:#f3f6fc; color:#59657b; padding:6px 8px; border-radius:7px; font-size:10px; }
        .mobile-job-card p { color:#68758d; font-size:12px; line-height:1.6; margin:12px 0; overflow-wrap:anywhere; }
        .mobile-job-card p button { border:0; background:transparent; color:#315ede; font-weight:800; padding-left:5px; }
        .mobile-job-actions { display:flex; align-items:center; gap:8px; border-top:1px solid #edf0f5; padding-top:12px; }
        .mobile-job-actions button,.mobile-job-actions a { min-height:40px; display:inline-flex; align-items:center; justify-content:center; border-radius:9px; padding:0 13px; font-size:12px; font-weight:800; }
        .mobile-job-actions button { background:#fff; border:1px solid #d9e1f1; color:#315ede; }
        .mobile-job-actions .mobile-details-button { background:#eef3ff; border-color:#dbe5ff; }
        .mobile-job-actions a { flex:1; background:#315ede; color:#fff; text-decoration:none; }
        .mobile-job-actions label { font-size:11px; display:flex; align-items:center; gap:4px; }
        header { padding:15px 16px !important; }
        header h1 { font-size:20px !important; }
        header > span { display:none; }
        div[style*="maxWidth: 1120px"] { padding:18px 14px 100px !important; }
        div[style*="repeat(auto-fit,minmax(130px,1fr))"] { grid-template-columns:repeat(2,minmax(0,1fr)) !important; }
        div[style*="repeat(auto-fit,minmax(210px,1fr))"] { grid-template-columns:1fr !important; }
        .mobile-bottom-nav { position:fixed; z-index:1000; left:0; right:0; bottom:0; display:grid; grid-template-columns:repeat(5,1fr); padding:8px 5px calc(8px + env(safe-area-inset-bottom)); background:rgba(255,255,255,.97); border-top:1px solid #e5eaf2; box-shadow:0 -6px 22px rgba(16,27,53,.08); backdrop-filter:blur(12px); }
        .mobile-nav-item { position:relative; border:0; background:transparent; color:#7c879b; display:flex; flex-direction:column; align-items:center; gap:3px; font-size:10px; font-weight:700; padding:4px 0; }
        .mobile-nav-icon { font-size:20px; line-height:1.2; }
        .mobile-nav-item.active { color:#315ede; }
        .mobile-nav-item i { position:absolute; top:0; right:15%; background:#315ede; color:white; border-radius:20px; font-size:9px; font-style:normal; padding:2px 5px; }
      }
      .job-details-backdrop { position:fixed; inset:0; z-index:2000; background:rgba(8,18,39,.62); display:flex; justify-content:center; align-items:center; padding:24px; }
      .job-details-sheet { width:min(760px,100%); max-height:min(88vh,900px); background:#fff; border-radius:20px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,.25); }
      .job-details-topbar { display:flex; justify-content:space-between; align-items:center; padding:16px 22px; border-bottom:1px solid #e9edf4; color:#315ede; font-size:10px; font-weight:800; letter-spacing:1.5px; }
      .job-details-topbar button { width:36px; height:36px; border:0; border-radius:10px; background:#f1f4f9; color:#33415c; font-size:18px; }
      .job-details-content { padding:26px; overflow-y:auto; }
      .job-details-company { margin:0 0 8px; color:#315ede; font-weight:800; font-size:13px; }
      .job-details-content h2 { margin:0; color:#14213d; font-size:27px; line-height:1.25; overflow-wrap:anywhere; }
      .job-details-tags { display:flex; flex-wrap:wrap; gap:8px; margin-top:18px; }
      .job-details-tags span { padding:8px 10px; background:#f2f5fb; border-radius:8px; color:#59657b; font-size:12px; }
      .job-details-section { margin-top:26px; }
      .job-details-section h3 { margin:0 0 12px; font-size:16px; color:#14213d; }
      .job-details-description { color:#526078; font-size:14px; line-height:1.8; white-space:pre-wrap; overflow-wrap:anywhere; }
      .job-details-source { margin-top:24px; color:#8993a5; font-size:11px; }
      .job-details-footer { display:flex; gap:10px; padding:16px 22px; border-top:1px solid #e9edf4; background:#fff; }
      .job-details-footer button,.job-details-footer a { flex:1; min-height:46px; display:flex; align-items:center; justify-content:center; border-radius:10px; font-size:13px; font-weight:800; text-decoration:none; }
      .job-details-footer button { background:#fff; color:#315ede; border:1px solid #d9e1f1; }
      .job-details-footer a { background:#315ede; color:#fff; }
      @media (max-width:760px) {
        .job-details-backdrop { padding:0; align-items:stretch; }
        .job-details-sheet { width:100%; max-height:100dvh; height:100dvh; border-radius:0; }
        .job-details-topbar { padding:calc(12px + env(safe-area-inset-top)) 18px 12px; }
        .job-details-content { padding:22px 18px; }
        .job-details-content h2 { font-size:23px; }
        .job-details-footer { padding:12px 14px calc(12px + env(safe-area-inset-bottom)); }
      }
      @media (min-width:761px) { .mobile-bottom-nav,.mobile-job-cards { display:none !important; } }
    `}</style>
  </main>;
}

function isNewToday(value: string | null, sourceName: string | null) {
  if (sourceName === "Greenhouse (last updated)") return false;
  if (!value) return false;
  const timestamp = new Date(value).getTime();
  const elapsed = Date.now() - timestamp;
  return Number.isFinite(timestamp) && elapsed >= 0 && elapsed < 24 * 60 * 60 * 1000;
}

function formatJobDate(value: string | null, sourceName: string | null) {
  const datePrefix = sourceName === "Greenhouse (last updated)" ? "Last updated" : "Posted";
  if (!value) return "Date unavailable";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Date unavailable";
  const elapsed = Date.now() - timestamp;
  if (elapsed < 0) return datePrefix + " recently";
  if (elapsed < 60 * 60 * 1000) {
    const minutes = Math.max(1, Math.floor(elapsed / 60000));
    return datePrefix + " " + minutes + " minute" + (minutes === 1 ? "" : "s") + " ago";
  }
  if (elapsed < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(elapsed / (60 * 60 * 1000));
    return datePrefix + " " + hours + " hour" + (hours === 1 ? "" : "s") + " ago";
  }
  const days = Math.floor(elapsed / (24 * 60 * 60 * 1000));
  if (days < 30) return datePrefix + " " + days + " day" + (days === 1 ? "" : "s") + " ago";
  return datePrefix + " on " + new Date(timestamp).toLocaleDateString();
}

const appShell: React.CSSProperties = {minHeight:"100vh",background:"#f4f6fb",display:"flex",fontFamily:"Arial,sans-serif",color:"#14213d"};
const sidebar: React.CSSProperties = {width:250,background:"#101b35",color:"#fff",minHeight:"100vh",padding:"24px 15px",display:"flex",flexDirection:"column",boxSizing:"border-box",flexShrink:0};
const brandBlock: React.CSSProperties = {display:"flex",alignItems:"center",gap:11,padding:"4px 8px 30px"};
const brandMark: React.CSSProperties = {width:36,height:36,borderRadius:10,background:"#315ede",display:"grid",placeItems:"center",fontWeight:800,fontSize:20};
const sidebarSub: React.CSSProperties = {fontSize:9,letterSpacing:1.1,color:"#8fa0c2",marginTop:4};
const navCaption: React.CSSProperties = {fontSize:9,letterSpacing:1.4,color:"#7183a8",fontWeight:800,padding:"12px 12px 6px"};
const navIcon: React.CSSProperties = {width:19,fontSize:18,textAlign:"center"};
const navCount: React.CSSProperties = {marginLeft:"auto",fontSize:10,background:"#344b78",padding:"3px 7px",borderRadius:20};
const sidebarFooter: React.CSSProperties = {marginTop:"auto",padding:"18px 5px 4px",borderTop:"1px solid #293b60",display:"flex",alignItems:"center",gap:9};
const avatar: React.CSSProperties = {width:32,height:32,borderRadius:20,background:"#344b78",display:"grid",placeItems:"center",fontWeight:700};
const logoutButton: React.CSSProperties = {background:"transparent",border:0,color:"#c5d1e8",fontSize:17,cursor:"pointer"};
const workspace: React.CSSProperties = {flex:1,minWidth:0};
const workspaceHeader: React.CSSProperties = {background:"#fff",borderBottom:"1px solid #e5eaf2",padding:"20px 32px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap"};
const workspaceContent: React.CSSProperties = {maxWidth:1120,margin:"0 auto",padding:"30px 32px"};
const navButton = (active:boolean): React.CSSProperties => ({width:"100%",display:"flex",alignItems:"center",gap:12,textAlign:"left",padding:"11px 12px",margin:"3px 0",border:0,borderRadius:9,background:active?"#263b66":"transparent",color:active?"#fff":"#b9c5dd",fontSize:13,fontWeight:active?700:500,cursor:"pointer"});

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
const jobTableWrap: React.CSSProperties = {background:"#fff",border:"1px solid #e4e9f2",borderRadius:10,overflowX:"auto",marginBottom:18};
const jobTable: React.CSSProperties = {width:"100%",borderCollapse:"collapse",fontSize:12,textAlign:"left",minWidth:1000};
const jobTh: React.CSSProperties = {padding:"11px 10px",background:"#f5f7fc",color:"#59657b",fontSize:10,textTransform:"uppercase",letterSpacing:".5px",borderBottom:"1px solid #e4e9f2",whiteSpace:"nowrap"};
const jobTd: React.CSSProperties = {padding:"10px",borderBottom:"1px solid #edf0f5",verticalAlign:"middle",color:"#59657b",lineHeight:1.4};
const descriptionToggle: React.CSSProperties = {border:0,background:"transparent",color:"#315ede",fontWeight:700,fontSize:11,cursor:"pointer",padding:0};
const compactSaveButton: React.CSSProperties = {background:"#fff",color:"#315ede",border:"1px solid #d9e1f1",borderRadius:6,padding:"6px 8px",fontWeight:700,fontSize:10,cursor:"pointer",whiteSpace:"nowrap"};
const compactApplyLink: React.CSSProperties = {background:"#315ede",color:"#fff",textDecoration:"none",padding:"7px 9px",borderRadius:6,fontSize:10,fontWeight:700,whiteSpace:"nowrap"};
const applyLink: React.CSSProperties = {background:"#315ede",color:"#fff",textDecoration:"none",padding:"11px 15px",borderRadius:8,fontSize:12,fontWeight:700,height:"fit-content"};
