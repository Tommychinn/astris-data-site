# Astris Data — company research brief for personal estimate pages

Give this whole file to the research AI. For each company, it researches the company and returns **one JSON object** in the format below, with nothing before or after it. Astris turns that object into the company's private estimate page and sends back the link and password.

## Rules

1. Use public information only: the company website, LinkedIn, job adverts and careers pages, press releases, review sites, Companies House or state registries, and the company's public domain records (email provider and verification records).
2. Never guess silently. If a fact can't be found, use `null`. The page assumes sensible defaults for anything missing.
3. List a tool only when there is evidence the company uses it, and give the evidence link. Leave guesses out: the page fills every empty category with a likely tool on its own.
4. Keep the facts short and factual. The company reads them. Never write anything unflattering or speculative about them.
5. Brands don't change the price. It's about having the kind of data, so one solid piece of evidence per category is worth more than a long list.

## Format

```json
{
  "company": {
    "name": "Harbourline Insurance Brokers",
    "website": "harbourline.com",
    "description": "Commercial insurance broker",
    "location": "Charlotte, NC, United States",
    "industry": "insurance",
    "industry_label": "Commercial insurance brokerage",
    "team_region": "us",
    "staff": 140,
    "staff_source": "https://www.linkedin.com/company/...",
    "founded_year": 2013,
    "logo_url": null
  },
  "facts": {
    "team": "About 140 staff, mostly account handlers and claims",
    "customers": "Mid-sized US businesses, commercial lines",
    "why_buyers_care": "Years of policy, claims and client conversations"
  },
  "tools": [
    { "category": "crm", "name": "Applied Epic", "evidence": "job advert", "url": "https://..." },
    { "category": "chat", "name": "Microsoft Teams", "evidence": "job advert", "url": "https://..." },
    { "category": "email", "name": "Microsoft 365", "evidence": "domain records", "url": null }
  ],
  "categories_absent": [
    { "category": "code", "reason": "No engineering roles and no software product" }
  ],
  "contact": { "name": "Jane Doe", "role": "COO" }
}
```

## Field rules

| Field | Rule |
|---|---|
| `industry` | Exactly one of: `law`, `healthcare`, `insurance`, `financial services`, `accounting`, `contact centre`, `software`, `agency`, `other`. Our pricing bracket only; the client never sees it |
| `industry_label` | The industry as the company describes itself, in its own words from its website or LinkedIn, 2–6 words, e.g. "Translation and interpreting services", "Public insurance adjusting". This is what the client sees. If missing, the client sees the bracket name |
| `team_region` | Where most staff work: `us`, `ca_uk_eu_au` (Canada, UK, EU or Australia), or `elsewhere` |
| `staff` | Best single number of employees (LinkedIn headcount is fine). `null` if unknown |
| `founded_year` | Four-digit year. Years of records = this year minus founded year, capped at 20 |
| `logo_url` | Optional. A direct https link to the company's logo image (PNG, JPG, WEBP or SVG), ideally square on a light or solid background. Leave null and the site finds the logo on the company's website itself |
| `facts` | Each one 12 words or fewer, plain English |
| `tools[].category` | One of: `support` (help desk and tickets), `proj` (project and task tracking), `chat` (team chat), `docs` (documents and wiki), `crm` (CRM, client records, practice or agency management systems), `fin` (finance and accounting), `code` (code and engineering), `calls` (call and meeting recordings, phone systems), `email`, `hr` (HR, payroll, recruiting) |
| `tools[].evidence` | Short label: `job advert`, `careers page`, `website`, `LinkedIn`, `domain records`, `case study`, `press release`, `review site` |
| `tools[].url` | Link to the evidence, or `null` for domain records |
| `categories_absent` | Only when there is strong evidence the company has none of this kind (e.g. no software at all). These categories start switched off |
| `contact` | Optional: who the estimate is for. Shown as "Prepared for" |

## Where tools are usually found

- **Job adverts:** "experience with Salesforce / Applied Epic / Zendesk" is the best source.
- **Domain records:** the email provider shows here (Microsoft 365 or Google Workspace). Verification records often name Atlassian, HubSpot, Zoom, DocuSign, Adobe or Slack.
- **Website:** look for chat widgets (Intercom, Zendesk, Drift, HubSpot) and "powered by" footers.
- **The company's address at each tool:** <company>.zendesk.com, <company>.freshdesk.com, <company>.atlassian.net, <company>.slack.com and <company>.my.salesforce.com all mean the company uses that tool.
- **Case studies:** vendors often publish named customer stories.
