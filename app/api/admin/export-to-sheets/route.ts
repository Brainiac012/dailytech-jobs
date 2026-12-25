import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!accessToken) {
      return NextResponse.json({ success: false, error: "Please sign in again." }, { status: 401 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const sheetUrl = process.env.GOOGLE_APPS_SCRIPT_URL;
    const sheetSecret = process.env.DAILYTECH_SECRET;
    if (!supabaseUrl || !supabaseKey || !sheetUrl || !sheetSecret) {
      return NextResponse.json({
        success: false,
        error: "Google Sheets connection is not configured on the website yet. Ask the administrator to complete the secure connection settings."
      }, { status: 503 });
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${accessToken}` } }
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser(accessToken);
    if (authError || !user) {
      return NextResponse.json({ success: false, error: "Your session has expired. Please sign in again." }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role,approval_status")
      .eq("id", user.id)
      .single();
    if (profileError || profile?.role !== "admin" || profile?.approval_status !== "approved") {
      return NextResponse.json({ success: false, error: "Only an approved administrator can send jobs to Google Sheets." }, { status: 403 });
    }

    const body = await request.json();
    const urls = Array.isArray(body.application_urls)
      ? [...new Set(body.application_urls.filter((value: unknown): value is string => typeof value === "string" && value.startsWith("https://")))]
      : [];
    if (urls.length === 0) {
      return NextResponse.json({ success: false, error: "Select at least one valid job." }, { status: 400 });
    }
    if (urls.length > 500) {
      return NextResponse.json({ success: false, error: "Please send no more than 500 jobs at a time." }, { status: 400 });
    }

    const { data: jobs, error: jobsError } = await supabase
      .from("jobs")
      .select("company_name,job_title,location_country,work_mode,application_url,job_description,source_name,posted_at,experience_level,sponsorship_status")
      .in("application_url", urls);
    if (jobsError) {
      return NextResponse.json({ success: false, error: "Could not retrieve the selected jobs: " + jobsError.message }, { status: 500 });
    }
    if (!jobs || jobs.length === 0) {
      return NextResponse.json({ success: false, error: "None of the selected jobs could be found. Refresh the job board and try again." }, { status: 404 });
    }

    const sheetResponse = await fetch(sheetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: sheetSecret, jobs }),
      cache: "no-store",
      redirect: "follow"
    });
    const responseText = await sheetResponse.text();
    let result: any = null;
    try {
      result = JSON.parse(responseText);
    } catch {
      result = null;
    }

    if (!sheetResponse.ok || !result?.success) {
      const contentType = sheetResponse.headers.get("content-type") || "unknown content type";
      const finalUrl = sheetResponse.url || sheetUrl;
      const detail = result?.message
        ? String(result.message)
        : responseText.trim()
          ? "Google Apps Script returned HTML/non-JSON (HTTP " + sheetResponse.status + ", " + contentType + "). Final URL: " + finalUrl + ". Response preview: " + responseText.trim().slice(0, 180).replace(/\s+/g, " ")
          : "Google Apps Script returned an empty response (HTTP " + sheetResponse.status + ", " + contentType + "). Final URL: " + finalUrl;
      return NextResponse.json({
        success: false,
        error: detail
      }, { status: 502 });
    }

    return NextResponse.json({ success: true, sent: jobs.length, spreadsheet: result });
  } catch (error) {
    console.error("Selected Google Sheets export failed:", error);
    return NextResponse.json({
      success: false,
      error: "The transfer could not be completed. Please try again."
    }, { status: 500 });
  }
}
