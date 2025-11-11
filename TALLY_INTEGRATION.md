# Tally Form Integration Guide

## Overview
This guide explains how to integrate your existing Tally form with the project dashboard to automatically save client onboarding data to Supabase.

## Option 1: Webhook Integration (Recommended)

### Step 1: Get Your Tally Form Webhook URL
1. Go to your Tally form settings
2. Navigate to "Integrations" or "Webhooks"
3. Copy your form's webhook URL or set up a new webhook

### Step 2: Create Supabase Edge Function
We'll create a serverless function to receive Tally webhooks and save to database.

### Step 3: Configure Tally Webhook
Point Tally webhook to: `https://your-project.supabase.co/functions/v1/tally-webhook`

## Option 2: Embed Tally Form in App

### Step 1: Get Tally Embed Code
1. In Tally, go to your form
2. Click "Share" → "Embed"
3. Copy the embed code

### Step 2: Add to App
We'll create a page that embeds the form and captures submissions.

## Data Mapping

Your Tally form fields need to map to our `client_onboarding` table:

- Company name → `company_name`
- Contact name → `contact_name`
- Contact email → `contact_email`
- Brand guidelines → `brand_guidelines_url`
- Preferred communication → `preferred_communication`
- Key stakeholders → `key_stakeholders`
- Content readiness → `content_readiness_status`
- Domain access → `domain_access_details`
- Hosting access → `hosting_access_details`
- Existing website → `existing_website_url`
- Goals/metrics → `goals_metrics`
- Feedback process → `feedback_process`

## Next Steps
1. Share your Tally form URL or webhook details
2. We'll set up the integration
3. Test the data flow

