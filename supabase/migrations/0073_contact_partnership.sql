-- Contact form: a "partnership" category for shops and affiliate networks (feed listing, cooperation).
-- The About page invites shops to write through the contact form; until now they had to pick "other".
alter table public.contact_requests drop constraint contact_requests_category_check;
alter table public.contact_requests add constraint contact_requests_category_check
  check (category in ('operator_data', 'gdpr', 'dsa_notice', 'authority', 'consumer', 'security', 'partnership', 'other'));
