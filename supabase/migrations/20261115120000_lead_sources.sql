-- Lead sources (Figma "Nov 15 · Lead sources (Earning AI)"): two new built-in lead data
-- providers, Instantly and HeyReach. MCP connections need no new columns: the MCP server URL is
-- base_url, the lead-search tool is default_model ("mcp:<tool>") and a non-default auth header is
-- kept inside the encrypted key (src/lib/integrations/connection.ts).
--
-- APPLIED to production (wfphkmtwsaggglhzqvgq) on 2026-11-15. Before that, saving Instantly / HeyReach as built-ins failed the check below
-- (custom APIs and MCP servers work without it).

alter table public.integrations drop constraint if exists integrations_provider_check;
alter table public.integrations add constraint integrations_provider_check check (provider in (
  'openrouter', 'openai', 'anthropic', 'gemini', 'exa', 'apollo', 'instantly', 'heyreach',
  'salesrobot', 'composio', 'resend', 'custom'));

alter table public.usage_events drop constraint if exists usage_events_provider_check;
alter table public.usage_events add constraint usage_events_provider_check check (provider in (
  'openrouter', 'openai', 'anthropic', 'gemini', 'exa', 'apollo', 'instantly', 'heyreach',
  'salesrobot', 'composio', 'resend', 'custom'));

alter table public.spend_unit_prices drop constraint if exists spend_unit_prices_price_key_check;
alter table public.spend_unit_prices add constraint spend_unit_prices_price_key_check check (
  price_key ~ '^(exa|salesrobot|composio|apollo|instantly|heyreach|resend|custom|custom:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$');
