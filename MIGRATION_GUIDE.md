# Database Migration Guide

## Overview
This guide will help you set up the database schema for the client onboarding form and public form access.

## Step-by-Step Instructions

### 1. Open Supabase SQL Editor
1. Go to your Supabase project dashboard
2. Click on "SQL Editor" in the left sidebar
3. Click "New query"

### 2. Run Migrations in Order

Run these migrations **one at a time** in the SQL Editor, in this exact order:

#### Migration 1: Enhanced Features (if not already run)
**File:** `supabase/migrations/003_enhanced_features.sql`
- This creates the `client_onboarding` table and adds project fields
- **Check first:** If you already have a `client_onboarding` table, you can skip this or run it anyway (it uses `IF NOT EXISTS`)

#### Migration 2: Client Onboarding Form Columns
**File:** `supabase/migrations/007_client_onboarding_form.sql`
- This adds all the new columns for the 7-step form
- **IMPORTANT:** This must be run after `003_enhanced_features.sql`

#### Migration 3: Public Onboarding Fields
**File:** `supabase/migrations/008_public_onboarding.sql`
- This adds `onboarding_token`, `onboarding_completed_at`, `started_at`, and `client_portal_enabled` to the projects table

#### Migration 4: Fix Unique Constraint
**File:** `supabase/migrations/009_fix_onboarding_constraint.sql`
- This ensures the unique constraint exists on `client_onboarding.project_id`
- **IMPORTANT:** This is required for the form submission to work

### 3. Verify Migrations

After running all migrations, verify by running this query:

```sql
-- Check if client_onboarding table has all required columns
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'client_onboarding' 
ORDER BY ordinal_position;

-- Check if projects table has onboarding fields
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'projects' 
AND column_name IN ('onboarding_token', 'onboarding_completed_at', 'started_at', 'client_portal_enabled', 'project_status');

-- Check if unique constraint exists
SELECT conname, contype 
FROM pg_constraint 
WHERE conrelid = 'public.client_onboarding'::regclass 
AND contype = 'u';
```

You should see:
- All form columns in `client_onboarding` table
- `onboarding_token`, `onboarding_completed_at`, `started_at`, `client_portal_enabled` in `projects` table
- A unique constraint on `client_onboarding.project_id`

## Quick Setup (All-in-One)

If you prefer to run everything at once, use the combined migration file:
**File:** `supabase/migrations/010_complete_setup.sql` (see below)

## Troubleshooting

### Error: "relation client_onboarding does not exist"
- Run `003_enhanced_features.sql` first

### Error: "column already exists"
- This is normal - the migrations use `IF NOT EXISTS`, so you can safely re-run them

### Error: "constraint already exists"
- This is normal - the constraint migration checks if it exists first

### Data not showing after migration
- Clear your browser cache
- Check browser console for errors
- Verify the migrations ran successfully using the verification queries above

