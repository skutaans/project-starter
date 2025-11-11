-- Add contract variables to projects table
ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS contract_variables JSONB DEFAULT '{}'::jsonb;

