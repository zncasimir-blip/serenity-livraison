-- Extension des établissements partenaires et annonces d'accueil.
-- Appliquer après 002_extend_app_roles.sql.
ALTER TABLE public.partners DROP CONSTRAINT IF EXISTS partners_role_check;
ALTER TABLE public.partners ADD CONSTRAINT partners_role_check
  CHECK (role IN ('restaurant','merchant','pharmacy','other'));

ALTER TABLE public.partner_applications DROP CONSTRAINT IF EXISTS partner_applications_requested_role_check;
ALTER TABLE public.partner_applications ADD CONSTRAINT partner_applications_requested_role_check
  CHECK (requested_role IN ('courier','restaurant','merchant','pharmacy','other'));

ALTER TABLE public.partners
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS image_url text,
  ADD COLUMN IF NOT EXISTS category text;

CREATE TABLE IF NOT EXISTS public.home_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text,
  description text,
  image_path text NOT NULL,
  image_width integer NOT NULL DEFAULT 1200,
  image_height integer NOT NULL DEFAULT 420,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > starts_at)
);

ALTER TABLE public.home_announcements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "active announcements public read" ON public.home_announcements;
CREATE POLICY "active announcements public read" ON public.home_announcements
  FOR SELECT TO anon, authenticated
  USING (active = true AND starts_at <= now() AND expires_at > now());
DROP POLICY IF EXISTS "admin manages announcements" ON public.home_announcements;
CREATE POLICY "admin manages announcements" ON public.home_announcements
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

COMMENT ON TABLE public.home_announcements IS
  'Bannières promotionnelles administrées avec date d’expiration automatique côté requête.';
