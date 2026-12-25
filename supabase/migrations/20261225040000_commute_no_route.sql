-- commute_cache: allow "no route found" to be cached too.
-- minutes/meters NULL = we asked, and there is no way to get there by that mode
-- (e.g. no transit line). Caching the "no" stops us paying to ask again on every search.
alter table public.commute_cache alter column minutes drop not null;
alter table public.commute_cache alter column meters  drop not null;

-- Both or neither: a half-filled row would be a bug.
alter table public.commute_cache add constraint commute_cache_route_complete
  check ((minutes is null) = (meters is null));

notify pgrst, 'reload schema';
