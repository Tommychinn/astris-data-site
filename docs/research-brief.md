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
  "relevant_kinds": ["claims", "policy_admin", "insurance_agency", "esignature", "call_qa", "business_texting"],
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
| `relevant_kinds` | The other kinds of data this business plausibly holds, most likely first, as ids from the list below. Only these appear when the client presses "Add another kind of data" (typing still searches all of them). Leave out anything that does not fit the business, e.g. never `medical_imaging` for a claims company. 8 to 25 ids is typical. If missing, the page falls back to general kinds plus ones tagged for the pricing bracket |

## Where tools are usually found

- **Job adverts:** "experience with Salesforce / Applied Epic / Zendesk" is the best source.
- **Domain records:** the email provider shows here (Microsoft 365 or Google Workspace). Verification records often name Atlassian, HubSpot, Zoom, DocuSign, Adobe or Slack.
- **Website:** look for chat widgets (Intercom, Zendesk, Drift, HubSpot) and "powered by" footers.
- **The company's address at each tool:** <company>.zendesk.com, <company>.freshdesk.com, <company>.atlassian.net, <company>.slack.com and <company>.my.salesforce.com all mean the company uses that tool.
- **Case studies:** vendors often publish named customer stories.

## Kinds of data (ids for `relevant_kinds`)

| id | What it is |
|---|---|
| `esignature` | E-signature and agreements: Signed agreements, engagement letters, signer trails and envelope history. |
| `web_analytics` | Website and product analytics: Site visits, traffic sources, clicks, sessions and conversion events. |
| `website_cms` | Website content: Web pages, blog posts, landing pages and their edit history. |
| `scheduling` | Scheduling and bookings: Appointments, booking forms, availability, reschedules and no-shows. |
| `surveys_feedback` | Surveys and feedback: Survey answers, NPS scores, form submissions and written comments. |
| `email_marketing` | Email marketing: Campaigns, newsletters, audience lists and open and click results. |
| `design_files` | Design and creative files: Design files, mock-ups, diagrams and creative work in progress. |
| `social_media` | Social media: Scheduled posts, comments, direct messages and engagement results. |
| `screen_recordings` | Screen recordings and how-tos: Screen recordings, product demos and step-by-step how-to guides. |
| `workflow_automation` | Workflow automations: Automated workflows, triggers, checklists and their run history. |
| `bi_dashboards` | BI dashboards and data: Dashboards, reports, metric definitions and the queries behind them. |
| `time_tracking` | Time tracking and billing: Timesheets, billable hours, rates and the notes on each time entry. |
| `patient_records` | Patient records: Clinical notes, diagnoses, prescriptions, results and care plans. |
| `legal_matters` | Legal matters and cases: Matters, case notes, deadlines, court filings and client histories. |
| `tax_preparation` | Tax returns and workpapers: Tax returns, workpapers, adjustments and preparer review notes. |
| `insurance_agency` | Insurance agency management: Policies, quotes, renewals, certificates and client activity notes. |
| `online_reviews` | Online reviews and reputation: Customer reviews, star ratings, review replies and review requests. |
| `business_texting` | Customer text messages: Two-way SMS and WhatsApp conversations with customers and leads. |
| `training_lms` | Training and courses: Training courses, lessons, quizzes, scores and completion records. |
| `ad_campaigns` | Ad campaigns: Ad copy, targeting, budgets and performance results by campaign. |
| `proposals_rfp` | Proposals and bids: Proposals, quotes, RFP responses and which ones were won or lost. |
| `custom_databases` | Custom databases and apps: Bespoke tables, records and internal apps the team has built itself. |
| `webinars_events` | Webinars and events: Webinar and event registrations, attendance, polls and Q&A. |
| `compliance_risk` | Compliance and risk: Policies, controls, audits, risk registers and compliance evidence. |
| `identity_checks` | Client identity checks: ID checks, KYC and anti-money-laundering screening results. |
| `contracts_clm` | Contract management: Contracts, clause libraries, redlines, approvals and renewal dates. |
| `it_helpdesk` | IT tickets and devices: Internal IT requests, fixes, device inventory and access changes. |
| `psa_resourcing` | Resource planning and utilisation: Staff allocations, capacity, utilisation, budgets and project margins. |
| `digital_assets` | Brand and media library: Approved images, videos, logos and brand files with captions and tags. |
| `accounting_workflow` | Accounting firm workflow: Client jobs, deadlines, document requests and client portal messages. |
| `patient_engagement` | Patient intake and messages: Intake forms, patient questions, reminders and portal messages. |
| `medical_billing` | Medical billing and coding: Insurance claims, billing codes, denials, appeals and payments. |
| `contact_centre_routing` | Contact centre routing: IVR menus, queues, call dispositions, wait and handle times. |
| `call_qa` | Call quality scoring: QA scorecards, agent evaluations, coaching notes and call analytics. |
| `workforce_mgmt` | Workforce management: Agent schedules, forecasts, adherence, shrinkage and staffing levels. |
| `chatbots` | Chatbots and virtual agents: Bot conversations, flows, intents and hand-offs to human staff. |
| `financial_planning` | Financial plans: Client financial plans, goals, projections and advice rationale. |
| `portfolio_mgmt` | Portfolios and investments: Holdings, trades, performance reports and rebalancing history. |
| `loan_origination` | Loan applications: Loan applications, underwriting decisions, conditions and credit memos. |
| `claims` | Claims management: Claims, adjuster notes, estimates, reserves and settlement history. |
| `audit_workpapers` | Audit files and workpapers: Audit workpapers, testing, findings, sign-offs and review notes. |
| `policy_admin` | Policy administration: Policy records, underwriting submissions, rating and endorsements. |
| `ediscovery` | E-discovery and litigation review: Documents reviewed in litigation with relevance and privilege tags. |
| `document_automation` | Document automation: Templates, clause logic and auto-drafted letters, forms and filings. |
| `clinical_dictation` | Clinical dictation and scribes: Dictated and AI-scribed visit notes, often with visit transcripts. |
| `incidents_monitoring` | Incidents and monitoring: Error logs, alerts, on-call incidents and post-incident reviews. |
| `user_research` | User research: Interview notes, usability tests, recordings and tagged insights. |
| `translation` | Translations and terminology: Translation memories, glossaries, source texts and their translations. |
| `medical_imaging` | Medical imaging: X-rays, scans and other images with the radiology reports on them. |
| `field_service` | Field service jobs: Work orders, technician notes, site photos, quotes and job outcomes. |
