# Supabase Setup Instructions

## Step 1: Create a Supabase Project

1. Go to https://supabase.com
2. Sign up or log in
3. Click "New Project"
4. Fill in:
   - **Project Name**: (e.g., "project-dashboard")
   - **Database Password**: (choose a strong password - save it!)
   - **Region**: Choose closest to you
   - **Pricing Plan**: Free tier is fine to start
5. Click "Create new project"
6. Wait 2-3 minutes for project to be ready

## Step 2: Get Your Supabase Credentials

1. In your Supabase project dashboard, click **Settings** (gear icon) in the left sidebar
2. Click **API** in the settings menu
3. You'll see two important values:
   - **Project URL** (looks like: `https://xxxxxxxxxxxxx.supabase.co`)
   - **anon public** key (a long string starting with `eyJ...`)

## Step 3: Create .env File

1. In your project root folder (same folder as `package.json`), create a file named `.env`
2. Add these two lines (replace with YOUR values):

```
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

**Example:**
```
VITE_SUPABASE_URL=https://abcdefghijklmnop.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFiY2RlZmdoaWprbG1ub3AiLCJyb2xlIjoiYW5vbiIsImlhdCI6MTYzODk2NzI4MCwiZXhwIjoxOTU0NTQzMjgwfQ.example
```

## Step 4: Run the Database Migration

1. In Supabase dashboard, go to **SQL Editor** (left sidebar)
2. Click **New Query**
3. Copy and paste the entire contents of `supabase/migrations/001_initial_schema.sql`
4. Click **Run** (or press Ctrl+Enter)
5. You should see "Success. No rows returned"

## Step 5: Restart Your Dev Server

1. Stop your current dev server (Ctrl+C)
2. Start it again:
   ```bash
   npm run dev
   ```

## Step 6: Create Your First Admin User

1. Sign up through the app (creates a client user by default)
2. Go to Supabase Dashboard > **Authentication** > **Users**
3. Find your user and copy the **UUID** (the user ID)
4. Go to **SQL Editor** and run:
   ```sql
   UPDATE user_profiles 
   SET role = 'admin' 
   WHERE id = 'paste-your-uuid-here';
   ```
5. Refresh the app - you should now see admin features!

## Troubleshooting

**Error: "Missing Supabase environment variables"**
- Make sure `.env` file is in the project root
- Make sure file is named exactly `.env` (not `.env.txt` or `.env.local`)
- Restart your dev server after creating/editing `.env`

**Error: "supabaseUrl is required"**
- Check that `VITE_SUPABASE_URL` in `.env` starts with `https://`
- Make sure there are no extra spaces or quotes around the values
- Restart dev server

**Error: "Invalid API key"**
- Double-check you copied the **anon public** key (not the service_role key)
- Make sure there are no spaces or line breaks in the key

