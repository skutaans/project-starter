// Supabase Edge Function to receive Tally form webhooks
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Get Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Parse Tally webhook payload
    const tallyData = await req.json()
    
    // Tally webhook structure:
    // {
    //   "eventId": "...",
    //   "eventType": "FORM_RESPONSE",
    //   "formId": "...",
    //   "formName": "...",
    //   "responseId": "...",
    //   "respondentId": "...",
    //   "submittedAt": "2024-01-01T00:00:00.000Z",
    //   "fields": [
    //     {
    //       "key": "field_key",
    //       "label": "Field Label",
    //       "type": "SHORT_TEXT",
    //       "value": "field value"
    //     }
    //   ]
    // }

    if (tallyData.eventType !== 'FORM_RESPONSE') {
      return new Response(
        JSON.stringify({ error: 'Invalid event type' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Extract field values from Tally response
    const fields = tallyData.fields || []
    const fieldMap: Record<string, any> = {}
    
    fields.forEach((field: any) => {
      // Map by label (case-insensitive) or key
      const label = field.label?.toLowerCase().trim()
      const key = field.key?.toLowerCase().trim()
      fieldMap[label] = field.value
      fieldMap[key] = field.value
    })

    // Helper function to get field value
    const getField = (labels: string[]) => {
      for (const label of labels) {
        const lowerLabel = label.toLowerCase().trim()
        if (fieldMap[lowerLabel]) return fieldMap[lowerLabel]
      }
      return null
    }

    // Map Tally fields to database fields
    // You'll need to customize these based on your actual Tally form field labels
    const onboardingData = {
      company_name: getField(['company name', 'company', 'company_name', 'business name']),
      contact_name: getField(['contact name', 'name', 'contact_name', 'your name', 'full name']),
      contact_email: getField(['email', 'contact email', 'contact_email', 'your email']),
      brand_guidelines_url: getField(['brand guidelines', 'brand guidelines url', 'brand_guidelines', 'brand assets']),
      preferred_communication: getField(['preferred communication', 'communication method', 'preferred_communication', 'how to reach you']),
      key_stakeholders: getField(['key stakeholders', 'stakeholders', 'key_stakeholders', 'team members']),
      content_readiness_status: getField(['content readiness', 'content status', 'content_readiness', 'content ready']),
      domain_access_details: getField(['domain access', 'domain', 'domain_access', 'domain details']),
      hosting_access_details: getField(['hosting access', 'hosting', 'hosting_access', 'hosting details']),
      existing_website_url: getField(['existing website', 'current website', 'existing_website', 'website url']),
      goals_metrics: getField(['goals', 'success metrics', 'goals_metrics', 'objectives', 'key goals']),
      feedback_process: getField(['feedback process', 'approval process', 'feedback_process', 'how to provide feedback'])
    }

    // Get project_id from URL parameters or try to find by company name
    const url = new URL(req.url)
    let projectId = url.searchParams.get('project_id')
    
    // If not in URL, try to find by company name
    if (!projectId && onboardingData.company_name) {
      const { data: projects } = await supabaseClient
        .from('projects')
        .select('id')
        .ilike('company_name', onboardingData.company_name)
        .limit(1)
      
      if (projects && projects.length > 0) {
        projectId = projects[0].id
      }
    }

    // If still no project found, return error
    if (!projectId) {
      return new Response(
        JSON.stringify({ 
          error: 'Project not found. Please create the project first and include project_id in webhook URL.',
          hint: 'Add ?project_id=YOUR_PROJECT_ID to your webhook URL',
          receivedData: onboardingData
        }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
      
      // Option 2: Create project automatically (uncomment if preferred)
      // const { data: newProject, error: projectError } = await supabaseClient
      //   .from('projects')
      //   .insert({
      //     company_name: onboardingData.company_name || 'New Client',
      //     project_scope: 'From Tally Form',
      //     created_by: null // You might want to set a default admin user
      //   })
      //   .select()
      //   .single()
      // 
      // if (projectError) throw projectError
      // projectId = newProject.id
    }

    // Save onboarding data
    const { data, error } = await supabaseClient
      .from('client_onboarding')
      .upsert({
        project_id: projectId,
        ...onboardingData,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'project_id'
      })
      .select()
      .single()

    if (error) {
      console.error('Error saving onboarding data:', error)
      throw error
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: 'Onboarding data saved successfully',
        data 
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    )

  } catch (error) {
    return new Response(
      JSON.stringify({ 
        error: error.message,
        details: error.toString()
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    )
  }
})

