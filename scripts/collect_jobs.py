import json
import os
import re
import csv
import io
import time
import email.utils
import xml.etree.ElementTree as ET
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
from urllib.parse import quote
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "jobs.json"
TIMEOUT = 25
BOARD_REPORT = []
QUALITY_COUNTS = {}

# Public ATS board endpoints. Add more employer board slugs as they are verified.
GREENHOUSE_BOARDS = [
    # Verified against the latest successful collection run
    "stripe", "airbnb", "cloudflare", "datadog", "figma", "mongodb",
    "coinbase", "duolingo", "reddit", "roblox", "asana", "dropbox",
    "ramp", "brex", "webflow", "twilio", "anthropic", "pinterest",
    "instacart", "robinhood", "gusto", "mercury",
    # Additional Greenhouse employers verified against curated live-board directories
    "databricks", "coreweave", "scaleai", "gleanwork", "elastic",
    "okta", "braze", "klaviyo", "intercom", "smartsheet",
    # Newly added Greenhouse boards — validate live responses in the next run
    "gitlab", "lyft", "peloton", "samsara", "flexport",
    "carta", "toast", "chime", "airtable", "squarespace",
    "mixpanel", "hubspotjobs", "fivetran", "coupang", "spacex",
    # Additional public Greenhouse boards sourced from an open board directory
    "affirm", "discord"
]

# Lever slugs previously configured all returned HTTP 404; re-add only
# after confirming each company's current public Lever board URL.
LEVER_BOARDS = ["palantir","ro","veeva","tala","wattpad","brightedge","zoox","outreach","highspot","kapwing",
                # Additional public Lever boards from an open board directory
                "matchgroup","spotify","voleon"]

WORKABLE_BOARDS = {
    "huggingface": "Hugging Face", "eqltech": "EQL Tech",
    "i-tech-people": "I-Tech People", "mondu": "Mondu"
}
SMARTRECRUITERS_BOARDS = {
    "Visa": "Visa", "Equinox": "Equinox",
    "TheWonderfulCompany": "The Wonderful Company", "Version1": "Version 1",
    "BoschGroup": "Bosch Group", "DeliveryHero": "Delivery Hero"
}
BAMBOOHR_BOARDS = {"flyio": "Fly.io", "bitcoin": "Bitcoin.com"}

# Ashby public Job Postings API. These board names have working public feeds.
ASHBY_BOARDS = {
    "notion": "Notion",
    "linear": "Linear",
    "ramp": "Ramp",
    "openai": "OpenAI",
    "Perplexity": "Perplexity",
    "ashby": "Ashby",
    "discern": "Discern",
    "clera": "Clera",
    "latitude-global": "Latitude",
    "plane": "Plane",
    "originhq": "Origin",
    "vesta": "Vesta",
    "curri": "Curri",
    # Additional public Ashby boards from verified company-board directories
    "posthog": "PostHog",
    "benchling": "Benchling",
    "vercel": "Vercel",
    # Newly added Ashby boards — validate live responses in the next run
    "cohere": "Cohere",
    "harvey": "Harvey",
    "snowflake": "Snowflake",
    "runway": "Runway",
    "elevenlabs": "ElevenLabs",
    "modal": "Modal",
    "supabase": "Supabase",
    "replit": "Replit",
    "sentry": "Sentry",
    "watershed": "Watershed",
    "zapier": "Zapier",
    "vanta": "Vanta",
    "1password": "1Password",
    "airwallex": "Airwallex",
    "lemonade": "Lemonade",
    # Expanded Ashby sources from independently maintained, recently checked public-board directories.
    # Every board is still checked by our own collector; failed endpoints appear in source health.
    "baseten": "Baseten",
    "fireworks": "Fireworks AI",
    "deepgram": "Deepgram",
    "langchain": "LangChain",
    "llamaindex": "LlamaIndex",
    "suno": "Suno",
    "pika": "Pika",
    "cartesia": "Cartesia",
    "tavus": "Tavus",
    "crusoe": "Crusoe",
    "cerebras": "Cerebras",
    "render": "Render",
    "railway": "Railway",
    "n8n": "n8n",
    "miro": "Miro",
    "substack": "Substack",
    "sanity": "Sanity",
    "gitbook": "GitBook",
    "mintlify": "Mintlify",
    "attio": "Attio",
    "column": "Column",
    "sardine": "Sardine",
    "zip": "Zip",
    "decagon": "Decagon",
    "sierra": "Sierra",
    "resend": "Resend",
    "clickhouse": "ClickHouse",
    # Additional public Ashby boards sourced from an open board directory
    "abridge": "Abridge",
    "hex": "Hex",
    "maybern": "Maybern",
    "middesk": "Middesk",
    "neon": "Neon",
    "newtonx": "NewtonX",
    "orum": "Orum",
    "pave": "Pave",
    "protege": "Protege",
    "swarmaero": "Swarmaero",
    "titan-ai": "Titan AI",
    "unit": "Unit",
    "warp": "Warp",
    "xbowcareers": "XBOW"
}

US_MARKERS = [
    "united states", "u.s.", "usa", "us only", "remote - us", "remote, us",
    "new york", "san francisco", "seattle", "austin", "boston",
    "chicago", "denver", "los angeles", "atlanta", "miami",
    "washington, dc", "brooklyn", "portland", "san diego",
    "mountain view", "palo alto", " Menlo Park".strip()
]
US_STATES = re.compile(r"\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b", re.I)
# Keep this title filter broad enough to cover the software-role families used by our keyword feeds.
# Avoid generic "engineer" matching, which would admit unrelated mechanical/civil roles.
SOFTWARE_TERMS = re.compile(
    r"software|frontend|front-end|backend|back-end|full.?stack|developer|"
    r"platform engineer|mobile engineer|ios engineer|android engineer|"
    r"site reliability|\bsre\b|devops|cloud engineer|infrastructure engineer|"
    r"security engineer|cybersecurity engineer|qa automation|test automation|"
    r"software test engineer|quality assurance engineer|test engineer|automation engineer|"
    r"application engineer|application developer|web developer|web application developer|"
    r"embedded software|firmware engineer|integration engineer|api engineer|"
    r"machine learning|\bml engineer\b|\bai engineer\b|data engineer|database engineer|"
    r"systems engineer|software architect|engineering manager|technical lead|"
    r"cloud developer|mobile developer|ios developer|android developer",
    re.I
)

SOFTWARE_ROLE_SEARCHES = (
    "software engineer", "software developer", "frontend developer",
    "backend developer", "full stack developer", "front end engineer",
    "back end engineer", "react developer", "react native developer",
    "python developer", "java developer", "javascript developer",
    "typescript developer", "node.js developer", ".net developer",
    "c++ developer", "go developer", "php developer",
    "ruby on rails developer", "mobile app developer", "android developer",
    "ios developer", "cloud engineer", "platform engineer",
    "infrastructure engineer", "security engineer", "qa automation engineer",
    "machine learning engineer", "ai engineer", "data engineer",
    "database engineer", "systems engineer", "software architect",
    "engineering manager", "devops engineer", "site reliability engineer",
    "web developer", "web application developer", "application developer",
    "application engineer", "embedded software engineer", "firmware engineer",
    "software test engineer", "test automation engineer", "automation engineer",
    "integration engineer", "API engineer", "cloud developer", "mobile developer",
    "React engineer", "React developer", "Angular developer", "Vue.js developer",
    "Next.js developer", "Node.js engineer", "Django developer", "Flask developer",
    "Spring Boot developer", "C# developer", "C++ engineer", "Rust developer",
    "Kotlin developer", "Swift developer", "Flutter developer", "React Native engineer",
    "PostgreSQL developer", "database developer", "AWS engineer", "Azure engineer",
    "Google Cloud engineer", "Kubernetes engineer", "Terraform engineer",
    "cybersecurity analyst", "security analyst", "penetration tester",
    "QA engineer", "quality assurance engineer", "MLOps engineer",
    "data platform engineer", "NLP engineer", "LLM engineer",
)

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "DailyTechJobs/1.0 contact: public job feed collector"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))

def is_us_location(location):
    value = (location or "").lower()
    if US_STATES.search(location or ""):
        return True
    return any(marker in value for marker in US_MARKERS)


def usajobs_jobs():
    """Import recently posted US federal software vacancies from the official USAJOBS API."""
    source = "USAJOBS"
    api_key = os.environ.get("USAJOBS_API_KEY", "").strip()
    user_email = os.environ.get("USAJOBS_USER_AGENT_EMAIL", "").strip()
    if not api_key or not user_email:
        message = "USAJOBS_API_KEY or USAJOBS_USER_AGENT_EMAIL is not configured in GitHub Actions."
        BOARD_REPORT.append({"source": source, "board": "Official API", "status": "skipped", "jobs": 0, "error": message})
        print(f"{source}: skipped — {message}")
        return []

    headers = {
        "Host": "data.usajobs.gov",
        "User-Agent": user_email,
        "Authorization-Key": api_key,
        "Accept": "application/json"
    }
    keywords = SOFTWARE_ROLE_SEARCHES
    results = []
    seen = set()
    failed_queries = []

    for keyword in keywords:
        try:
            time.sleep(0.25)
            params = urlencode({
                "Keyword": keyword,
                "DatePosted": RETENTION_DAYS,
                "ResultsPerPage": 500,
                "Page": 1
            })
            request = urllib.request.Request(
                f"https://data.usajobs.gov/api/search?{params}",
                headers=headers,
                method="GET"
            )
            with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
                payload = json.loads(response.read().decode("utf-8"))

            search_result = payload.get("SearchResult") or {}
            items = search_result.get("SearchResultItems") or []
            for result_item in items:
                item = result_item.get("MatchedObjectDescriptor") or {}
                title = str(item.get("PositionTitle") or "").strip()
                agency = str(item.get("OrganizationName") or item.get("DepartmentName") or "").strip()
                location = str(item.get("PositionLocationDisplay") or "").strip()
                position_locations = item.get("PositionLocation") or []
                has_us_location = any(
                    isinstance(loc, dict)
                    and str(loc.get("CountryCode") or "").strip().lower() in {"united states", "us", "usa"}
                    for loc in position_locations
                )
                job_url = str(item.get("PositionURI") or "").strip()
                if not title or not agency or not job_url:
                    continue
                if not SOFTWARE_TERMS.search(title):
                    continue
                if not (has_us_location or is_us_location(location)):
                    continue
                if job_url in seen:
                    continue
                seen.add(job_url)

                details = (item.get("UserArea") or {}).get("Details") or {}
                description = clean_text(
                    details.get("JobSummary")
                    or details.get("MajorDuties")
                    or item.get("QualificationSummary")
                    or ""
                )
                posted_at = item.get("PublicationStartDate")
                remote_flag = details.get("RemoteIndicator")
                results.append({
                    "company_name": agency,
                    "job_title": title,
                    "location_country": f"{location}, United States" if "united states" not in location.lower() else location,
                    "work_mode": "Remote" if remote_flag is True else classify_mode(location),
                    "application_url": job_url,
                    "job_description": description[:1200] or "See the official USAJOBS announcement for the full job description and application instructions.",
                    "source_name": source,
                    "posted_at": posted_at,
                    "experience_level": "Not specified",
                    "sponsorship_status": "Not disclosed — check official announcement",
                    "work_authorization": "Federal hiring eligibility varies; check the official announcement"
                })

        except Exception as exc:
            failed_queries.append(f"{keyword}: {exc}")
            print(f"{source} ({keyword}): FAILED — {exc}")

    status = "success" if results or not failed_queries else "failed"
    BOARD_REPORT.append({
        "source": source,
        "board": "Official Search API",
        "status": status,
        "jobs": len(results),
        "error": "; ".join(failed_queries) if failed_queries else None
    })
    print(
        f"{source}: collected {len(results)} US software jobs from {len(keywords)} keyword searches; "
        f"failed searches: {len(failed_queries)}."
    )
    return results



def yubhub_jobs():
    """Import US software roles from YubHub's free CC BY 4.0 engineering JSON feed."""
    source = "YubHub"
    # YubHub refreshes public feeds hourly; avoid repeatedly downloading the same cached feed.
    if os.environ.get("GITHUB_EVENT_NAME") == "schedule" and datetime.now(timezone.utc).minute >= 5:
        print(f"{source}: skipped — public feed is refreshed hourly; next scheduled poll is at the top of the hour.")
        return []

    results = []
    seen = set()
    try:
        payload = get_json("https://feeds.yubhub.co/facet/category/engineering.json")

        def extract_items(value):
            if isinstance(value, list):
                return value
            if not isinstance(value, dict):
                return []
            for key in ("@graph", "jobs", "data", "results", "items", "itemListElement"):
                nested = value.get(key)
                if isinstance(nested, list):
                    return nested
                if isinstance(nested, dict):
                    found = extract_items(nested)
                    if found:
                        return found
            return []

        def as_text(value):
            if isinstance(value, dict):
                return str(value.get("name") or value.get("value") or value.get("identifier") or "").strip()
            return str(value or "").strip()

        items = extract_items(payload)
        if not items:
            keys = ", ".join(str(k) for k in payload.keys()) if isinstance(payload, dict) else type(payload).__name__
            raise ValueError(f"Unexpected YubHub engineering feed structure: {keys}")

        raw_count = len(items)
        rejected = {"title": 0, "company": 0, "location": 0, "url": 0, "role": 0}
        for entry in items:
            if not isinstance(entry, dict):
                continue
            # Schema.org ItemList feeds may wrap each JobPosting in an "item" property.
            item = entry.get("item") if isinstance(entry.get("item"), dict) else entry
            title = as_text(item.get("title") or item.get("name") or item.get("jobTitle"))
            company_obj = item.get("hiringOrganization") or item.get("company") or item.get("organization") or {}
            if isinstance(company_obj, list):
                company_obj = company_obj[0] if company_obj else {}
            company = as_text(company_obj.get("name") if isinstance(company_obj, dict) else company_obj)
            if not title:
                rejected["title"] += 1
                continue
            if not company:
                rejected["company"] += 1
                continue
            if not SOFTWARE_TERMS.search(title):
                rejected["role"] += 1
                continue

            raw_locations = item.get("jobLocation") or item.get("locations") or []
            if isinstance(raw_locations, (dict, str)):
                raw_locations = [raw_locations]
            location_parts = []
            has_us = False
            for loc in raw_locations:
                if isinstance(loc, str):
                    place = loc.strip()
                    if place and place not in location_parts:
                        location_parts.append(place)
                    has_us = has_us or is_us_location(place)
                    continue
                if not isinstance(loc, dict):
                    continue
                address = loc.get("address") or loc.get("location") or {}
                if isinstance(address, str):
                    place = address.strip()
                    if place and place not in location_parts:
                        location_parts.append(place)
                    has_us = has_us or is_us_location(place)
                    continue
                if not isinstance(address, dict):
                    address = {}
                country = as_text(address.get("addressCountry") or loc.get("country"))
                city = as_text(address.get("addressLocality") or loc.get("city"))
                region = as_text(address.get("addressRegion") or loc.get("state"))
                if country.casefold() in {"us", "usa", "united states", "united states of america"}:
                    has_us = True
                place = ", ".join(x for x in (city, region, country) if x)
                if place and place not in location_parts:
                    location_parts.append(place)

            fallback_location = item.get("location") or item.get("jobLocationText") or ""
            if isinstance(fallback_location, dict):
                fallback_location = as_text(fallback_location)
            if not location_parts and str(fallback_location).strip():
                location_parts.append(str(fallback_location).strip())
            location = "; ".join(location_parts)
            if not has_us and not is_us_location(location):
                rejected["location"] += 1
                continue

            application_url = str(
                item.get("x-apply-url") or item.get("applyUrl") or
                item.get("application_url") or item.get("url") or ""
            ).strip()
            if not application_url.startswith(("http://", "https://")):
                rejected["url"] += 1
                continue
            if application_url in seen:
                continue
            seen.add(application_url)

            arrangement = as_text(
                item.get("x-work-arrangement") or item.get("workArrangement") or
                item.get("employmentType") or ""
            ).lower()
            remote = str(item.get("jobLocationType") or "").upper() == "TELECOMMUTE" or "remote" in arrangement
            description = clean_text(item.get("description") or item.get("description_text") or "")
            results.append({
                "company_name": company,
                "job_title": title,
                "location_country": location or "United States",
                "work_mode": "Remote" if remote else classify_mode(location, arrangement),
                "application_url": application_url,
                "job_description": description[:1200] or "See the employer's original posting for the full job description.",
                "source_name": source,
                "posted_at": item.get("datePosted") or item.get("date_posted") or item.get("publishedAt") or item.get("firstSeen"),
                "experience_level": item.get("x-experience-level") or item.get("experienceLevel") or "Not specified",
                "sponsorship_status": "Not disclosed — check employer listing",
                "work_authorization": "Not disclosed — check employer listing"
            })

        BOARD_REPORT.append({
            "source": source,
            "board": "Public engineering JSON feed (CC BY 4.0)",
            "status": "success",
            "jobs": len(results)
        })
        print(
            f"{source}: read {raw_count} engineering feed entries; accepted {len(results)} US software jobs; "
            f"rejected by field {rejected}."
        )
    except Exception as exc:
        BOARD_REPORT.append({
            "source": source,
            "board": "Public engineering JSON feed (CC BY 4.0)",
            "status": "failed",
            "jobs": 0,
            "error": str(exc)
        })
        print(f"{source}: FAILED — {exc}")
    return results

def remote_first_jobs():
    """Import US remote software jobs from Remote First Jobs' free public API."""
    source = "Remote First Jobs"
    now = datetime.now(timezone.utc)
    # The free API refreshes every 10 minutes. Poll at most once per 10-minute window.
    if os.environ.get("GITHUB_EVENT_NAME") == "schedule" and now.minute % 10 >= 5:
        BOARD_REPORT.append({"source": source, "board": "Free public API", "status": "skipped", "jobs": 0,
                             "error": "Ten-minute polling window; free API data is delayed by 24 hours."})
        print(f"{source}: skipped outside the 10-minute polling window.")
        return []

    requests_to_make = [
        ("category", "software-development", page) for page in range(5)
    ] + [
        ("query", "software engineer", 0),
        ("query", "frontend engineer", 0),
        ("query", "backend engineer", 0),
        ("query", "full stack developer", 0),
        ("query", "Python developer", 0),
        ("query", "JavaScript developer", 0),
        ("query", "React developer", 0),
        ("query", "Node.js developer", 0),
        ("query", "DevOps engineer", 0),
        ("query", "cloud engineer", 0),
        ("query", "data engineer", 0),
        ("query", "cybersecurity engineer", 0),
        ("query", "QA automation engineer", 0)
    ]
    results = []
    seen = set()
    failed = []
    successful = 0

    for filter_name, filter_value, page in requests_to_make:
        try:
            params = {filter_name: filter_value, "page": page}
            payload = get_json("https://remotefirstjobs.com/api/search-jobs?" + urlencode(params))
            items = payload.get("jobs", []) if isinstance(payload, dict) else []
            if not isinstance(items, list):
                raise ValueError("Unexpected Remote First Jobs response: jobs is not a list.")
            successful += 1

            for item in items:
                if not isinstance(item, dict):
                    continue
                title = str(item.get("title") or "").strip()
                company = str(item.get("company_name") or "").strip()
                if not title or not company or not SOFTWARE_TERMS.search(title):
                    continue

                locations = item.get("locations") or []
                if isinstance(locations, str):
                    locations = [locations]
                location_parts = [str(value).strip() for value in locations if str(value).strip()]
                if not any(is_us_location(value) for value in location_parts):
                    continue

                # The free plan requires each listing and Apply action to link to its Remote First Jobs page.
                job_url = str(item.get("url") or "").strip()
                if not job_url.startswith(("http://", "https://")) or job_url in seen:
                    continue
                seen.add(job_url)

                description = clean_text(item.get("description") or "")
                seniority = str(item.get("seniority") or "Not specified").strip()
                results.append({
                    "company_name": company,
                    "job_title": title,
                    "location_country": "; ".join(location_parts),
                    "work_mode": "Remote",
                    "application_url": job_url,
                    "job_description": description[:1200] or "Open the Remote First Jobs listing for the full description and employer application link.",
                    "source_name": source,
                    "posted_at": item.get("published_at"),
                    "experience_level": seniority,
                    "sponsorship_status": "Not disclosed — check the original employer listing",
                    "work_authorization": "Check the eligible countries on the original listing"
                })
        except Exception as exc:
            failed.append(f"{filter_name}={filter_value}, page {page}: {exc}")
            print(f"{source} ({filter_name}={filter_value}, page {page}): FAILED — {exc}")

    status = "success" if successful else "failed"
    BOARD_REPORT.append({
        "source": source,
        "board": "Free public API (software-development category + role searches)",
        "status": status,
        "jobs": len(results),
        "error": "; ".join(failed) if failed else None
    })
    print(
        f"{source}: collected {len(results)} US software jobs from {successful}/{len(requests_to_make)} requests; "
        f"failed requests: {len(failed)}."
    )
    return results


def striderecruit_jobs():
    """Import US software roles from StrideRecruit's current allow-listed public API."""
    source = "StrideRecruit"
    # StrideRecruit caches for 15 minutes and allows 60 requests/minute per IP.
    # Poll once per hour and stay well below the rate limit.
    now = datetime.now(timezone.utc)
    if os.environ.get("GITHUB_EVENT_NAME") == "schedule" and now.minute >= 5:
        BOARD_REPORT.append({"source": source, "board": "Allow-listed public API", "status": "skipped", "jobs": 0,
                             "error": "Hourly polling window; API cache is 15 minutes."})
        print(f"{source}: skipped outside the hourly scheduled window.")
        return []

    searches = (
        "software engineer", "software developer", "software development",
        "frontend engineer", "front end developer", "backend engineer",
        "back end developer", "full stack engineer", "full stack developer",
        "platform engineer", "site reliability engineer", "DevOps engineer",
        "cloud engineer", "mobile engineer", "iOS engineer", "Android engineer",
        "data engineer", "machine learning engineer", "AI engineer",
        "QA automation engineer"
    )
    results = []
    seen = set()
    failed = []
    successful_queries = 0

    for keyword in searches:
        try:
            time.sleep(1.1)
            params = urlencode({"q": keyword, "country": "US", "posted": "30", "limit": 50})
            payload = get_json(f"https://striderecruit.com/api/v1/public/jobs?{params}")
            jobs = payload.get("jobs", []) if isinstance(payload, dict) else []
            if not isinstance(jobs, list):
                raise ValueError("Unexpected StrideRecruit response: jobs is not a list.")
            successful_queries += 1

            for item in jobs:
                if not isinstance(item, dict):
                    continue
                title = str(item.get("title") or "").strip()
                company = str(item.get("employer") or "").strip()
                country_code = str(item.get("countryCode") or "").strip().upper()
                city = str(item.get("city") or "").strip()
                location = f"{city}, United States" if city else "United States"
                if country_code != "US" or not title or not company or not SOFTWARE_TERMS.search(title):
                    continue

                application_url = str(item.get("applyUrl") or "").strip()
                if not application_url.startswith(("http://", "https://")) or application_url in seen:
                    continue
                seen.add(application_url)

                source_obj = item.get("source") or {}
                source_key = str(source_obj.get("key") or "").strip().lower() if isinstance(source_obj, dict) else ""
                source_labels = {
                    "usajobs": "USAJOBS",
                    "jobtech": "JobTech Dev",
                    "jobicy": "Jobicy",
                    "employer": "StrideRecruit"
                }
                source_name = source_labels.get(source_key)
                if not source_name:
                    continue

                description = clean_text(item.get("description") or "")
                # StrideRecruit's Jobicy licence permits only the supplied short excerpt (max 55 words).
                if source_key == "jobicy" and description:
                    description = " ".join(description.split()[:55])

                work_mode = str(item.get("workMode") or "").strip().lower()
                if work_mode == "remote":
                    mode = "Remote"
                elif work_mode == "hybrid":
                    mode = "Hybrid"
                elif work_mode in {"onsite", "on-site"}:
                    mode = "On-site"
                else:
                    mode = classify_mode(location)

                results.append({
                    "company_name": company,
                    "job_title": title,
                    "location_country": location,
                    "work_mode": mode,
                    "application_url": application_url,
                    "job_description": description[:1200] or "See the original source listing for the full job description.",
                    "source_name": source_name,
                    "posted_at": item.get("postedAt"),
                    "experience_level": item.get("level") or "Not specified",
                    "sponsorship_status": "Disclosed only when explicitly stated by the original source",
                    "work_authorization": "Check the original employer or source listing"
                })
        except Exception as exc:
            failed.append(f"{keyword}: {exc}")
            print(f"{source} ({keyword}): FAILED — {exc}")
            # Stop rather than repeatedly hitting an unavailable or rate-limited API.
            if isinstance(exc, HTTPError) and exc.code in (429, 503):
                break

    status = "success" if successful_queries else "failed"
    BOARD_REPORT.append({
        "source": source,
        "board": "Allow-listed public API (USAJOBS, JobTech Dev, Jobicy and first-party employer posts)",
        "status": status,
        "jobs": len(results),
        "error": "; ".join(failed) if failed else None
    })
    print(
        f"{source}: collected {len(results)} US software jobs from {successful_queries}/{len(searches)} searches; "
        f"failed searches: {len(failed)}."
    )
    return results

def remoteok_jobs():
    """Import verified US software roles from Remote OK's public API."""
    source = "Remote OK"
    try:
        payload = get_json("https://remoteok.com/api?tags=software,engineering,developer,devops,python,javascript,typescript,react,nodejs,java,go,rust,cloud,security,data,machine-learning")
        if not isinstance(payload, list):
            raise ValueError("Remote OK returned an unexpected response format.")
        results = []
        seen = set()
        for item in payload:
            if not isinstance(item, dict) or not item.get("position"):
                continue  # Skip the API legal-notice object.
            if item.get("verified") is not True:
                continue
            title = item.get("position", "")
            location = item.get("location", "")
            if not SOFTWARE_TERMS.search(title) or not is_us_location(location):
                continue
            url = item.get("url") or item.get("apply_url") or ""
            job_id = str(item.get("id") or url)
            if not url or job_id in seen:
                continue
            seen.add(job_id)
            description = re.sub(r"<[^>]+>", " ", item.get("description", "") or "")
            description = re.sub(r"\s+", " ", description).strip()
            results.append({
                "company_name": item.get("company") or "Unknown employer",
                "job_title": title,
                "location_country": f"{location}, United States" if location.lower() != "us only" else "United States",
                "work_mode": "Remote",
                "application_url": url,
                "job_description": description[:1200] or "See the original Remote OK listing for the full job description.",
                "source_name": source,
                "posted_at": item.get("date"),
                "experience_level": "Not specified",
                "sponsorship_status": "Not disclosed — check employer listing",
                "work_authorization": "Not verified — check employer listing"
            })
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "success", "jobs": len(results)})
        print(f"{source}: collected {len(results)} verified US software jobs.")
        return results
    except Exception as exc:
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "failed", "jobs": 0, "error": str(exc)})
        print(f"{source}: FAILED — {exc}")
        return []


def jobicy_jobs():
    """Import US engineering jobs from Jobicy no more than once per hour."""
    source = "Jobicy"
    now = datetime.now(timezone.utc)
    event = os.environ.get("GITHUB_EVENT_NAME", "")
    if event != "schedule" or now.minute >= 5:
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "skipped", "jobs": 0, "error": "Hourly schedule window only; API terms limit automated feed passes to once per hour."})
        print(f"{source}: skipped outside the hourly scheduled window.")
        return []

    try:
        base = "https://jobicy.com/api/jobs?count=100&geo=usa&industry=engineering"
        results = []
        cursor = None
        seen = set()
        pages = 0
        while pages < 5:
            url = base + (f"&cursor={quote(cursor, safe='')}" if cursor else "")
            payload = get_json(url)
            pages += 1
            for item in payload.get("jobs", []):
                title = item.get("jobTitle", "")
                location = item.get("jobGeo", "")
                if not SOFTWARE_TERMS.search(title) or not is_us_location(location):
                    continue
                job_id = str(item.get("id") or item.get("url") or "")
                job_url = item.get("url", "")
                if not job_url or job_id in seen:
                    continue
                seen.add(job_id)
                description = re.sub(r"<[^>]+>", " ", item.get("jobDescription") or item.get("jobExcerpt") or "")
                description = re.sub(r"\s+", " ", description).strip()
                results.append({
                    "company_name": item.get("companyName") or "Unknown employer",
                    "job_title": title,
                    "location_country": f"{location}, United States",
                    "work_mode": "Remote",
                    "application_url": job_url,
                    "job_description": description[:1200] or "See the original Jobicy listing for the full job description.",
                    "source_name": source,
                    "posted_at": item.get("pubDate"),
                    "experience_level": item.get("jobLevel") or "Not specified",
                    "sponsorship_status": "Not disclosed — check employer listing",
                    "work_authorization": "Not verified — check employer listing"
                })
            cursor = payload.get("nextCursor")
            if not cursor or not payload.get("hasMore"):
                break
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "success", "jobs": len(results)})
        print(f"{source}: collected {len(results)} US software jobs across {pages} page(s).")
        return results
    except Exception as exc:
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "failed", "jobs": 0, "error": str(exc)})
        print(f"{source}: FAILED — {exc}")
        return []



def jobs_every_hour_jobs():
    """Import US software roles from Jobs Every Hour's free employer-verified API, once per hour."""
    source = "Jobs Every Hour"
    now = datetime.now(timezone.utc)
    event = os.environ.get("GITHUB_EVENT_NAME", "")
    if event != "schedule" or now.minute >= 5:
        BOARD_REPORT.append({"source": source, "board": "Free public API", "status": "skipped", "jobs": 0,
                             "error": "Hourly scheduled window only; provider asks clients to fetch each feed no more than once per hour."})
        print(f"{source}: skipped outside the hourly scheduled window.")
        return []

    # These feeds each return the newest matching roles. All requests are cached
    # and are fetched only once per hour in accordance with the provider's terms.
    feeds = (
        ("latest", "https://jobseveryhour.com/api/v1/latest.json"),
        ("engineering", "https://jobseveryhour.com/api/v1/categories/engineering.json"),
        ("python", "https://jobseveryhour.com/api/v1/skills/python.json"),
        ("javascript", "https://jobseveryhour.com/api/v1/skills/javascript.json"),
        ("typescript", "https://jobseveryhour.com/api/v1/skills/typescript.json"),
        ("java", "https://jobseveryhour.com/api/v1/skills/java.json"),
        ("golang", "https://jobseveryhour.com/api/v1/skills/go.json"),
        ("rust", "https://jobseveryhour.com/api/v1/skills/rust.json"),
        ("php", "https://jobseveryhour.com/api/v1/skills/php.json"),
        ("ruby", "https://jobseveryhour.com/api/v1/skills/ruby.json"),
        ("kotlin", "https://jobseveryhour.com/api/v1/skills/kotlin.json"),
        ("swift", "https://jobseveryhour.com/api/v1/skills/swift.json"),
        ("react", "https://jobseveryhour.com/api/v1/skills/react.json"),
        ("nodejs", "https://jobseveryhour.com/api/v1/skills/nodejs.json"),
        ("cloud", "https://jobseveryhour.com/api/v1/skills/cloud.json"),
        ("devops", "https://jobseveryhour.com/api/v1/skills/devops.json"),
        ("data", "https://jobseveryhour.com/api/v1/skills/data.json"),
        ("security", "https://jobseveryhour.com/api/v1/skills/security.json"),
    )
    results = []
    seen = set()
    failed_feeds = []
    for feed_name, url in feeds:
        try:
            payload = get_json(url)
            items = payload.get("jobs", []) if isinstance(payload, dict) else []
            for item in items:
                title = str(item.get("title") or "").strip()
                company = str(item.get("company") or "").strip()
                location = str(item.get("location") or "").strip()
                job_url = str(item.get("url") or "").strip()
                if not title or not company or not job_url:
                    continue
                if not SOFTWARE_TERMS.search(title) or not is_us_location(location):
                    continue
                if job_url in seen:
                    continue
                seen.add(job_url)
                raw_date = item.get("posted_at") or item.get("posted")
                posted_at = raw_date
                if raw_date and len(str(raw_date)) == 10:
                    posted_at = str(raw_date) + "T00:00:00+00:00"
                results.append({
                    "company_name": company,
                    "job_title": title,
                    "location_country": f"{location}, United States" if "united states" not in location.lower() and "usa" not in location.lower() else location,
                    "work_mode": "Remote" if item.get("remote") is True else classify_mode(location),
                    # Provider requires a link to its job page; the employer's Apply link is on that page.
                    "application_url": job_url,
                    "job_description": "See the original Jobs Every Hour listing for the full description and employer application link.",
                    "source_name": source,
                    "posted_at": posted_at,
                    "experience_level": "Not specified",
                    "sponsorship_status": "Not disclosed — check employer listing",
                    "work_authorization": "Not verified — check employer listing"
                })
        except Exception as exc:
            failed_feeds.append(f"{feed_name}: {exc}")
            print(f"{source} {feed_name}: FAILED — {exc}")

    status = "success" if results or not failed_feeds else "failed"
    BOARD_REPORT.append({"source": source, "board": "7 free public feeds", "status": status,
                         "jobs": len(results), "error": "; ".join(failed_feeds) if failed_feeds else None})
    print(f"{source}: collected {len(results)} US software jobs from {len(feeds)} feeds; failed feeds: {len(failed_feeds)}.")
    return results


def himalayas_jobs():
    """Import US-only remote software roles from Himalayas, at most once per hour."""
    source = "Himalayas"
    now = datetime.now(timezone.utc)
    event = os.environ.get("GITHUB_EVENT_NAME", "")
    if event != "schedule" or now.minute >= 5:
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "skipped", "jobs": 0, "error": "Hourly scheduled window only; Himalayas caches results for an hour or more."})
        print(f"{source}: skipped outside the hourly scheduled window.")
        return []

    searches = SOFTWARE_ROLE_SEARCHES
    results = []
    seen = set()
    try:
        for keyword in searches:
            time.sleep(0.25)
            url = (
                "https://himalayas.app/jobs/api/search?"
                + urlencode({
                    "q": keyword,
                    "country": "US",
                    "exclude_worldwide": "true",
                    "sort": "recent",
                    "page": "1"
                })
            )
            payload = get_json(url)
            items = payload.get("jobs", []) if isinstance(payload, dict) else []
            for item in items:
                title = item.get("title") or ""
                if not SOFTWARE_TERMS.search(title):
                    continue
                restrictions = item.get("locationRestrictions") or []
                normalized_restrictions = {str(value).strip().lower() for value in restrictions}
                if not normalized_restrictions or not normalized_restrictions.intersection(
                    {"us", "usa", "united states", "united states of america"}
                ):
                    continue
                expiry = item.get("expiryDate")
                if expiry:
                    try:
                        if float(expiry) <= now.timestamp():
                            continue
                    except (TypeError, ValueError):
                        continue
                application_url = item.get("applicationLink") or ""
                guid = str(item.get("guid") or application_url)
                if not application_url or guid in seen:
                    continue
                seen.add(guid)
                pub_date = item.get("pubDate")
                try:
                    posted_at = datetime.fromtimestamp(float(pub_date), timezone.utc).isoformat() if pub_date else None
                except (TypeError, ValueError, OverflowError, OSError):
                    posted_at = None
                results.append({
                    "company_name": item.get("companyName") or "Unknown employer",
                    "job_title": title,
                    "location_country": "United States (Remote)",
                    "work_mode": "Remote",
                    # Himalayas API terms require the supplied applicationLink unchanged.
                    "application_url": application_url,
                    "job_description": clean_text(item.get("description") or item.get("excerpt"))[:1200] or "See the original Himalayas listing for the full job description.",
                    "source_name": source,
                    "posted_at": posted_at,
                    "experience_level": item.get("seniority") or "Not specified",
                    "sponsorship_status": "Not disclosed — check original listing",
                    "work_authorization": "US location restriction reported by Himalayas; verify employer requirements"
                })
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "success", "jobs": len(results)})
        print(f"{source}: collected {len(results)} US-restricted remote software jobs across {len(searches)} searches.")
        return results
    except Exception as exc:
        BOARD_REPORT.append({"source": source, "board": "Public API", "status": "failed", "jobs": len(results), "error": str(exc)})
        print(f"{source}: FAILED — {exc}")
        return results

def classify_mode(location, workplace=None):
    value = f"{location or ''} {workplace or ''}".lower()
    if "hybrid" in value:
        return "Hybrid"
    if "remote" in value:
        return "Remote"
    if "on-site" in value or "onsite" in value or "office" in value:
        return "On-site"
    return "Unknown"

def greenhouse_jobs(board):
    url = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true"
    try:
        payload = get_json(url)
    except Exception as exc:
        BOARD_REPORT.append({"source": "Greenhouse", "board": board, "status": "failed", "jobs": 0, "error": str(exc)})
        print(f"Greenhouse {board}: FAILED — {exc}")
        return []
    results = []
    for item in payload.get("jobs", []):
        title = item.get("title", "")
        location = (item.get("location") or {}).get("name", "")
        if not SOFTWARE_TERMS.search(title) or not is_us_location(location):
            continue
        content = re.sub(r"<[^>]+>", " ", item.get("content", "") or "")
        content = re.sub(r"\s+", " ", content).strip()
        results.append({
            "company_name": board.replace("-", " ").title(),
            "job_title": title,
            "location_country": f"{location}, United States",
            "work_mode": classify_mode(location),
            "application_url": item.get("absolute_url", ""),
            "job_description": content[:1200] or "See the employer application page for the full job description.",
            "source_name": "Greenhouse (original published date)",
            "posted_at": item.get("first_published"),
            "experience_level": "Not specified",
            "sponsorship_status": "Not disclosed — check employer listing",
            "work_authorization": "Not verified — check employer listing"
        })
    BOARD_REPORT.append({"source": "Greenhouse", "board": board, "status": "success", "jobs": len(results)})
    print(f"Greenhouse {board}: collected {len(results)} matching US software jobs.")
    return results

def ashby_jobs(board, company_name):
    url = f"https://api.ashbyhq.com/posting-api/job-board/{board}"
    try:
        payload = get_json(url)
    except Exception as exc:
        BOARD_REPORT.append({"source": "Ashby", "board": board, "status": "failed", "jobs": 0, "error": str(exc)})
        print(f"Ashby {board}: FAILED — {exc}")
        return []
    results = []
    for item in payload.get("jobs", []):
        if item.get("isListed") is False:
            continue
        title = item.get("title", "")
        address = ((item.get("address") or {}).get("postalAddress") or {})
        country = address.get("addressCountry", "")
        location = item.get("location", "")
        if country:
            if country.lower() not in ("united states", "united states of america", "usa", "us"):
                continue
        elif not is_us_location(location):
            continue
        if not SOFTWARE_TERMS.search(title):
            continue
        description = item.get("descriptionPlain", "") or ""
        workplace = item.get("workplaceType", "")
        results.append({
            "company_name": company_name,
            "job_title": title,
            "location_country": f"{location}, United States" if location else "United States",
            "work_mode": classify_mode(location, workplace),
            "application_url": item.get("applyUrl") or item.get("jobUrl", ""),
            "job_description": re.sub(r"\s+", " ", description).strip()[:1200] or "See the employer application page for the full job description.",
            "source_name": "Ashby (published date)",
            "posted_at": item.get("publishedAt"),
            "experience_level": "Not specified",
            "sponsorship_status": "Not disclosed — check employer listing",
            "work_authorization": "Not verified — check employer listing"
        })
    BOARD_REPORT.append({"source": "Ashby", "board": board, "status": "success", "jobs": len(results)})
    print(f"Ashby {board}: collected {len(results)} matching US software jobs.")
    return results


def lever_jobs(board):
    url = f"https://api.lever.co/v0/postings/{board}?mode=json"
    try:
        payload = get_json(url)
    except Exception as exc:
        BOARD_REPORT.append({"source": "Lever", "board": board, "status": "failed", "jobs": 0, "error": str(exc)})
        print(f"Lever {board}: FAILED — {exc}")
        return []
    results = []
    for item in payload if isinstance(payload, list) else []:
        title = item.get("text", "")
        categories = item.get("categories") or {}
        location = categories.get("location", "")
        workplace = item.get("workplaceType", "")
        if not SOFTWARE_TERMS.search(title) or not is_us_location(location):
            continue
        description = item.get("descriptionPlain", "") or item.get("openingPlain", "")
        results.append({
            "company_name": board.replace("-", " ").title(),
            "job_title": title,
            "location_country": f"{location}, United States",
            "work_mode": classify_mode(location, workplace),
            "application_url": item.get("hostedUrl", ""),
            "job_description": re.sub(r"\s+", " ", description).strip()[:1200] or "See the employer application page for the full job description.",
            "source_name": "Lever (published date)",
            "posted_at": datetime.fromtimestamp(item.get("createdAt", 0) / 1000, timezone.utc).isoformat() if item.get("createdAt") else None,
            "experience_level": "Not specified",
            "sponsorship_status": "Not disclosed — check employer listing",
            "work_authorization": "Not verified — check employer listing"
        })
    BOARD_REPORT.append({"source": "Lever", "board": board, "status": "success", "jobs": len(results)})
    print(f"Lever {board}: collected {len(results)} matching US software jobs.")
    return results



def clean_text(value):
    value = re.sub(r"<[^>]+>", " ", str(value or ""))
    return re.sub(r"\s+", " ", value).strip()


def lever_company_jobs(board):
    try:
        payload = get_json(f"https://api.lever.co/v0/postings/{board}?mode=json")
    except Exception as exc:
        BOARD_REPORT.append({"source":"Lever","board":board,"status":"failed","jobs":0,"error":str(exc)})
        print(f"Lever {board}: FAILED — {exc}")
        return []
    results = []
    for item in payload if isinstance(payload, list) else []:
        title = item.get("text", "")
        categories = item.get("categories") or {}
        location = categories.get("location", "")
        if not SOFTWARE_TERMS.search(title) or not is_us_location(location):
            continue
        created = item.get("createdAt")
        posted = datetime.fromtimestamp(created/1000, timezone.utc).isoformat() if created else None
        results.append({
            "company_name": board.replace("-"," ").title(), "job_title": title,
            "location_country": f"{location}, United States", "work_mode": classify_mode(location,item.get("workplaceType")),
            "application_url": item.get("hostedUrl") or item.get("applyUrl") or "",
            "job_description": clean_text(item.get("descriptionPlain") or item.get("openingPlain"))[:1200] or "See the employer application page for the full job description.",
            "source_name":"Lever (published date)","posted_at":posted,"experience_level":"Not specified",
            "sponsorship_status":"Not disclosed — check employer listing","work_authorization":"Not verified — check employer listing"
        })
    BOARD_REPORT.append({"source":"Lever","board":board,"status":"success","jobs":len(results)})
    print(f"Lever {board}: collected {len(results)} matching US software jobs.")
    return results


def workable_jobs(board, company_name):
    try:
        payload = get_json(f"https://apply.workable.com/api/v1/widget/accounts/{board}?details=true")
    except Exception as exc:
        BOARD_REPORT.append({"source":"Workable","board":board,"status":"failed","jobs":0,"error":str(exc)})
        print(f"Workable {board}: FAILED — {exc}")
        return []
    items = payload.get("jobs",[]) if isinstance(payload,dict) else payload if isinstance(payload,list) else []
    results = []
    for item in items:
        title = item.get("title") or item.get("full_title") or ""
        loc = item.get("location") or {}
        if isinstance(loc,dict):
            location = loc.get("location_str") or ", ".join(x for x in [loc.get("city"),loc.get("region"),loc.get("country")] if x)
            country = loc.get("country") or loc.get("country_code") or ""
            workplace = loc.get("workplace_type") or ("remote" if loc.get("telecommuting") else "")
        else:
            location, country, workplace = str(loc), "", ""
        if country and country.lower() not in ("united states","united states of america","usa","us"):
            continue
        if not country and not is_us_location(location):
            continue
        if not SOFTWARE_TERMS.search(title):
            continue
        results.append({
            "company_name":company_name,"job_title":title,
            "location_country":f"{location}, United States" if location else "United States",
            "work_mode":classify_mode(location,workplace),
            "application_url":item.get("application_url") or item.get("shortlink") or item.get("url") or "",
            "job_description":clean_text(item.get("description") or item.get("description_html"))[:1200] or "See the employer application page for the full job description.",
            "source_name":"Workable (published date)","posted_at":item.get("created_at") or item.get("published_at"),
            "experience_level":"Not specified","sponsorship_status":"Not disclosed — check employer listing",
            "work_authorization":"Not verified — check employer listing"
        })
    BOARD_REPORT.append({"source":"Workable","board":board,"status":"success","jobs":len(results)})
    print(f"Workable {board}: collected {len(results)} matching US software jobs.")
    return results


def smartrecruiters_jobs(board, company_name):
    base=f"https://api.smartrecruiters.com/v1/companies/{board}/postings"
    results=[]; offset=0
    try:
        while True:
            payload=get_json(f"{base}?limit=100&offset={offset}")
            items=payload.get("content",[]) if isinstance(payload,dict) else []
            if not items: break
            for item in items:
                title=item.get("name") or ""
                loc=item.get("location") or {}
                if isinstance(loc,dict):
                    location=", ".join(x for x in [loc.get("city"),loc.get("region"),loc.get("country")] if x)
                    country=loc.get("country") or ""
                else: location,country=str(loc),""
                if country and country.lower() not in ("united states","united states of america","usa","us"): continue
                if not country and not is_us_location(location): continue
                if not SOFTWARE_TERMS.search(title): continue
                pid=item.get("id") or item.get("uuid")
                detail={}
                if pid:
                    try: detail=get_json(f"{base}/{pid}")
                    except Exception as detail_exc: print(f"SmartRecruiters {board}/{pid}: detail unavailable — {detail_exc}")
                date_value=detail.get("releasedDate") or item.get("releasedDate") or detail.get("createdOn") or item.get("createdOn")
                apply_url=detail.get("applyUrl") or item.get("applyUrl") or (f"https://jobs.smartrecruiters.com/{board}/{pid}" if pid else "")
                sections=((detail.get("jobAd") or {}).get("sections") or {})
                desc=" ".join((section.get("text") or section.get("content") or "") for section in sections.values() if isinstance(section,dict)) if isinstance(sections,dict) else ""
                results.append({
                    "company_name":company_name,"job_title":title,
                    "location_country":f"{location}, United States" if location else "United States",
                    "work_mode":classify_mode(location),"application_url":apply_url,
                    "job_description":clean_text(desc or detail.get("jobDescription"))[:1200] or "See the employer application page for the full job description.",
                    "source_name":"SmartRecruiters (published date)","posted_at":date_value,
                    "experience_level":"Not specified","sponsorship_status":"Not disclosed — check employer listing",
                    "work_authorization":"Not verified — check employer listing"
                })
            offset+=len(items)
            if offset>=int(payload.get("totalFound",offset)): break
        BOARD_REPORT.append({"source":"SmartRecruiters","board":board,"status":"success","jobs":len(results)})
        print(f"SmartRecruiters {board}: collected {len(results)} matching US software jobs.")
    except Exception as exc:
        BOARD_REPORT.append({"source":"SmartRecruiters","board":board,"status":"failed","jobs":0,"error":str(exc)})
        print(f"SmartRecruiters {board}: FAILED — {exc}")
    return results


def bamboohr_source_health(board, company_name):
    try:
        payload=get_json(f"https://{board}.bamboohr.com/careers/list")
        items=payload.get("result",[]) if isinstance(payload,dict) else []
        BOARD_REPORT.append({"source":"BambooHR","board":board,"status":"success","jobs":0})
        print(f"BambooHR {board}: reachable ({len(items)} listings); not published because this feed lacks reliable posting dates and our feed enforces 7-day freshness.")
    except Exception as exc:
        BOARD_REPORT.append({"source":"BambooHR","board":board,"status":"failed","jobs":0,"error":str(exc)})
        print(f"BambooHR {board}: FAILED — {exc}")



# Broad employer-board discovery directory. The dataset is CC-BY-4.0 and is
# refreshed upstream; we scan it in small rotating batches to avoid hammering ATS APIs.
BOARD_DIRECTORY_URL = "https://huggingface.co/datasets/storesignalhq/ats-job-boards/resolve/main/boards.csv"
DIRECTORY_BATCH_SIZE = 150

def _directory_json(url):
    return get_json(url)

def _directory_xml(url):
    req = urllib.request.Request(url, headers={"User-Agent":"DailyTechJobs/1.0","Accept":"application/xml, application/rss+xml, */*"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
        return ET.fromstring(response.read())

def _xml_text(node, name):
    for child in node:
        if child.tag == name or child.tag.endswith("}" + name):
            return (child.text or "").strip()
    return ""

def _job_record(company, title, location, url, posted, source):
    if not title or not SOFTWARE_TERMS.search(title) or not is_us_location(location) or not url:
        return None
    return {
        "company_name": company or "Unknown employer", "job_title": title,
        "location_country": f"{location}, United States" if location else "United States",
        "work_mode": classify_mode(location), "application_url": url,
        "job_description": "See the employer application page for the full job description.",
        "source_name": f"{source} (public employer job feed)", "posted_at": posted,
        "experience_level": "Not specified",
        "sponsorship_status": "Not disclosed — check employer listing",
        "work_authorization": "Not verified — check employer listing"
    }

def _directory_board_jobs(row):
    ats, slug = row.get("ats","").lower(), row.get("slug","")
    company = row.get("company_name") or slug
    jobs = []
    try:
        if ats == "greenhouse":
            payload = _directory_json(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true")
            for j in payload.get("jobs",[]):
                rec=_job_record(company,j.get("title",""),(j.get("location") or {}).get("name",""),j.get("absolute_url",""),j.get("first_published"),"Greenhouse")
                if rec: jobs.append(rec)
        elif ats == "lever":
            payload = _directory_json(f"https://api.lever.co/v0/postings/{slug}?mode=json")
            for j in payload if isinstance(payload,list) else []:
                ts=j.get("createdAt")
                posted=datetime.fromtimestamp(ts/1000,timezone.utc).isoformat() if ts else None
                rec=_job_record(company,j.get("text",""),(j.get("categories") or {}).get("location",""),j.get("hostedUrl",""),posted,"Lever")
                if rec: jobs.append(rec)
        elif ats == "ashby":
            payload = _directory_json(f"https://api.ashbyhq.com/posting-api/job-board/{slug}")
            for j in payload.get("jobs",[]):
                if j.get("isListed") is False: continue
                address=((j.get("address") or {}).get("postalAddress") or {})
                country=str(address.get("addressCountry") or "").lower()
                if country and country not in ("united states","united states of america","usa","us"): continue
                location=j.get("location","")
                if country in ("united states","united states of america","usa","us"):
                    location=f"{location}, United States" if location else "United States"
                rec=_job_record(company,j.get("title",""),location,j.get("applyUrl") or j.get("jobUrl",""),j.get("publishedAt"),"Ashby")
                if rec: jobs.append(rec)
        elif ats == "workable":
            payload = _directory_json(f"https://apply.workable.com/api/v1/widget/accounts/{slug}?details=true")
            for j in payload.get("jobs",[]) if isinstance(payload,dict) else []:
                country=str(j.get("country") or "").lower()
                if country and country not in ("united states","united states of america","usa","us"): continue
                loc=", ".join(x for x in (j.get("city"),j.get("country")) if x)
                if country in ("united states","united states of america","usa","us"):
                    loc=f"{j.get('city') or ''}, United States".strip(", ")
                rec=_job_record(company,j.get("title",""),loc,j.get("url") or j.get("shortlink"),j.get("published_on"),"Workable")
                if rec: jobs.append(rec)
        elif ats == "smartrecruiters":
            base=f"https://api.smartrecruiters.com/v1/companies/{slug}/postings"
            for offset in range(0,1000,100):
                payload=_directory_json(f"{base}?limit=100&offset={offset}")
                for j in payload.get("content",[]):
                    loc=j.get("location") or {}
                    place=", ".join(x for x in (loc.get("city"),loc.get("region"),loc.get("country")) if x) if isinstance(loc,dict) else str(loc)
                    country=str(loc.get("country") or "").lower() if isinstance(loc,dict) else ""
                    if country and country not in ("united states","united states of america","usa","us"): continue
                    if country in ("united states","united states of america","usa","us"):
                        place=f"{place}, United States" if place else "United States"
                    rec=_job_record(company,j.get("name",""),place,f"https://jobs.smartrecruiters.com/{slug}/{j.get('id','')}",j.get("releasedDate"),"SmartRecruiters")
                    if rec: jobs.append(rec)
                if offset+100 >= int(payload.get("totalFound",offset+len(payload.get("content",[])))): break
                time.sleep(1)
        elif ats == "recruitee":
            payload=_directory_json(f"https://{slug}.recruitee.com/api/offers/")
            for j in payload.get("offers",[]):
                rec=_job_record(company,j.get("title",""),j.get("location",""),j.get("careers_url",""),j.get("published_at"),"Recruitee")
                if rec: jobs.append(rec)
        elif ats == "personio":
            try: root=_directory_xml(f"https://{slug}.jobs.personio.de/xml")
            except HTTPError as exc:
                if exc.code != 404: raise
                root=_directory_xml(f"https://{slug}.jobs.personio.com/xml")
            for j in root.iter("position"):
                jid=_xml_text(j,"id")
                rec=_job_record(company,_xml_text(j,"name"),_xml_text(j,"office"),f"https://{slug}.jobs.personio.de/job/{jid}",_xml_text(j,"createdAt"),"Personio")
                if rec: jobs.append(rec)
        elif ats == "teamtailor":
            root=_directory_xml(f"https://{slug}.teamtailor.com/jobs.rss")
            for j in root.iter("item"):
                places=[]
                for loc in j.iter():
                    if loc.tag.endswith("}location"):
                        place=", ".join(x for x in (_xml_text(loc,"city"),_xml_text(loc,"country")) if x) or _xml_text(loc,"name")
                        if place and place not in places: places.append(place)
                try: posted=email.utils.parsedate_to_datetime(_xml_text(j,"pubDate")).isoformat()
                except (TypeError,ValueError): posted=None
                rec=_job_record(company,_xml_text(j,"title"),places[0] if places else "",_xml_text(j,"link"),posted,"Teamtailor")
                if rec: jobs.append(rec)
        elif ats == "bamboohr":
            payload=_directory_json(f"https://{slug}.bamboohr.com/careers/list")
            for j in payload.get("result",[]):
                loc=j.get("location") or {}
                place=", ".join(x for x in (loc.get("city"),loc.get("state"),loc.get("country")) if x)
                rec=_job_record(company,j.get("jobOpeningName",""),place,f"https://{slug}.bamboohr.com/careers/{j.get('id','')}",None,"BambooHR")
                if rec: jobs.append(rec)
        elif ats == "breezy":
            payload=_directory_json(f"https://{slug}.breezy.hr/json")
            for j in payload if isinstance(payload,list) else []:
                rec=_job_record(company,j.get("name",""),(j.get("location") or {}).get("name",""),j.get("url",""),j.get("published_date"),"Breezy")
                if rec: jobs.append(rec)
        elif ats == "pinpoint":
            payload=_directory_json(f"https://{slug}.pinpointhq.com/postings.json")
            for j in payload.get("data",[]):
                rec=_job_record(company,j.get("title",""),(j.get("location") or {}).get("name",""),j.get("url",""),None,"Pinpoint")
                if rec: jobs.append(rec)
        elif ats == "rippling":
            payload=_directory_json(f"https://api.rippling.com/platform/api/ats/v1/board/{slug}/jobs")
            for j in payload if isinstance(payload,list) else []:
                rec=_job_record(company,j.get("name",""),(j.get("workLocation") or {}).get("label",""),j.get("url",""),None,"Rippling")
                if rec: jobs.append(rec)
        else:
            return []
        BOARD_REPORT.append({"source":ats,"board":slug,"status":"success","jobs":len(jobs)})
        print(f"Directory {ats}/{slug}: {len(jobs)} matching US software jobs.")
    except Exception as exc:
        BOARD_REPORT.append({"source":ats,"board":slug,"status":"failed","jobs":0,"error":str(exc)})
        print(f"Directory {ats}/{slug}: FAILED — {exc}")
    return jobs

def collect_directory_batch():
    try:
        req=urllib.request.Request(BOARD_DIRECTORY_URL,headers={"User-Agent":"DailyTechJobs/1.0"})
        with urllib.request.urlopen(req,timeout=60) as response:
            rows=list(csv.DictReader(io.StringIO(response.read().decode("utf-8-sig"))))
    except Exception as exc:
        print(f"Employer board directory unavailable; continuing with configured boards: {exc}")
        return []
    total=len(rows)
    batches=max(1,(total+DIRECTORY_BATCH_SIZE-1)//DIRECTORY_BATCH_SIZE)
    run_number=int(os.environ.get("GITHUB_RUN_NUMBER","1"))
    batch=(run_number-1)%batches
    start=batch*DIRECTORY_BATCH_SIZE
    selected=rows[start:start+DIRECTORY_BATCH_SIZE]
    print(f"Employer board directory: {total} listed boards across 12 ATS platforms; scanning batch {batch+1}/{batches} ({len(selected)} boards). Dataset: storesignalhq/ats-job-boards, CC-BY-4.0.")
    collected=[]
    for index,row in enumerate(selected):
        if index: time.sleep(1)
        collected.extend(_directory_board_jobs(row))
    return collected


def normalize_posted_at(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat()
    except (TypeError, ValueError):
        return None


def canonical_application_url(value):
    """Normalize harmless tracking differences without changing the destination."""
    try:
        parts = urlsplit(str(value or "").strip())
        if parts.scheme.lower() not in ("http", "https") or not parts.netloc:
            return ""
        host = (parts.hostname or "").lower()
        if not host:
            return ""
        if host.startswith("www."):
            host = host[4:]
        port = f":{parts.port}" if parts.port and parts.port not in (80, 443) else ""
        path = re.sub(r"/+$", "", parts.path or "") or "/"
        tracking = {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "source", "gh_src"}
        query = urlencode(sorted(
            (key, val) for key, val in parse_qsl(parts.query, keep_blank_values=True)
            if key.lower() not in tracking and not key.lower().startswith("utm_")
        ))
        return urlunsplit((parts.scheme.lower(), host + port, path, query, ""))
    except Exception:
        return ""


def check_application_link(url):
    """Only reject definitive missing-page responses; bot blocks/timeouts stay unverified."""
    headers = {"User-Agent": "Mozilla/5.0 (compatible; DailyTechJobs/1.0)", "Range": "bytes=0-0"}
    for method in ("HEAD", "GET"):
        request = urllib.request.Request(url, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=12) as response:
                return response.status not in (404, 410)
        except HTTPError as exc:
            if exc.code in (404, 410):
                return False
            if method == "HEAD" and exc.code in (405, 501):
                continue
            # 401/403/429 and server errors are inconclusive, not proof the vacancy is gone.
            return True
        except (URLError, TimeoutError, OSError):
            return True
    return True


def validate_collected_jobs(jobs):
    now = datetime.now(timezone.utc)
    candidates = []
    seen_urls = set()
    seen_roles = set()
    rejected = 0
    duplicates = 0
    undated = 0
    future_dates = 0

    for job in jobs:
        title = re.sub(r"\s+", " ", str(job.get("job_title") or "")).strip()
        company = re.sub(r"\s+", " ", str(job.get("company_name") or "")).strip()
        url = str(job.get("application_url") or "").strip()
        canonical_url = canonical_application_url(url)
        if not title or not company or not canonical_url:
            rejected += 1
            continue

        role_key = (
            company.casefold(),
            title.casefold(),
            re.sub(r"\s+", " ", str(job.get("location_country") or "")).strip().casefold()
        )
        if canonical_url in seen_urls or role_key in seen_roles:
            duplicates += 1
            continue
        seen_urls.add(canonical_url)
        seen_roles.add(role_key)
        job["application_url"] = url

        raw_date = job.get("posted_at")
        normalized_date = normalize_posted_at(raw_date)
        if raw_date and not normalized_date:
            job["posted_at"] = None
            undated += 1
        elif normalized_date:
            posted = datetime.fromisoformat(normalized_date)
            if posted > now + timedelta(days=1):
                rejected += 1
                future_dates += 1
                continue
            job["posted_at"] = normalized_date
        else:
            undated += 1
        candidates.append(job)

    # Check links once daily during the 07:00 UTC collection window so the
    # five-minute collector does not repeatedly probe every employer site.
    run_link_audit = now.hour == 7 and now.minute < 5
    if run_link_audit:
        with ThreadPoolExecutor(max_workers=12) as pool:
            link_results = list(pool.map(check_application_link, [job["application_url"] for job in candidates]))
    else:
        link_results = [True] * len(candidates)

    valid = []
    broken_links = 0
    for job, is_available in zip(candidates, link_results):
        if is_available:
            valid.append(job)
        else:
            broken_links += 1

    QUALITY_COUNTS.update({
        "invalid_removed": rejected,
        "duplicates_removed": duplicates,
        "broken_links_removed": broken_links,
        "future_dates_rejected": future_dates,
        "undated_seen": undated,
    })
    print(
        f"Listing validation: {len(valid)} accepted; {rejected} rejected; "
        f"{duplicates} duplicates removed; {broken_links} broken application links removed; "
        f"{future_dates} implausible future dates rejected; {undated} without a usable posting date."
    )
    print("Date accuracy: Greenhouse uses first_published only; other ATS sources use their published/created date fields. Listings without a reliable date are excluded.")
    print("Application-link audit: " + ("ran during the daily 07:00 UTC window; only definitive HTTP 404/410 responses are removed." if run_link_audit else "skipped outside the daily 07:00 UTC window to avoid repeatedly probing employer sites."))
    return valid



RETENTION_DAYS = 14

def retention_cutoff():
    return datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)

def filter_recent_jobs(jobs):
    cutoff = retention_cutoff()
    recent = []
    removed_old = 0
    removed_undated = 0

    for job in jobs:
        normalized = normalize_posted_at(job.get("posted_at"))
        if not normalized:
            removed_undated += 1
            continue
        posted = datetime.fromisoformat(normalized)
        if posted < cutoff:
            removed_old += 1
            continue
        job["posted_at"] = normalized
        recent.append(job)

    QUALITY_COUNTS["old_removed"] = removed_old
    QUALITY_COUNTS["undated_removed"] = removed_undated
    print(
        f"Rolling {RETENTION_DAYS}-day retention: keeping {len(recent)} jobs; "
        f"removing {removed_old} jobs older than {RETENTION_DAYS} days and {removed_undated} undated jobs."
    )
    return recent


def sync_google_sheet(jobs):
    endpoint = os.environ.get("GOOGLE_APPS_SCRIPT_URL")
    token = os.environ.get("DAILYTECH_SECRET")
    if not endpoint or not token:
        print("Google Sheets sync skipped: required GitHub secrets are not configured.")
        return
    body = json.dumps({"token": token, "jobs": jobs}).encode("utf-8")
    request = urllib.request.Request(
        endpoint,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST"
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            result = json.loads(response.read().decode("utf-8"))
            print(f"Google Sheets sync: {result}")
            if not result.get("success"):
                raise RuntimeError(f"Google Sheets rejected sync: {result}")
    except Exception as exc:
        print(f"Google Sheets sync failed: {exc}")
        raise


def sync_supabase(jobs):
    project_url = os.environ.get("SUPABASE_URL", "https://ighvzjmpqrmbbhhgdlma.supabase.co").rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY")
    if not secret_key:
        raise RuntimeError("SUPABASE_SECRET_KEY is not configured in GitHub Actions.")
    endpoint = f"{project_url}/rest/v1/jobs?on_conflict=application_url"
    headers = {
        "apikey": secret_key,
        "Authorization": f"Bearer {secret_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates"
    }
    rows = []
    for job in jobs:
        row = {key: job.get(key) for key in (
            "application_url", "company_name", "job_title", "location_country",
            "work_mode", "job_description", "source_name", "posted_at",
            "experience_level", "sponsorship_status", "work_authorization"
        )}
        row["updated_at"] = datetime.now(timezone.utc).isoformat()
        rows.append(row)
    for start in range(0, len(rows), 500):
        body = json.dumps(rows[start:start + 500]).encode("utf-8")
        request = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                print(f"Supabase jobs sync: HTTP {response.status}; rows {start + 1}-{min(start + 500, len(rows))}")
        except Exception as exc:
            print(f"Supabase jobs sync failed: {exc}")
            raise



def prune_supabase_jobs():
    project_url = os.environ.get("SUPABASE_URL", "https://ighvzjmpqrmbbhhgdlma.supabase.co").rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY")
    if not secret_key:
        raise RuntimeError("SUPABASE_SECRET_KEY is not configured in GitHub Actions.")

    cutoff = retention_cutoff().isoformat()
    headers = {
        "apikey": secret_key,
        "Authorization": f"Bearer {secret_key}",
        "Prefer": "return=minimal"
    }

    for filter_value, label in ((f"lt.{cutoff}", f"posted more than {RETENTION_DAYS} days ago"), ("is.null", "without a posting date")):
        endpoint = f"{project_url}/rest/v1/jobs?posted_at={quote(filter_value, safe='.')}"
        request = urllib.request.Request(endpoint, headers=headers, method="DELETE")
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                print(f"Supabase retention cleanup ({label}): HTTP {response.status}")
        except Exception as exc:
            print(f"Supabase retention cleanup failed ({label}): {exc}")
            raise



def _supabase_headers(secret_key, prefer=None):
    headers = {
        "apikey": secret_key,
        "Authorization": f"Bearer {secret_key}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    return headers


def fetch_existing_job_rows(jobs):
    """Read current rows for this batch so inserts and meaningful updates are counted accurately."""
    project_url = os.environ.get("SUPABASE_URL", "https://ighvzjmpqrmbbhhgdlma.supabase.co").rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY")
    if not secret_key:
        raise RuntimeError("SUPABASE_SECRET_KEY is not configured in GitHub Actions.")
    fields = (
        "application_url", "company_name", "job_title", "location_country",
        "work_mode", "job_description", "source_name", "posted_at",
        "experience_level", "sponsorship_status", "work_authorization"
    )
    existing = {}
    urls = list(dict.fromkeys(str(job.get("application_url") or "") for job in jobs if job.get("application_url")))
    for start in range(0, len(urls), 100):
        batch = urls[start:start + 100]
        filter_value = "in.(" + ",".join(json.dumps(url) for url in batch) + ")"
        endpoint = (
            f"{project_url}/rest/v1/jobs?select={','.join(fields)}"
            f"&application_url={quote(filter_value, safe='(),.\\"')}"
        )
        request = urllib.request.Request(endpoint, headers=_supabase_headers(secret_key), method="GET")
        with urllib.request.urlopen(request, timeout=60) as response:
            rows = json.loads(response.read().decode("utf-8"))
        for row in rows if isinstance(rows, list) else []:
            existing[row.get("application_url")] = row
    return existing


def count_supabase_rows(extra_filter=""):
    project_url = os.environ.get("SUPABASE_URL", "https://ighvzjmpqrmbbhhgdlma.supabase.co").rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY")
    if not secret_key:
        raise RuntimeError("SUPABASE_SECRET_KEY is not configured in GitHub Actions.")
    endpoint = f"{project_url}/rest/v1/jobs?select=application_url"
    if extra_filter:
        endpoint += "&" + extra_filter
    request = urllib.request.Request(
        endpoint,
        headers={**_supabase_headers(secret_key, "count=exact"), "Range": "0-0"},
        method="GET"
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        content_range = response.headers.get("Content-Range", "")
        body = response.read().decode("utf-8")
    if "/" in content_range:
        try:
            return int(content_range.rsplit("/", 1)[1])
        except ValueError:
            pass
    try:
        return len(json.loads(body))
    except (TypeError, ValueError):
        return 0


def write_job_quality_metrics(jobs, existing_rows, raw_collected, old_rows_before_prune, undated_rows_before_prune, active_total):
    """Persist per-run delivery deltas and per-board health; missing monitor tables never block job delivery."""
    project_url = os.environ.get("SUPABASE_URL", "https://ighvzjmpqrmbbhhgdlma.supabase.co").rstrip("/")
    secret_key = os.environ.get("SUPABASE_SECRET_KEY")
    if not secret_key:
        print("Job quality monitor: skipped — SUPABASE_SECRET_KEY is not configured.")
        return

    fields = (
        "company_name", "job_title", "location_country", "work_mode",
        "job_description", "source_name", "posted_at", "experience_level",
        "sponsorship_status", "work_authorization"
    )
    new_count = 0
    updated_count = 0
    unchanged_count = 0
    for job in jobs:
        previous = existing_rows.get(job.get("application_url"))
        if previous is None:
            new_count += 1
        elif any((previous.get(field) or None) != (job.get(field) or None) for field in fields):
            updated_count += 1
        else:
            unchanged_count += 1

    successful = [item for item in BOARD_REPORT if item.get("status") == "success"]
    failed = [item for item in BOARD_REPORT if item.get("status") == "failed"]
    skipped = [item for item in BOARD_REPORT if item.get("status") == "skipped"]
    empty = [item for item in successful if int(item.get("jobs") or 0) == 0]
    healthy = [item for item in successful if int(item.get("jobs") or 0) > 0]
    run_status = "failed" if not successful else ("partial" if failed else "success")
    run_number = os.environ.get("GITHUB_RUN_NUMBER")
    run_record = {
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "status": run_status,
        "source_total": len(BOARD_REPORT),
        "source_healthy": len(healthy),
        "source_empty": len(empty),
        "source_failed": len(failed),
        "jobs_collected": raw_collected,
        "jobs_accepted": len(jobs),
        "duplicates_removed": int(QUALITY_COUNTS.get("duplicates_removed", 0)),
        "invalid_removed": int(QUALITY_COUNTS.get("invalid_removed", 0)),
        "undated_removed": int(QUALITY_COUNTS.get("undated_removed", 0)),
        "old_removed": int(old_rows_before_prune),
        "notes": json.dumps({
            "new_jobs": new_count,
            "updated_jobs": updated_count,
            "unchanged_jobs": unchanged_count,
            "broken_links_removed": int(QUALITY_COUNTS.get("broken_links_removed", 0)),
            "future_dates_rejected": int(QUALITY_COUNTS.get("future_dates_rejected", 0)),
            "undated_seen": int(QUALITY_COUNTS.get("undated_seen", 0)),
            "undated_rows_removed": int(undated_rows_before_prune),
            "source_skipped": len(skipped),
            "source_jobs_reported": sum(int(item.get("jobs") or 0) for item in BOARD_REPORT),
            "active_jobs_after_sync": active_total,
            "github_run_number": int(run_number) if run_number and run_number.isdigit() else None,
        }, separators=(",", ":"))
    }
    # The migration adds typed columns for these metrics. Notes retains a compatible
    # JSON snapshot so monitoring remains useful while older schemas are upgraded.
    run_record.update({
        "new_jobs": new_count,
        "updated_jobs": updated_count,
        "unchanged_jobs": unchanged_count,
        "broken_links_removed": int(QUALITY_COUNTS.get("broken_links_removed", 0)),
        "future_dates_rejected": int(QUALITY_COUNTS.get("future_dates_rejected", 0)),
        "source_skipped": len(skipped),
        "source_jobs_reported": sum(int(item.get("jobs") or 0) for item in BOARD_REPORT),
        "active_jobs_after_sync": active_total,
        "run_number": int(run_number) if run_number and run_number.isdigit() else None,
    })
    try:
        source_rows_by_key = {}
        for item in BOARD_REPORT:
            source_status = item.get("status")
            health_status = "error" if source_status == "failed" else (
                "unknown" if source_status == "skipped" else (
                    "empty" if int(item.get("jobs") or 0) == 0 else "healthy"
                )
            )
            source_key = f"{item.get('source', 'unknown')}:{item.get('board', 'default')}"
            source_rows_by_key[source_key] = {
                "source_key": source_key,
                "source_name": str(item.get("source") or "Unknown"),
                "company_name": str(item.get("board") or "Public feed"),
                "status": health_status,
                "checked_at": datetime.now(timezone.utc).isoformat(),
                "jobs_found": int(item.get("jobs") or 0),
                "error_message": str(item.get("error"))[:1000] if item.get("error") else None,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        source_rows = list(source_rows_by_key.values())
        for start in range(0, len(source_rows), 200):
            body = json.dumps(source_rows[start:start + 200]).encode("utf-8")
            request = urllib.request.Request(
                f"{project_url}/rest/v1/job_source_health?on_conflict=source_key",
                data=body,
                headers=_supabase_headers(secret_key, "resolution=merge-duplicates,return=minimal"),
                method="POST"
            )
            with urllib.request.urlopen(request, timeout=60) as response:
                print(f"Job source health sync: HTTP {response.status}; rows {start + 1}-{min(start + 200, len(source_rows))}")
        request = urllib.request.Request(
            f"{project_url}/rest/v1/job_quality_runs",
            data=json.dumps(run_record).encode("utf-8"),
            headers=_supabase_headers(secret_key, "return=minimal"),
            method="POST"
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            print(
                f"Job delivery accuracy: {new_count} new; {updated_count} updated; "
                f"{unchanged_count} unchanged; {int(QUALITY_COUNTS.get('duplicates_removed', 0))} duplicates; "
                f"{int(QUALITY_COUNTS.get('invalid_removed', 0))} rejected; "
                f"{old_rows_before_prune} expired and {undated_rows_before_prune} undated rows removed; "
                f"{active_total} active jobs remain. Monitor sync HTTP {response.status}."
            )
    except Exception as exc:
        print(f"Job quality monitor warning: metrics could not be saved ({exc}). Job delivery itself remains successful.")

def main():
    collected = []
    for board in GREENHOUSE_BOARDS:
        collected.extend(greenhouse_jobs(board))
    for board in LEVER_BOARDS:
        collected.extend(lever_company_jobs(board))
    for board, company_name in WORKABLE_BOARDS.items():
        collected.extend(workable_jobs(board, company_name))
    for board, company_name in SMARTRECRUITERS_BOARDS.items():
        collected.extend(smartrecruiters_jobs(board, company_name))
    for board, company_name in BAMBOOHR_BOARDS.items():
        bamboohr_source_health(board, company_name)
    for board, company_name in ASHBY_BOARDS.items():
        collected.extend(ashby_jobs(board, company_name))

    # Add multi-employer job-board feeds alongside direct employer ATS feeds.
    collected.extend(usajobs_jobs())
    collected.extend(yubhub_jobs())
    collected.extend(striderecruit_jobs())
    collected.extend(remote_first_jobs())
    collected.extend(remoteok_jobs())
    collected.extend(jobicy_jobs())
    collected.extend(himalayas_jobs())
    collected.extend(jobs_every_hour_jobs())

    # Scan a rotating slice of the 31,000+ employer-board directory each run.
    collected.extend(collect_directory_batch())

    raw_collected = len(collected)
    jobs = validate_collected_jobs(collected)
    jobs = filter_recent_jobs(jobs)
    jobs = sorted(jobs, key=lambda x: x.get("posted_at") or "", reverse=True)
    print(f"Collected {len(jobs)} US software job listings.")
    successful = [item for item in BOARD_REPORT if item["status"] == "success"]
    failed = [item for item in BOARD_REPORT if item["status"] == "failed"]
    print("\n========== COMPANY SOURCE HEALTH ==========")
    print(f"Configured boards checked: {len(BOARD_REPORT)}")
    print(f"Responded successfully: {len(successful)}")
    print(f"Failed to respond: {len(failed)}")
    print(f"Matching jobs collected from successful boards: {sum(item['jobs'] for item in successful)}")
    for item in failed:
        print(f"FAILED SOURCE: {item['source']} / {item['board']} — {item['error']}")
    print("========== END SOURCE HEALTH ==========\n")
    # Compare with the current database before the upsert so the monitor can distinguish
    # genuinely new vacancies from existing listings whose details changed.
    existing_rows = fetch_existing_job_rows(jobs)
    cutoff_filter = "posted_at=lt." + quote(retention_cutoff().isoformat(), safe=":.+-")
    null_filter = "posted_at=is.null"
    old_rows_before_prune = count_supabase_rows(cutoff_filter)
    undated_rows_before_prune = count_supabase_rows(null_filter)

    # Google Sheets is now updated manually by the administrator's selected-job export.
    sync_supabase(jobs)
    prune_supabase_jobs()
    active_total = count_supabase_rows()
    write_job_quality_metrics(
        jobs, existing_rows, raw_collected,
        old_rows_before_prune, undated_rows_before_prune, active_total
    )
    if not jobs:
        print("No matching vacancies found in the configured boards. Feed remains empty; no sample jobs are fabricated.")

if __name__ == "__main__":
    main()
