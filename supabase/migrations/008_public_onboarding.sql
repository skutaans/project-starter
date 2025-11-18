-- Add fields for public onboarding form access
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS onboarding_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS client_portal_enabled BOOLEAN DEFAULT false;

-- Create index for fast token lookup
CREATE INDEX IF NOT EXISTS idx_projects_onboarding_token ON public.projects(onboarding_token) WHERE onboarding_token IS NOT NULL;

-- Update project_status default to 'draft' for new projects from onboarding
-- (This is already set in 003_enhanced_features.sql, but ensuring it's correct)

