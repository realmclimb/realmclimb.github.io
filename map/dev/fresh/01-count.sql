-- 只讀，未安裝的選用表回傳空值。
with targets(rel) as (
 values ('public.players'),('public.names'),('public.serials'),
 ('public.hidden_rewards'),('public.hidden_rolls'),('public.hidden_letters'),
 ('public.hidden_chars'),('public.hidden_guest_rolls'),('public.hidden_slots'),
 ('public.direct_messages'),('public.friendships'),('public.social_blocks'),
 ('public.social_limits'),('public.social_profiles'),('public.character_names'),('auth.identities'),('auth.users')
)
select rel,case when to_regclass(rel) is not null then
 (xpath('/row/n/text()',query_to_xml(format('select count(*) n from %s',rel),false,true,'')))[1]::text::bigint end as rows
from targets order by rel;
