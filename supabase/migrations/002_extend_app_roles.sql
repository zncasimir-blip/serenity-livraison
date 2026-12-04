-- À exécuter séparément après 001_serenity_schema.sql.
-- Les valeurs enum ajoutées doivent être validées/commitées avant les contraintes de 003.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'pharmacy';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'other';
