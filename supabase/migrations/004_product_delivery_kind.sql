-- Ajoute les achats de produits (commerce et pharmacie) au type de commande.
-- Appliquer après 001, 002 et 003.
ALTER TYPE public.delivery_kind ADD VALUE IF NOT EXISTS 'product';
