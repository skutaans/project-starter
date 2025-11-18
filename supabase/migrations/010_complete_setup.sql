-- Complete Database Setup for Client Onboarding Form
-- Run this file if you want to set up everything at once
-- This combines migrations 003, 007, 008, and 009

-- ============================================
-- PART 1: Enhanced Features (003)
-- ============================================

-- Add new fields to projects table
ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS client_email TEXT,
ADD COLUMN IF NOT EXISTS project_status TEXT DEFAULT 'draft' CHECK (project_status IN ('draft', 'active', 'completed', 'on_hold')),
ADD COLUMN IF NOT EXISTS payment_terms TEXT,
ADD COLUMN IF NOT EXISTS tool_costs_budget NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS outsourcing_budget NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS current_phase TEXT,
ADD COLUMN IF NOT EXISTS hours_used NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS deposit_received NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS milestone_payments NUMERIC DEFAULT 0,
ADD COLUMN IF NOT EXISTS final_payment NUMERIC DEFAULT 0;

-- Create client onboarding table (if it doesn't exist)
CREATE TABLE IF NOT EXISTS public.client_onboarding (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  company_name TEXT,
  contact_name TEXT,
  contact_email TEXT,
  brand_guidelines_url TEXT,
  preferred_communication TEXT,
  key_stakeholders TEXT,
  content_readiness_status TEXT,
  domain_access_details TEXT,
  hosting_access_details TEXT,
  existing_website_url TEXT,
  goals_metrics TEXT,
  feedback_process TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PART 2: Client Onboarding Form Columns (007)
-- ============================================

-- Add new columns to client_onboarding table for the multi-step form
ALTER TABLE public.client_onboarding
  -- Step 1: Basic Info
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT,
  ADD COLUMN IF NOT EXISTS current_website_url TEXT,
  
  -- Step 2: Project Type & Services
  ADD COLUMN IF NOT EXISTS services_interested JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS website_type TEXT,
  ADD COLUMN IF NOT EXISTS needs_branding BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS needs_migration BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS migration_from_platform TEXT,
  ADD COLUMN IF NOT EXISTS other_services TEXT,
  
  -- Step 3: Business Details
  ADD COLUMN IF NOT EXISTS business_description TEXT,
  ADD COLUMN IF NOT EXISTS main_goals TEXT,
  ADD COLUMN IF NOT EXISTS what_makes_stand_out TEXT,
  ADD COLUMN IF NOT EXISTS target_customer TEXT,
  
  -- Step 4: Budget, Timeline & Readiness
  ADD COLUMN IF NOT EXISTS expected_budget TEXT,
  ADD COLUMN IF NOT EXISTS needs_help_with JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS ideal_launch_date DATE,
  
  -- Step 5: Creative Direction
  ADD COLUMN IF NOT EXISTS style_words TEXT,
  ADD COLUMN IF NOT EXISTS has_brand_assets TEXT,
  ADD COLUMN IF NOT EXISTS brand_assets_link TEXT,
  ADD COLUMN IF NOT EXISTS has_website_copy TEXT,
  ADD COLUMN IF NOT EXISTS website_copy_link TEXT,
  ADD COLUMN IF NOT EXISTS inspiration_websites JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS pinterest_moodboard_url TEXT,
  
  -- Step 6: Website Structure
  ADD COLUMN IF NOT EXISTS needed_pages JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS has_sitemap BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS sitemap_url TEXT,
  ADD COLUMN IF NOT EXISTS blog_categories TEXT,
  ADD COLUMN IF NOT EXISTS needs_multi_language BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS property_categories TEXT,
  ADD COLUMN IF NOT EXISTS other_pages TEXT,
  
  -- Step 7: Final Details
  ADD COLUMN IF NOT EXISTS preferred_languages JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS additional_notes TEXT;

-- ============================================
-- PART 3: Public Onboarding Fields (008)
-- ============================================

-- Add fields for public onboarding form access
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS onboarding_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS client_portal_enabled BOOLEAN DEFAULT false;

-- Create index for fast token lookup
CREATE INDEX IF NOT EXISTS idx_projects_onboarding_token ON public.projects(onboarding_token) WHERE onboarding_token IS NOT NULL;

-- ============================================
-- PART 4: Fix Unique Constraint (009)
-- ============================================

-- Ensure unique constraint exists on client_onboarding.project_id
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

-- ============================================
-- RLS POLICIES (if needed - skip if already exist)
-- ============================================

-- Note: These policies may already exist. If you get errors, you can skip this section
-- or run: DROP POLICY IF EXISTS "policy_name" ON table_name; before each CREATE POLICY

-- Enable RLS (idempotent)
ALTER TABLE public.client_onboarding ENABLE ROW LEVEL SECURITY;

-- Client onboarding policies (drop first if they exist)
DO $$ 
BEGIN
  -- Drop existing policies if they exist
  DROP POLICY IF EXISTS "Admins can manage all onboarding" ON public.client_onboarding;
  DROP POLICY IF EXISTS "Users can view onboarding for assigned or created projects" ON public.client_onboarding;
  
  -- Create policies
  CREATE POLICY "Admins can manage all onboarding"
    ON public.client_onboarding FOR ALL
    USING (public.is_admin());

  CREATE POLICY "Users can view onboarding for assigned or created projects"
    ON public.client_onboarding FOR SELECT
    USING (
      EXISTS (
        SELECT 1 FROM public.project_assignments pa
        WHERE pa.project_id = client_onboarding.project_id AND pa.user_id = auth.uid()
      )
      OR
      EXISTS (
        SELECT 1 FROM public.projects p
        WHERE p.id = client_onboarding.project_id AND p.created_by = auth.uid()
      )
    );
EXCEPTION
  WHEN duplicate_object THEN
    RAISE NOTICE 'Policies already exist, skipping...';
END $$;

-- ============================================
-- VERIFICATION
-- ============================================

-- Uncomment the following to verify the setup:
-- SELECT 'Setup complete! Check the results below:' as status;

-- Check client_onboarding columns
-- SELECT column_name, data_type 
-- FROM information_schema.columns 
-- WHERE table_name = 'client_onboarding' 
-- ORDER BY ordinal_position;

-- Check projects onboarding columns
-- SELECT column_name, data_type 
-- FROM information_schema.columns 
-- WHERE table_name = 'projects' 
-- AND column_name IN ('onboarding_token', 'onboarding_completed_at', 'started_at', 'client_portal_enabled', 'project_status');

-- Check unique constraint
-- SELECT conname, contype 
-- FROM pg_constraint 
-- WHERE conrelid = 'public.client_onboarding'::regclass 
-- AND contype = 'u';

