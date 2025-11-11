# Implementation Plan: Supabase + Auth + Vercel Deployment

## Overview
This document outlines the steps to:
1. Deploy to Vercel
2. Migrate from localStorage to Supabase
3. Add authentication with role-based access control (Admin vs Client)

---

## Phase 1: Supabase Setup & Database Schema

### 1.1 Create Supabase Project
1. Go to https://supabase.com
2. Create a new project
3. Note your project URL and anon key (you'll need these)

### 1.2 Database Schema

Run these SQL commands in Supabase SQL Editor:

```sql
-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table (extends Supabase auth.users)
CREATE TABLE public.user_profiles (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  email TEXT,
  role TEXT CHECK (role IN ('admin', 'client')) DEFAULT 'client',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Projects table
CREATE TABLE public.projects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  company_name TEXT NOT NULL,
  project_scope TEXT NOT NULL,
  hourly_rate NUMERIC(10, 2),
  estimated_hours INTEGER,
  project_brief TEXT,
  start_date DATE,
  end_date DATE,
  contract_template TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Project assignments (which clients can see which projects)
CREATE TABLE public.project_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id, user_id)
);

-- Tasks table
CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  state TEXT CHECK (state IN ('planned', 'in_progress', 'done')) DEFAULT 'planned',
  week INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Assets table
CREATE TABLE public.assets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  type TEXT CHECK (type IN ('link', 'file')) NOT NULL,
  label TEXT NOT NULL,
  category TEXT NOT NULL,
  url TEXT,
  file_name TEXT,
  file_size BIGINT,
  file_data TEXT, -- base64 encoded
  mime_type TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sitemaps table
CREATE TABLE public.sitemaps (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  project_id UUID REFERENCES public.projects(id) ON DELETE CASCADE,
  urls JSONB NOT NULL, -- Array of sitemap URLs
  last_modified DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(project_id)
);

-- Indexes for performance
CREATE INDEX idx_projects_created_by ON public.projects(created_by);
CREATE INDEX idx_tasks_project_id ON public.tasks(project_id);
CREATE INDEX idx_assets_project_id ON public.assets(project_id);
CREATE INDEX idx_project_assignments_project_id ON public.project_assignments(project_id);
CREATE INDEX idx_project_assignments_user_id ON public.project_assignments(user_id);
```

### 1.3 Row-Level Security (RLS) Policies

```sql
-- Enable RLS
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sitemaps ENABLE ROW LEVEL SECURITY;

-- User profiles: Users can read their own profile, admins can read all
CREATE POLICY "Users can view own profile"
  ON public.user_profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Admins can view all profiles"
  ON public.user_profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Projects: Admins see all, clients see assigned projects
CREATE POLICY "Admins can view all projects"
  ON public.projects FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clients can view assigned projects"
  ON public.projects FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments
      WHERE project_id = projects.id AND user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can create projects"
  ON public.projects FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can update projects"
  ON public.projects FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Admins can delete projects"
  ON public.projects FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Project assignments: Admins manage all, clients view their own
CREATE POLICY "Admins can manage all assignments"
  ON public.project_assignments FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clients can view own assignments"
  ON public.project_assignments FOR SELECT
  USING (user_id = auth.uid());

-- Tasks: Same as projects (admins see all, clients see assigned project tasks)
CREATE POLICY "Admins can manage all tasks"
  ON public.tasks FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clients can view assigned project tasks"
  ON public.tasks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      JOIN public.projects p ON p.id = pa.project_id
      WHERE pa.project_id = tasks.project_id AND pa.user_id = auth.uid()
    )
  );

-- Assets: Same pattern
CREATE POLICY "Admins can manage all assets"
  ON public.assets FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clients can view assigned project assets"
  ON public.assets FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = assets.project_id AND pa.user_id = auth.uid()
    )
  );

-- Sitemaps: Same pattern
CREATE POLICY "Admins can manage all sitemaps"
  ON public.sitemaps FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE id = auth.uid() AND role = 'admin'
    )
  );

CREATE POLICY "Clients can view assigned project sitemaps"
  ON public.sitemaps FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.project_assignments pa
      WHERE pa.project_id = sitemaps.project_id AND pa.user_id = auth.uid()
    )
  );
```

### 1.4 Functions & Triggers

```sql
-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_assets_updated_at
  BEFORE UPDATE ON public.assets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Auto-create user profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, email, role)
  VALUES (NEW.id, NEW.email, 'client');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

---

## Phase 2: Code Changes

### 2.1 Install Dependencies

Create `package.json`:
```json
{
  "name": "project-dashboard",
  "version": "1.0.0",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.39.0"
  },
  "devDependencies": {
    "vite": "^5.0.0"
  }
}
```

### 2.2 Environment Variables

Create `.env.local` (for local dev):
```
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Create `.env.example`:
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

### 2.3 New Files to Create

1. **`supabase.js`** - Supabase client initialization
2. **`auth.js`** - Authentication logic
3. **`db.js`** - Database operations (replace localStorage functions)
4. **`auth-ui.html`** - Login/signup UI component

### 2.4 Files to Modify

1. **`main.js`** - Replace all localStorage calls with Supabase calls
2. **`index.html`** - Add auth UI, load Supabase scripts
3. **`styles.css`** - Add auth UI styles

---

## Phase 3: Implementation Steps

### Step 1: Setup Supabase Client
- Create `supabase.js` with client initialization
- Add environment variable handling

### Step 2: Authentication UI
- Add login/signup modal
- Add user profile display in navbar
- Add logout functionality

### Step 3: Replace localStorage Functions
- Replace `getProjects()` → Supabase query
- Replace `setProjects()` → Supabase insert/update
- Replace all CRUD operations

### Step 4: Role-Based Access
- Check user role on page load
- Filter projects based on role
- Hide/show UI elements based on role
- Add "Assign Client" functionality for admins

### Step 5: Real-time Updates (Optional)
- Use Supabase real-time subscriptions
- Auto-refresh when data changes

---

## Phase 4: Vercel Deployment

### 4.1 Prepare for Deployment

1. Create `vercel.json`:
```json
{
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "devCommand": "npm run dev",
  "framework": "vite",
  "rewrites": [
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

2. Update `vite.config.js`:
```js
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: './index.html'
      }
    }
  }
});
```

### 4.2 Deploy Steps

1. Push code to GitHub
2. Connect GitHub repo to Vercel
3. Add environment variables in Vercel dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy!

---

## Phase 5: Migration Strategy

### 5.1 Data Migration Script

Create a one-time migration script to move localStorage data to Supabase:

```javascript
// migration.js - Run once in browser console
async function migrateLocalStorageToSupabase() {
  const projects = JSON.parse(localStorage.getItem('ps_projects') || '[]');
  
  for (const project of projects) {
    // Create project in Supabase
    // Create tasks
    // Create assets
    // Create sitemap
  }
}
```

### 5.2 User Onboarding

- First-time users: Sign up → Auto-assign role 'client'
- Admin users: Manually set role in Supabase dashboard
- Client assignment: Admin assigns projects to clients

---

## Key Code Changes Summary

### Before (localStorage):
```javascript
function getProjects() {
  return JSON.parse(localStorage.getItem('ps_projects') || '[]');
}
```

### After (Supabase):
```javascript
async function getProjects() {
  const { data, error } = await supabase
    .from('projects')
    .select('*, tasks(*), assets(*), sitemaps(*)')
    .order('created_at', { ascending: false });
  
  if (error) throw error;
  return data || [];
}
```

---

## Testing Checklist

- [ ] User can sign up
- [ ] User can log in
- [ ] Admin sees all projects
- [ ] Client sees only assigned projects
- [ ] Admin can create/edit/delete projects
- [ ] Admin can assign projects to clients
- [ ] Client cannot see other clients' projects
- [ ] Tasks, assets, sitemaps respect permissions
- [ ] Data persists across sessions
- [ ] Deployment works on Vercel

---

## Next Steps

1. **Start with Supabase setup** - Create project, run SQL schema
2. **Create Supabase client file** - Initialize connection
3. **Add authentication UI** - Login/signup forms
4. **Replace one function at a time** - Start with `getProjects()`
5. **Test thoroughly** - Ensure data flows correctly
6. **Deploy to Vercel** - Once local testing passes

Would you like me to start implementing any of these phases?

