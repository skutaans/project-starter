# Project Dashboard

A full-featured project management dashboard with Supabase backend, authentication, and role-based access control.

## Features

- ✅ Multi-user authentication (Sign up/Login)
- ✅ Role-based access (Admin/Client)
- ✅ Project management with estimates, tasks, timeline, status
- ✅ Assets management (links & file uploads)
- ✅ Sitemap visualization
- ✅ Legal document generation
- ✅ Real-time data sync with Supabase

## Setup Instructions

### 1. Supabase Setup

1. Create a project at https://supabase.com
2. Go to SQL Editor and run the migration file:
   - `supabase/migrations/001_initial_schema.sql`
3. Copy your project URL and anon key from Settings > API

### 2. Environment Variables

Create a `.env` file in the root directory:

```
VITE_SUPABASE_URL=your-project-url-here
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Run Development Server

```bash
npm run dev
```

The app will open at http://localhost:3000

### 5. Create Admin User

1. Sign up through the app (creates a client user)
2. Go to Supabase Dashboard > Authentication > Users
3. Find your user and note the UUID
4. Go to SQL Editor and run:
   ```sql
   UPDATE user_profiles SET role = 'admin' WHERE id = 'your-user-uuid';
   ```

### 6. Deploy to Vercel

1. Push your code to GitHub
2. Import project in Vercel
3. Add environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy!

## Project Structure

- `index.html` - Main HTML file
- `main.js` - Application logic
- `styles.css` - Styling
- `supabase.js` - Supabase client
- `auth.js` - Authentication logic
- `db.js` - Database operations
- `supabase/migrations/` - SQL migration files

## User Roles

- **Admin**: Can create/edit/delete projects, see all projects, assign projects to clients
- **Client**: Can only see assigned projects, update task states

## License

MIT

