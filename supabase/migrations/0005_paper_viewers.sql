-- Baby VC Deal Room, part 5: paper games and viewers, additional terms and the judges' bonus.
-- Run after 0004_accounts.sql.
--
-- Paper games (games.settings.paper, the default): squads negotiate at the table and sign the signing sheet.
-- Their phones join with the game code only, as «viewers»: they see the Journey, Learn and the leaderboard,
-- never offers, votes, cards or envelopes, and other tables' results only once the round is over.

-- ---------- viewers ----------
alter table members drop constraint if exists members_role_check;
alter table members add constraint members_role_check check (role in ('admin', 'facilitator', 'player', 'viewer'));

-- Joins a game with its code alone, as a viewer. Whoever is already in the game keeps their role.
-- Errors are returned, not raised, so a wrong code stays logged (same per-device limit as join_game).
create or replace function watch_game(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g games; me members;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if (select count(*) from join_attempts where user_id = auth.uid() and not ok and at > now() - interval '10 minutes') >= 8 then
    return jsonb_build_object('error', 'TOO_MANY_ATTEMPTS');
  end if;
  select * into g from games where code = upper(trim(p_code));
  if g.id is null then
    insert into join_attempts (game_id, user_id, ok) values (null, auth.uid(), false);
    return jsonb_build_object('error', 'GAME_NOT_FOUND');
  end if;
  select * into me from members where game_id = g.id and user_id = auth.uid();
  if me.user_id is not null then
    return jsonb_build_object('game_id', g.id, 'role', me.role, 'team_id', me.team_id);
  end if;
  -- A viewer reads only what the whole room will see at the debrief: no join lock needed, but a ceiling on devices.
  if (select count(*) from members where game_id = g.id and role = 'viewer') >= 200 then
    return jsonb_build_object('error', 'ROOM_FULL');
  end if;
  insert into members (game_id, user_id, role, name) values (g.id, auth.uid(), 'viewer', left(coalesce(p_name, ''), 40));
  insert into join_attempts (game_id, user_id, ok) values (g.id, auth.uid(), true);
  return jsonb_build_object('game_id', g.id, 'role', 'viewer', 'team_id', null);
end $$;

-- Viewers get room-wide events only: table_no null and audience all (for example «a table signed»), never envelopes.
drop policy if exists events_read on events;
create policy events_read on events for select using (
  bvc_role(game_id) = 'admin'
  or (bvc_role(game_id) = 'facilitator' and (table_no is null or bvc_can_table(game_id, table_no)))
  or (bvc_role(game_id) = 'player' and (
    (audience = 'all' or audience = (bvc_team(game_id)).role)
    and (table_no is null or table_no = (bvc_team(game_id)).table_no)))
  or (bvc_role(game_id) = 'viewer' and audience = 'all' and table_no is null and kind <> 'envelope'));

-- Viewers learn each round's sweet spot once the round is over, like players: the Journey needs it for unsigned rounds.
create or replace function my_cards(p_game uuid) returns setof scenario_secrets language plpgsql stable security definer set search_path = public as $$
declare g games; me teams; staff boolean;
begin
  select * into g from games where id = p_game;
  staff := bvc_is_staff(p_game);
  if staff then return query select * from scenario_secrets where round <= g.n_rounds order by round, kind; return; end if;
  if bvc_role(p_game) = 'viewer' then
    return query select * from scenario_secrets where kind = 'sweet' and bvc_round_over(p_game, round) order by round, kind;
    return;
  end if;
  me := bvc_team(p_game);
  if me.id is null then return; end if;
  return query select * from scenario_secrets
    where (round <= g.round and g.phase <> 'lobby' and kind = 'card_' || me.role)
       or (kind = 'sweet' and bvc_round_over(p_game, round))
    order by round, kind;
end $$;

-- ---------- additional terms and the judges' bonus ----------
alter table offers add column if not exists extra text check (char_length(extra) <= 280);
alter table results add column if not exists extra text check (char_length(extra) <= 500);
alter table results add column if not exists bonus jsonb not null default '{}';
-- +5, 0 or -5 for each side, nothing else.
alter table results drop constraint if exists results_bonus_check;
alter table results add constraint results_bonus_check check (
  jsonb_typeof(bonus) = 'object'
  and coalesce((bonus ->> 'f')::numeric, 0) in (-5, 0, 5)
  and coalesce((bonus ->> 'i')::numeric, 0) in (-5, 0, 5));

-- Signing in the app carries the additional terms of the accepted term sheet into the result.
create or replace function accept_offer(p_offer uuid) returns void language plpgsql security definer set search_path = public as $$
declare o offers; me teams; g games;
begin
  select * into o from offers where id = p_offer for update;
  if o.id is null or o.status <> 'open' then raise exception 'OFFER_CLOSED'; end if;
  me := bvc_team(o.game_id);
  if me.id is null or me.table_no <> o.table_no or me.role = o.from_role then raise exception 'NOT_YOUR_OFFER'; end if;
  select * into g from games where id = o.game_id;
  if g.round <> o.round or g.phase not in ('negotiate','sign') then raise exception 'ROUND_CLOSED'; end if;
  if exists (select 1 from results where game_id = o.game_id and table_no = o.table_no and round = o.round) then raise exception 'ALREADY_SIGNED'; end if;
  update offers set status = 'accepted' where id = o.id;
  update offers set status = 'withdrawn' where game_id = o.game_id and table_no = o.table_no and round = o.round and status = 'open';
  insert into results (game_id, table_no, round, outcome, terms, extra, status, offer_id) values (o.game_id, o.table_no, o.round, 'signed', o.terms, nullif(trim(o.extra), ''), 'signed', o.id);
  insert into events (game_id, table_no, round, kind, payload) values (o.game_id, null, o.round, 'signed', jsonb_build_object('table_no', o.table_no));   -- no terms: other tables must not see them
end $$;

-- In a paper game nobody sends offers from a phone (squads sign the signing sheet).
drop policy if exists offers_send on offers;
create policy offers_send on offers for insert with check (
  author = auth.uid()
  and (bvc_team(game_id)).table_no = table_no
  and (bvc_team(game_id)).role = from_role
  and exists (select 1 from games g where g.id = offers.game_id and g.round = offers.round and g.phase in ('negotiate','sign')
              and coalesce((g.settings ->> 'paper')::boolean, true) = false)
  and not exists (select 1 from results r where r.game_id = offers.game_id and r.table_no = offers.table_no and r.round = offers.round)
  and bvc_valid_terms(round, terms));

revoke all on function watch_game(text, text) from public, anon;
grant execute on function watch_game(text, text) to authenticated;
revoke all on function my_cards(uuid), accept_offer(uuid) from public, anon;
grant execute on function my_cards(uuid), accept_offer(uuid) to authenticated;
