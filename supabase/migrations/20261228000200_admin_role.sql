-- An admin role, so that account can be sent to its own page. No policy names it, so it can
-- read only what any signed-in user can: its own profile and the harbours.

alter type public.app_role add value if not exists 'admin';
