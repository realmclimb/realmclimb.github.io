begin;
drop function public.name_check(text,text[]), public.name_claim(text,text[]), public.name_free(text[],uuid), public.name_owned(text,uuid), public.name_reason(text), public.name_key(text);
drop table public.character_names, public.reserved_names;
commit;
