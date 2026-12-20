-- Endesha kwenye Supabase ya ZAMANI (SQL Editor) BAADA ya kupakua CSV ya "entries".
-- Inafunga data ya zamani isisomwe wala kufutwa na watu wasio na ruhusa. Haifuti data.
drop policy if exists "entries_read"   on public.entries;
drop policy if exists "entries_insert" on public.entries;
drop policy if exists "entries_update" on public.entries;
drop policy if exists "entries_delete" on public.entries;
