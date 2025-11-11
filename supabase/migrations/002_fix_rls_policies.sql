-- Fix infinite recursion in RLS policies
-- Run this AFTER the initial migration

-- Helper function to check if user is admin (avoids recursion)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can view all projects" ON public.projects;
DROP POLICY IF EXISTS "Admins can create projects" ON public.projects;
DROP POLICY IF EXISTS "Admins can update projects" ON public.projects;
DROP POLICY IF EXISTS "Admins can delete projects" ON public.projects;
DROP POLICY IF EXISTS "Admins can manage all assignments" ON public.project_assignments;
DROP POLICY IF EXISTS "Admins can manage all tasks" ON public.tasks;
DROP POLICY IF EXISTS "Admins can manage all assets" ON public.assets;
DROP POLICY IF EXISTS "Admins can manage all sitemaps" ON public.sitemaps;

-- Recreate policies with fixed version
CREATE POLICY "Users can view own profile"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Admins can view all profiles"
  ON public.user_profiles FOR SELECT
  USING (public.is_admin());

CREATE POLICY "Admins can view all projects"
  ON public.projects FOR SELECT
  USING (public.is_admin());

CREATE POLICY "Admins can create projects"
  ON public.projects FOR INSERT
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update projects"
  ON public.projects FOR UPDATE
  USING (public.is_admin());

CREATE POLICY "Admins can delete projects"
  ON public.projects FOR DELETE
  USING (public.is_admin());

CREATE POLICY "Admins can manage all assignments"
  ON public.project_assignments FOR ALL
  USING (public.is_admin());

CREATE POLICY "Admins can manage all tasks"
  ON public.tasks FOR ALL
  USING (public.is_admin());

CREATE POLICY "Admins can manage all assets"
  ON public.assets FOR ALL
  USING (public.is_admin());

CREATE POLICY "Admins can manage all sitemaps"
  ON public.sitemaps FOR ALL
  USING (public.is_admin());

-- Allow clients and project creators to manage assets for assigned/created projects
CREATE POLICY "Users can insert assets for assigned or created projects"
  ON public.assets FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = assets.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = assets.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can update assets for assigned or created projects"
  ON public.assets FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = assets.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = assets.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can delete assets for assigned or created projects"
  ON public.assets FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = assets.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = assets.project_id AND p.created_by = auth.uid()
    )
  );

-- Allow clients and project creators to manage sitemaps for assigned/created projects
CREATE POLICY "Users can insert sitemaps for assigned or created projects"
  ON public.sitemaps FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = sitemaps.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = sitemaps.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can update sitemaps for assigned or created projects"
  ON public.sitemaps FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = sitemaps.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = sitemaps.project_id AND p.created_by = auth.uid()
    )
  );

CREATE POLICY "Users can delete sitemaps for assigned or created projects"
  ON public.sitemaps FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = sitemaps.project_id AND pa.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = sitemaps.project_id AND p.created_by = auth.uid()
    )
  );

