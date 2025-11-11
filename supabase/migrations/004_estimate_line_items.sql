-- Add estimate line items table for detailed estimates
CREATE TABLE IF NOT EXISTS public.estimate_line_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  category TEXT NOT NULL, -- e.g., "Pages", "Functions", "Additional Services"
  description TEXT NOT NULL,
  quantity NUMERIC DEFAULT 1,
  unit_price NUMERIC DEFAULT 0,
  total_price NUMERIC DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add scope selections to projects table
ALTER TABLE public.projects 
ADD COLUMN IF NOT EXISTS scope_selections JSONB DEFAULT '{}'::jsonb,
ADD COLUMN IF NOT EXISTS scope_template TEXT;

-- Create index
CREATE INDEX IF NOT EXISTS idx_estimate_items_project_id ON public.estimate_line_items(project_id);

-- Enable RLS
ALTER TABLE public.estimate_line_items ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Admins can manage all estimate items"
  ON public.estimate_line_items FOR ALL
  USING (public.is_admin());

CREATE POLICY "Users can view estimate items for assigned or created projects"
  ON public.estimate_line_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = estimate_line_items.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = estimate_line_items.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can insert estimate items for assigned or created projects"
  ON public.estimate_line_items FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = estimate_line_items.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = estimate_line_items.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can update estimate items for assigned or created projects"
  ON public.estimate_line_items FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = estimate_line_items.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = estimate_line_items.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can delete estimate items for assigned or created projects"
  ON public.estimate_line_items FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = estimate_line_items.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = estimate_line_items.project_id AND p.created_by = auth.uid()
    )
  );

-- Trigger for updated_at
CREATE TRIGGER update_estimate_items_updated_at
  BEFORE UPDATE ON public.estimate_line_items
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

