# Tally Form Integration Setup Guide

## Overview
This guide will help you connect your existing Tally form to automatically save client onboarding data to your Supabase database.

## Step 1: Deploy Supabase Edge Function

### Option A: Using Supabase CLI (Recommended)

1. Install Supabase CLI:
   ```bash
   npm install -g supabase
   ```

2. Login to Supabase:
   ```bash
   supabase login
   ```

3. Link your project:
   ```bash
   supabase link --project-ref your-project-ref
   ```

4. Deploy the function:
   ```bash
   supabase functions deploy tally-webhook
   ```

### Option B: Using Supabase Dashboard

1. Go to your Supabase Dashboard
2. Navigate to **Edge Functions**
3. Click **Create a new function**
4. Name it `tally-webhook`
5. Copy the contents of `supabase/functions/tally-webhook/index.ts`
6. Deploy

## Step 2: Get Your Webhook URL

After deploying, your webhook URL will be:
```
https://YOUR_PROJECT_REF.supabase.co/functions/v1/tally-webhook
```

Replace `YOUR_PROJECT_REF` with your actual Supabase project reference.

## Step 3: Configure Tally Webhook

1. Go to your Tally form
2. Navigate to **Settings** → **Integrations** → **Webhooks**
3. Click **Add Webhook**
4. Enter your webhook URL:
   ```
   https://YOUR_PROJECT_REF.supabase.co/functions/v1/tally-webhook
   ```
5. Select **POST** method
6. Choose **Form Response** as the trigger
7. Save

## Step 4: Map Your Tally Fields

The webhook function maps Tally fields to database fields. You may need to customize the field mapping in `supabase/functions/tally-webhook/index.ts`.

Current mappings (case-insensitive):
- **Company Name**: "company name", "company", "business name"
- **Contact Name**: "contact name", "name", "your name", "full name"
- **Contact Email**: "email", "contact email", "your email"
- **Brand Guidelines**: "brand guidelines", "brand guidelines url", "brand assets"
- **Preferred Communication**: "preferred communication", "communication method", "how to reach you"
- **Key Stakeholders**: "key stakeholders", "stakeholders", "team members"
- **Content Readiness**: "content readiness", "content status", "content ready"
- **Domain Access**: "domain access", "domain", "domain details"
- **Hosting Access**: "hosting access", "hosting", "hosting details"
- **Existing Website**: "existing website", "current website", "website url"
- **Goals/Metrics**: "goals", "success metrics", "objectives", "key goals"
- **Feedback Process**: "feedback process", "approval process", "how to provide feedback"

### Customizing Field Mapping

Edit `supabase/functions/tally-webhook/index.ts` and update the `getField()` calls in the `onboardingData` object to match your Tally form field labels.

## Step 5: Link Form to Project

The webhook needs to know which project to associate the onboarding data with. You have two options:

### Option A: Include Project ID in Webhook URL (Recommended)

1. When creating the project in the dashboard, note the project ID
2. Update your Tally webhook URL to include the project ID:
   ```
   https://YOUR_PROJECT_REF.supabase.co/functions/v1/tally-webhook?project_id=PROJECT_ID_HERE
   ```
3. Update the Edge Function to read the project_id from URL params

### Option B: Match by Company Name

The function automatically tries to match submissions to projects by company name. Make sure:
- The company name in Tally matches exactly the company name in your project
- Or update the matching logic in the Edge Function

### Option C: Hidden Field in Tally

Add a hidden field in your Tally form with the project ID, then update the Edge Function to read it.

## Step 6: Test the Integration

1. Submit a test response in your Tally form
2. Check Supabase Dashboard → **Table Editor** → **client_onboarding** table
3. You should see the data appear automatically

## Troubleshooting

### Data Not Appearing

1. Check Supabase Dashboard → **Edge Functions** → **Logs** for errors
2. Verify your webhook URL is correct
3. Check that field labels in Tally match the mappings in the Edge Function
4. Ensure the project exists in the database

### Field Mapping Issues

1. Check the Tally webhook payload structure in Edge Function logs
2. Update field mappings in `index.ts` to match your actual field labels
3. Test with a simple form submission

### Project Not Found Error

- Make sure the project exists in the database
- Verify company name matches exactly (case-sensitive)
- Or use Option A above to pass project_id in URL

## Viewing Onboarding Data

Once integrated, you can view client onboarding data:
1. In the app, go to the project's Overview page
2. Or create a dedicated "Client Onboarding" page (we can add this)

## Next Steps

After setup:
1. Test with a real form submission
2. Verify data appears in `client_onboarding` table
3. Optionally create a UI page to view/edit onboarding data
4. Set up notifications when new submissions arrive

