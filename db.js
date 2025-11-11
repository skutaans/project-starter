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
  return {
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

// Create project
export async function createProject(project) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  
  const projectData = transformProjectToDB(project);
  projectData.created_by = user.id;
  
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
  const { data, error } = await supabase
    .from('client_onboarding')
    .upsert({
      project_id: projectId,
      ...onboardingData,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'project_id'
    })
    .select()
    .single();

  if (error) {
    console.error('Error saving client onboarding:', error);
    throw error;
  }

  return data;
}

export async function getClientOnboarding(projectId) {
  const { data, error } = await supabase
    .from('client_onboarding')
    .select('*')
    .eq('project_id', projectId)
    .single();

  if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
    console.error('Error fetching client onboarding:', error);
    throw error;
  }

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

