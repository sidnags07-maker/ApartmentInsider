-- Extra RentCast details that help people reach the ORIGINAL listing:
-- the MLS listing number (very precise for a web search), the agent's own website
-- (often their profile page) and the brokerage name for "Listed by ... · ...".
-- Only adds empty columns; existing rows fill in on their next sync.
alter table public.listings
  add column if not exists mls_number text,
  add column if not exists mls_name text,
  add column if not exists agent_website text,
  add column if not exists office_name text;

notify pgrst, 'reload schema';
