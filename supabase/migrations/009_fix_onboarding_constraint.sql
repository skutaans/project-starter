-- Fix: Ensure unique constraint exists on client_onboarding.project_id
-- This is required for the upsert operation in saveClientOnboarding

-- First, check if the table exists and has the constraint
DO $$ 
BEGIN
  -- Check if constraint already exists
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'client_onboarding_project_id_key'
    AND conrelid = 'public.client_onboarding'::regclass
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'client_onboarding_project_id_unique'
    AND conrelid = 'public.client_onboarding'::regclass
  ) THEN
    -- Add unique constraint
    ALTER TABLE public.client_onboarding
    ADD CONSTRAINT client_onboarding_project_id_key UNIQUE (project_id);
  END IF;
END $$;

-- Alternative: If the above doesn't work, try this simpler approach
-- (Uncomment if needed)
-- ALTER TABLE public.client_onboarding
-- DROP CONSTRAINT IF EXISTS client_onboarding_project_id_key;
-- ALTER TABLE public.client_onboarding
-- DROP CONSTRAINT IF EXISTS client_onboarding_project_id_unique;
-- ALTER TABLE public.client_onboarding
-- ADD CONSTRAINT client_onboarding_project_id_key UNIQUE (project_id);

