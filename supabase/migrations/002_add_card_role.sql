-- Non-destructive migration: add card_role ('staff' | 'non_staff') to existing cards table
ALTER TABLE public.cards
  ADD COLUMN IF NOT EXISTS card_role text NOT NULL DEFAULT 'non_staff';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cards_card_role_check'
  ) THEN
    ALTER TABLE public.cards
      ADD CONSTRAINT cards_card_role_check CHECK (card_role IN ('staff', 'non_staff'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cards_role ON public.cards (card_role);
