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

-- Add unique constraint on project_id for upsert functionality
DO $$ 
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'client_onboarding_project_id_unique'
  ) THEN
    ALTER TABLE public.client_onboarding
    ADD CONSTRAINT client_onboarding_project_id_unique UNIQUE (project_id);
  END IF;
END $$;

-- Update existing columns to match new structure (keep for backward compatibility)
-- The old columns will remain but new form will use new structure

