-- Applications ("Get my valuation") and referrals ("Refer a company") from astrisdata.com.
-- Written only by the Worker's POST /api/submit; never exposed to the public.
CREATE TABLE IF NOT EXISTS submissions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  kind          TEXT    NOT NULL CHECK (kind IN ('application', 'referral')),
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  phone         TEXT    NOT NULL,          -- as typed, with the chosen country code
  phone_country TEXT,                      -- ISO code picked in the phone box, e.g. US
  company       TEXT    NOT NULL,
  website       TEXT    NOT NULL,
  country       TEXT,                      -- application: company country
  answers       TEXT,                      -- application: fit-check answers as JSON
  fit           TEXT,                      -- application: good | soft
  relationship  TEXT,                      -- referral: their relationship to the company
  contact       TEXT,                      -- referral: decision-maker's name
  headcount     TEXT,                      -- referral: approximate headcount
  source        TEXT,                      -- JSON: utm_*, referrer, landing page
  visitor_country TEXT,                    -- Cloudflare's country for the request
  user_agent    TEXT
);
CREATE INDEX IF NOT EXISTS submissions_created_at ON submissions (created_at);
CREATE INDEX IF NOT EXISTS submissions_email ON submissions (email);
