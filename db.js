import { supabase } from './supabase.js';
import { isAdmin } from './auth.js';

// Transform Supabase project to app format
function transformProjectFromDB(row) {
  return {
    id: row.id,
    companyName: row.company_name,
    projectScope: row.project_scope,
    hourlyRate: row.hourly_rate,
    estimatedHours: row.estimated_hours,
    projectBrief: row.project_brief,
    startDate: row.start_date,
    endDate: row.end_date,
    contractTemplate: row.contract_template,
    clientEmail: row.client_email,
    projectStatus: row.project_status,
    paymentTerms: row.payment_terms,
    toolCostsBudget: row.tool_costs_budget,
    outsourcingBudget: row.outsourcing_budget,
    currentPhase: row.current_phase,
    hoursUsed: row.hours_used,
    depositReceived: row.deposit_received,
    milestonePayments: row.milestone_payments,
    finalPayment: row.final_payment,
    scopeSelections: row.scope_selections || {},
    scopeTemplate: row.scope_template,
    contractVariables: row.contract_variables || {},
    onboardingToken: row.onboarding_token,
    onboardingCompletedAt: row.onboarding_completed_at,
    startedAt: row.started_at,
    clientPortalEnabled: row.client_portal_enabled,
    tasks: (row.tasks || []).map(t => ({
      id: t.id,
      title: t.title,
      category: t.category,
      state: t.state,
      week: t.week || 0,
      taskType: t.task_type || "", // Will be null if column doesn't exist yet
      toBeMade: t.to_be_made || false // Will be null if column doesn't exist yet
    })),
    assets: (row.assets || []).map(a => ({
      id: a.id,
      type: a.type,
      label: a.label,
      category: a.category,
      url: a.url,
      fileName: a.file_name,
      fileSize: a.file_size,
      fileData: a.file_data,
      mimeType: a.mime_type,
      visibleToClient: a.visible_to_client !== false
    })),
    sitemap: row.sitemaps ? {
      urls: row.sitemaps.urls,
      lastModified: row.sitemaps.last_modified
    } : undefined
  };
}

// Transform app project to Supabase format
function transformProjectToDB(project) {
  const data = {
    company_name: project.companyName,
    project_scope: project.projectScope,
    hourly_rate: project.hourlyRate,
    estimated_hours: project.estimatedHours,
    project_brief: project.projectBrief,
    start_date: project.startDate,
    end_date: project.endDate,
    contract_template: project.contractTemplate,
    client_email: project.clientEmail,
    project_status: project.projectStatus,
    payment_terms: project.paymentTerms,
    tool_costs_budget: project.toolCostsBudget,
    outsourcing_budget: project.outsourcingBudget,
    current_phase: project.currentPhase,
    hours_used: project.hoursUsed,
    deposit_received: project.depositReceived,
    milestone_payments: project.milestonePayments,
    final_payment: project.finalPayment,
    scope_selections: project.scopeSelections,
    scope_template: project.scopeTemplate,
    contract_variables: project.contractVariables
  };
  
  // Add onboarding fields if they exist
  if (project.onboardingToken !== undefined) data.onboarding_token = project.onboardingToken;
  if (project.onboardingCompletedAt !== undefined) data.onboarding_completed_at = project.onboardingCompletedAt;
  if (project.startedAt !== undefined) data.started_at = project.startedAt;
  if (project.clientPortalEnabled !== undefined) data.client_portal_enabled = project.clientPortalEnabled;
  
  return data;
}

// Get all projects (filtered by role)
export async function getProjects() {
  const { data, error } = await supabase
    .from('projects')
    .select(`
      *,
      tasks(*),
      assets(*),
      sitemaps(*)
    `)
    .order('created_at', { ascending: false });
  
  if (error) {
    console.error('Error fetching projects:', error);
    return [];
  }
  
  return (data || []).map(transformProjectFromDB);
}

// Get single project
export async function getProject(projectId) {
  const { data, error } = await supabase
    .from('projects')
    .select(`
      *,
      tasks(*),
      assets(*),
      sitemaps(*)
    `)
    .eq('id', projectId)
    .single();
  
  if (error) {
    console.error('Error fetching project:', error);
    return null;
  }
  
  return transformProjectFromDB(data);
}

// Create project (with optional admin user for public submissions)
export async function createProject(project, adminUserId = null) {
  // For public submissions, adminUserId can be provided
  // For authenticated users, get the current user
  let userId = adminUserId;
  
  if (!userId) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('Not authenticated');
    userId = user.id;
  }
  
  const projectData = transformProjectToDB(project);
  projectData.created_by = userId;
  
  // Set default status to 'draft' if not provided
  if (!projectData.project_status) {
    projectData.project_status = 'draft';
  }
  
  const { data, error } = await supabase
    .from('projects')
    .insert(projectData)
    .select()
    .single();
  
  if (error) {
    console.error('Error creating project:', error);
    throw error;
  }
  
  return transformProjectFromDB(data);
}

// Create project from public onboarding (no auth required)
export async function createProjectFromOnboarding(onboardingData) {
  // Generate unique token
  const token = generateOnboardingToken();
  
  // Try to get the first admin user to set as created_by
  // If no admin exists, we'll need to handle this gracefully
  let adminUserId = null;
  try {
    const { data: adminUsers } = await supabase
      .from('user_profiles')
      .select('id')
      .eq('role', 'admin')
      .limit(1);
    
    if (adminUsers && adminUsers.length > 0) {
      adminUserId = adminUsers[0].id;
    }
  } catch (err) {
    console.warn('Could not find admin user for project creation:', err);
  }
  
  // Create project with minimal data
  // Prioritize company_name from form, fallback to full_name, then default
  // This ensures the project appears in the dropdown with the correct company name
  const companyName = (onboardingData.company_name && onboardingData.company_name.trim()) 
    || (onboardingData.full_name && onboardingData.full_name.trim()) 
    || 'New Client';
  
  // Ensure we have a valid website_type, fallback to a descriptive default
  const websiteType = (onboardingData.website_type && onboardingData.website_type.trim()) || 'Website Project';
  
  const projectData = {
    company_name: companyName,
    project_scope: websiteType,
    project_status: 'draft',
    client_email: onboardingData.contact_email,
    onboarding_token: token,
    onboarding_completed_at: new Date().toISOString(),
    created_by: adminUserId // Use admin user if available, otherwise null (may need to be nullable in DB)
  };
  
  console.log('Creating project with:', {
    company_name: companyName,
    project_scope: websiteType,
    from_onboarding: {
      company_name: onboardingData.company_name,
      full_name: onboardingData.full_name,
      website_type: onboardingData.website_type
    }
  });
  
  const { data, error } = await supabase
    .from('projects')
    .insert(projectData)
    .select()
    .single();
  
  if (error) {
    console.error('Error creating project from onboarding:', error);
    throw error;
  }
  
  console.log('Project created successfully in database:', data.id);
  
  // Save onboarding data
  console.log('Saving onboarding data for project:', data.id);
  try {
    await saveClientOnboarding(data.id, onboardingData);
    console.log('Onboarding data saved successfully');
    
    // Update project's company_name and project_scope if they were provided in onboarding data
    // This ensures the dropdown shows the correct company name and website type
    const updateData = {};
    if (onboardingData.company_name && onboardingData.company_name.trim()) {
      updateData.company_name = onboardingData.company_name.trim();
    }
    if (onboardingData.website_type && onboardingData.website_type.trim()) {
      updateData.project_scope = onboardingData.website_type.trim();
    }
    
    if (Object.keys(updateData).length > 0) {
      const { error: updateError } = await supabase
        .from('projects')
        .update(updateData)
        .eq('id', data.id);
      
      if (updateError) {
        console.warn('Could not update project:', updateError);
      } else {
        console.log('Updated project:', updateData);
        // Re-fetch the project to get updated data
        const { data: updatedProject } = await supabase
          .from('projects')
          .select('*')
          .eq('id', data.id)
          .single();
        if (updatedProject) {
          if (updateData.company_name) data.company_name = updatedProject.company_name;
          if (updateData.project_scope) data.project_scope = updatedProject.project_scope;
        }
      }
    }
  } catch (onboardingError) {
    console.error('Error saving onboarding data:', onboardingError);
    // Don't throw - project is created, onboarding can be saved later
  }
  
  return { project: transformProjectFromDB(data), token };
}

// Generate unique onboarding token
function generateOnboardingToken() {
  return 'fitcheck_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15) + '_' + Date.now().toString(36);
}

// Get project by onboarding token (public access)
export async function getProjectByToken(token) {
  const { data, error } = await supabase
    .from('projects')
    .select(`
      *,
      tasks(*),
      assets(*),
      sitemaps(*)
    `)
    .eq('onboarding_token', token)
    .single();
  
  if (error) {
    console.error('Error fetching project by token:', error);
    return null;
  }
  
  return transformProjectFromDB(data);
}

// Update project
export async function updateProject(projectId, updates) {
  const projectData = transformProjectToDB(updates);
  
  const { data, error } = await supabase
    .from('projects')
    .update(projectData)
    .eq('id', projectId)
    .select()
    .single();
  
  if (error) {
    console.error('Error updating project:', error);
    throw error;
  }
  
  return transformProjectFromDB(data);
}

// Delete project
export async function deleteProject(projectId) {
  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', projectId);
  
  if (error) {
    console.error('Error deleting project:', error);
    throw error;
  }
}

// Tasks operations
export async function saveTasks(projectId, tasks) {
  // Delete existing tasks
  await supabase
    .from('tasks')
    .delete()
    .eq('project_id', projectId);
  
  if (tasks.length === 0) return;
  
  // Insert new tasks
  const tasksData = tasks.map(t => ({
    project_id: projectId,
    title: t.title,
    category: t.category,
    state: t.state,
    week: t.week || 0,
    task_type: t.taskType || "",
    to_be_made: t.toBeMade || false
  }));
  
  const { error } = await supabase
    .from('tasks')
    .insert(tasksData);
  
  if (error) {
    console.error('Error saving tasks:', error);
    throw error;
  }
}

// Assets operations
export async function saveAssets(projectId, assets) {
  // Delete existing assets (ignore errors if none exist)
  const { error: deleteError } = await supabase
    .from('assets')
    .delete()
    .eq('project_id', projectId);
  
  // Only throw if it's a permission error, not if assets don't exist
  if (deleteError && !deleteError.message.includes('No rows')) {
    console.error('Error deleting existing assets:', deleteError);
    // Don't throw - continue to insert
  }
  
  if (assets.length === 0) return;
  
  // Insert new assets
  const assetsData = assets.map(a => ({
    project_id: projectId,
    type: a.type,
    label: a.label,
    category: a.category,
    url: a.url || null,
    file_name: a.fileName || null,
    file_size: a.fileSize || null,
    file_data: a.fileData || null,
    mime_type: a.mimeType || null
  }));
  
  const { error } = await supabase
    .from('assets')
    .insert(assetsData);
  
  if (error) {
    console.error('Error saving assets:', error);
    throw error;
  }
}

// Sitemap operations
export async function saveSitemap(projectId, sitemap) {
  const { error } = await supabase
    .from('sitemaps')
    .upsert({
      project_id: projectId,
      urls: sitemap.urls,
      last_modified: sitemap.lastModified
    }, {
      onConflict: 'project_id'
    });
  
  if (error) {
    console.error('Error saving sitemap:', error);
    throw error;
  }
}

// Project assignments (for admins)
export async function assignProjectToUser(projectId, userId) {
  const { error } = await supabase
    .from('project_assignments')
    .insert({
      project_id: projectId,
      user_id: userId
    });
  
  if (error) {
    console.error('Error assigning project:', error);
    throw error;
  }
}

export async function unassignProjectFromUser(projectId, userId) {
  const { error } = await supabase
    .from('project_assignments')
    .delete()
    .eq('project_id', projectId)
    .eq('user_id', userId);
  
  if (error) {
    console.error('Error unassigning project:', error);
    throw error;
  }
}

// Client onboarding operations
export async function saveClientOnboarding(projectId, onboardingData) {
  // First, try to get existing record
  const { data: existing } = await supabase
    .from('client_onboarding')
    .select('project_id')
    .eq('project_id', projectId)
    .single();

  const dataToSave = {
    project_id: projectId,
    ...onboardingData,
    updated_at: new Date().toISOString()
  };

  let data, error;

  if (existing) {
    // Update existing record
    const { data: updated, error: updateError } = await supabase
      .from('client_onboarding')
      .update(dataToSave)
      .eq('project_id', projectId)
      .select()
      .single();
    data = updated;
    error = updateError;
  } else {
    // Insert new record
    const { data: inserted, error: insertError } = await supabase
      .from('client_onboarding')
      .insert(dataToSave)
      .select()
      .single();
    data = inserted;
    error = insertError;
  }

  if (error) {
    console.error('Error saving client onboarding:', error);
    console.error('Error details:', error);
    throw error;
  }

  console.log('Onboarding data saved successfully:', data);

  // Also update the project's company_name and project_scope if provided in onboarding data
  // This ensures the dropdown always shows the correct company name and website type
  const updateData = {};
  if (onboardingData.company_name && onboardingData.company_name.trim()) {
    updateData.company_name = onboardingData.company_name.trim();
  }
  if (onboardingData.website_type && onboardingData.website_type.trim()) {
    updateData.project_scope = onboardingData.website_type.trim();
  }
  
  if (Object.keys(updateData).length > 0) {
    console.log('Updating project:', updateData);
    try {
      const { error: updateError, data: updateResult } = await supabase
        .from('projects')
        .update(updateData)
        .eq('id', projectId)
        .select();
      
      if (updateError) {
        console.warn('Could not update project:', updateError);
      } else {
        console.log('Successfully updated project:', updateResult);
      }
    } catch (err) {
      console.warn('Error updating project:', err);
      // Don't throw - onboarding data is saved, project update is secondary
    }
  } else {
    console.log('No company_name or website_type in onboarding data to update project with');
  }

  return data;
}

export async function getClientOnboarding(projectId) {
  console.log('getClientOnboarding called for projectId:', projectId);
  const { data, error } = await supabase
    .from('client_onboarding')
    .select('*')
    .eq('project_id', projectId)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      // No rows returned - this is normal for new projects
      console.log('No onboarding data found for project:', projectId);
      return null;
    }
    console.error('Error fetching client onboarding:', error);
    throw error;
  }

  console.log('getClientOnboarding returning data:', data);
  return data;
}

export async function getProjectAssignments(projectId) {
  const { data, error } = await supabase
    .from('project_assignments')
    .select(`
      *,
      user_profiles(id, email, role)
    `)
    .eq('project_id', projectId);
  
  if (error) {
    console.error('Error fetching assignments:', error);
    return [];
  }
  
  return data || [];
}

// Get all users (for admin)
export async function getAllUsers() {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .order('created_at', { ascending: false });
  
  if (error) {
    console.error('Error fetching users:', error);
    return [];
  }
  
  return data || [];
}

// Estimate line items operations
export async function getEstimateLineItems(projectId) {
  const { data, error } = await supabase
    .from('estimate_line_items')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true })
    .order('category', { ascending: true });

  if (error) {
    console.error('Error fetching estimate items:', error);
    return [];
  }

  return data || [];
}

export async function saveEstimateLineItems(projectId, items) {
  // Delete existing items
  const { error: deleteError } = await supabase
    .from('estimate_line_items')
    .delete()
    .eq('project_id', projectId);

  if (deleteError && !deleteError.message.includes('No rows')) {
    console.error('Error deleting estimate items:', deleteError);
  }

  if (items.length === 0) return [];

  // Insert new items
  const itemsData = items.map((item, index) => ({
    project_id: projectId,
    category: item.category,
    description: item.description,
    quantity: item.quantity || 1,
    unit_price: item.unitPrice || 0,
    total_price: item.totalPrice || (item.quantity || 1) * (item.unitPrice || 0),
    sort_order: item.sortOrder !== undefined ? item.sortOrder : index
  }));

  const { data, error } = await supabase
    .from('estimate_line_items')
    .insert(itemsData)
    .select();

  if (error) {
    console.error('Error saving estimate items:', error);
    throw error;
  }

  return data;
}

