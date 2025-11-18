-- Enhanced features migration
-- Adds new fields and tables for the enhanced app design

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

-- Create client onboarding table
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

-- Create project milestones table
CREATE TABLE IF NOT EXISTS public.project_milestones (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  due_date DATE NOT NULL,
  completed BOOLEAN DEFAULT false,
  completed_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create project phases table
CREATE TABLE IF NOT EXISTS public.project_phases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  start_date DATE,
  end_date DATE,
  status TEXT DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'complete')),
  progress_percentage INTEGER DEFAULT 0,
  deliverables TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create expenses table
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('tool', 'outsourcing', 'other')),
  description TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  date DATE NOT NULL,
  receipt_url TEXT,
  invoice_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create time tracking table
CREATE TABLE IF NOT EXISTS public.time_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  date DATE NOT NULL,
  hours NUMERIC NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add visibility field to assets
ALTER TABLE public.assets
ADD COLUMN IF NOT EXISTS visible_to_client BOOLEAN DEFAULT true;

-- Create client access tokens table (for magic links)
CREATE TABLE IF NOT EXISTS public.client_access_tokens (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  token TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ,
  used BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_client_onboarding_project_id ON public.client_onboarding(project_id);
CREATE INDEX IF NOT EXISTS idx_milestones_project_id ON public.project_milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_phases_project_id ON public.project_phases(project_id);
CREATE INDEX IF NOT EXISTS idx_expenses_project_id ON public.expenses(project_id);
CREATE INDEX IF NOT EXISTS idx_time_entries_project_id ON public.time_entries(project_id);
CREATE INDEX IF NOT EXISTS idx_client_tokens_project_id ON public.client_access_tokens(project_id);
CREATE INDEX IF NOT EXISTS idx_client_tokens_token ON public.client_access_tokens(token);

-- Enable RLS
ALTER TABLE public.client_onboarding ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_access_tokens ENABLE ROW LEVEL SECURITY;

-- RLS Policies for new tables
-- Client onboarding
DROP POLICY IF EXISTS "Admins can manage all onboarding" ON public.client_onboarding;
CREATE POLICY "Admins can manage all onboarding"
  ON public.client_onboarding FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS "Users can view onboarding for assigned or created projects" ON public.client_onboarding;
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

-- Milestones
DROP POLICY IF EXISTS "Admins can manage all milestones" ON public.project_milestones;
CREATE POLICY "Admins can manage all milestones"
  ON public.project_milestones FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS "Users can view milestones for assigned or created projects" ON public.project_milestones;
CREATE POLICY "Users can view milestones for assigned or created projects"
  ON public.project_milestones FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = project_milestones.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_milestones.project_id AND p.created_by = auth.uid()
    )
  );

-- Phases
DROP POLICY IF EXISTS "Admins can manage all phases" ON public.project_phases;
CREATE POLICY "Admins can manage all phases"
  ON public.project_phases FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS "Users can view phases for assigned or created projects" ON public.project_phases;
CREATE POLICY "Users can view phases for assigned or created projects"
  ON public.project_phases FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = project_phases.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = project_phases.project_id AND p.created_by = auth.uid()
    )
  );

-- Expenses (Admin only)
DROP POLICY IF EXISTS "Admins can manage all expenses" ON public.expenses;
CREATE POLICY "Admins can manage all expenses"
  ON public.expenses FOR ALL
  USING (public.is_admin());

-- Time entries
DROP POLICY IF EXISTS "Admins can manage all time entries" ON public.time_entries;
CREATE POLICY "Admins can manage all time entries"
  ON public.time_entries FOR ALL
  USING (public.is_admin());

DROP POLICY IF EXISTS "Users can view time entries for assigned or created projects" ON public.time_entries;
CREATE POLICY "Users can view time entries for assigned or created projects"
  ON public.time_entries FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = time_entries.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = time_entries.project_id AND p.created_by = auth.uid()
    )
  );

-- Client access tokens (Admin only)
DROP POLICY IF EXISTS "Admins can manage all client tokens" ON public.client_access_tokens;
CREATE POLICY "Admins can manage all client tokens"
  ON public.client_access_tokens FOR ALL
  USING (public.is_admin());

-- Add triggers for updated_at
DROP TRIGGER IF EXISTS update_client_onboarding_updated_at ON public.client_onboarding;
CREATE TRIGGER update_client_onboarding_updated_at
  BEFORE UPDATE ON public.client_onboarding
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_milestones_updated_at ON public.project_milestones;
CREATE TRIGGER update_milestones_updated_at
  BEFORE UPDATE ON public.project_milestones
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_phases_updated_at ON public.project_phases;
CREATE TRIGGER update_phases_updated_at
  BEFORE UPDATE ON public.project_phases
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_expenses_updated_at ON public.expenses;
CREATE TRIGGER update_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_time_entries_updated_at ON public.time_entries;
CREATE TRIGGER update_time_entries_updated_at
  BEFORE UPDATE ON public.time_entries
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

