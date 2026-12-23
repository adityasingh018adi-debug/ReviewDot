-- 0020: how a business wants its customers' reviews written.
--
-- One jsonb value per organization: who writes (the customer chooses, AI only,
-- or manual only), which moods customers may pick, the default mood and length,
-- and the languages offered. The app parses it with parseWriterSettings(), which
-- falls back to safe defaults for anything missing or unknown, so the column
-- only has to hold an object.
--
-- No new grant is needed: 0019 already gives authenticated update on
-- organizations, and organizations_update (0002) limits that to org admins.
-- The scan page reads it with the service role, like the rest of the campaign.

alter table organizations
  add column if not exists review_writer jsonb not null default '{}'::jsonb;

alter table organizations
  drop constraint if exists organizations_review_writer_object;
alter table organizations
  add constraint organizations_review_writer_object
  check (jsonb_typeof(review_writer) = 'object' and pg_column_size(review_writer) < 4096);
