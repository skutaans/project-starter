// Imports
import { supabase } from './supabase.js';
import { initAuth, signIn, signUp, signOut, onAuthStateChange, isAdmin, getCurrentUserRole, getCachedUser } from './auth.js';
import { getProjects, getProject, createProject, createProjectFromOnboarding, getProjectByToken, updateProject, deleteProject, saveTasks, saveAssets, saveSitemap, getClientOnboarding, saveClientOnboarding, getEstimateLineItems, saveEstimateLineItems } from './db.js';
import { SCOPE_TEMPLATES, ESTIMATE_CATEGORIES, calculateTemplateTotal } from './scope-templates.js';
import { initTheme, getTheme, saveTheme, toggleTheme, getDefaultTheme, applyTheme } from './theme.js';
import { Icons, renderIcon } from './icons.js';

// State + Storage (now using localStorage only for current project ID)
const STORAGE_KEYS = {
	currentId: "ps_currentProjectId"
};

/** @typedef {{
 *   id: string;
 *   companyName: string;
 *   projectScope: string;
 *   hourlyRate: number;
 *   estimatedHours: number;
 *   projectBrief: string;
 *   startDate: string; // ISO yyyy-mm-dd
 *   endDate: string;   // ISO yyyy-mm-dd
 *   tasks?: Task[];
 *   contractTemplate?: string;
 *   assets?: Asset[];
 *   sitemap?: SitemapData;
 * }} Project */
/** @typedef {{
 *   urls: SitemapUrl[];
 *   lastModified?: string;
 * }} SitemapData */
/** @typedef {{
 *   loc: string;
 *   lastmod?: string;
 *   changefreq?: string;
 *   priority?: string;
 * }} SitemapUrl */
/** @typedef {{
 *   id: string;
 *   type: "link" | "file";
 *   label: string;
 *   category: string;
 *   url?: string; // for links
 *   fileName?: string; // for files
 *   fileSize?: number; // for files
 *   fileData?: string; // base64 for files
 *   mimeType?: string; // for files
 * }} Asset */
/** @typedef {{
 *   id: string;
 *   title: string;
 *   category: string;
 *   state: "planned" | "in_progress" | "done";
 *   week: number; // 0-based index into computed weeks
 * }} Task */

// Projects are now fetched from Supabase via db.js
// Keep current project ID in localStorage for convenience
/** @returns {string|null} */
function getCurrentProjectId() {
	return localStorage.getItem(STORAGE_KEYS.currentId);
}
/** @param {string|null} id */
function setCurrentProjectId(id) {
	if (id) localStorage.setItem(STORAGE_KEYS.currentId, id);
	else localStorage.removeItem(STORAGE_KEYS.currentId);
}
// Current project is now fetched from Supabase
let currentProjectCache = null;

/** @returns {Promise<Project|null>} */
async function getCurrentProject() {
	const id = getCurrentProjectId();
	if (!id) {
		currentProjectCache = null;
		return null;
	}
	
	// Use cache if available and same ID
	if (currentProjectCache && currentProjectCache.id === id) {
		return currentProjectCache;
	}
	
	try {
		const project = await getProject(id);
		currentProjectCache = project;
		return project;
	} catch (error) {
		console.error('Error fetching current project:', error);
		return null;
	}
}

// DOM
const appRoot = document.getElementById("app");
const projectSelect = document.getElementById("projectSelect");
const addProjectBtn = document.getElementById("addProjectBtn");
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importFileInput = document.getElementById("importFileInput");

// Modal elements
const projectModal = document.getElementById("projectModal");
const closeProjectModal = document.getElementById("closeProjectModal");
const cancelProjectBtn = document.getElementById("cancelProjectBtn");
const projectForm = document.getElementById("projectForm");
const projectModalTitle = document.getElementById("projectModalTitle");
const saveProjectBtn = document.getElementById("saveProjectBtn");

// Form fields
const companyNameEl = document.getElementById("companyName");
const projectScopeEl = document.getElementById("projectScope");
const hourlyRateEl = document.getElementById("hourlyRate");
const estimatedHoursEl = document.getElementById("estimatedHours");
const projectBriefEl = document.getElementById("projectBrief");
const startDateEl = document.getElementById("startDate");
const endDateEl = document.getElementById("endDate");

let editProjectId = null;

// Utils
function uid() {
	return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
// Scope items state
let scopeItems = {
	pages: [],
	functions: [],
	additionalServices: []
};

function openModal(editing = false, project = null) {
	projectModal.setAttribute("aria-hidden", "false");
	projectModalTitle.textContent = editing ? "Edit Project" : "New Project";
	saveProjectBtn.textContent = editing ? "Save" : "Generate";
	editProjectId = editing && project ? project.id : null;
	
	// Reset scope items
	scopeItems = {
		pages: [],
		functions: [],
		additionalServices: []
	};
	
	if (project) {
		companyNameEl.value = project.companyName || "";
		projectScopeEl.value = project.projectScope || "";
		hourlyRateEl.value = project.hourlyRate ?? "";
		estimatedHoursEl.value = project.estimatedHours ?? "";
		projectBriefEl.value = project.projectBrief || "";
		startDateEl.value = project.startDate || "";
		endDateEl.value = project.endDate || "";
		
		// Load scope template if exists
		if (project.scopeTemplate) {
			document.getElementById("scopeTemplate").value = project.scopeTemplate;
			loadScopeTemplate(project.scopeTemplate);
		}
		
		// Load scope selections if exists
		if (project.scopeSelections) {
			scopeItems = {
				pages: project.scopeSelections.pages || [],
				functions: project.scopeSelections.functions || [],
				additionalServices: project.scopeSelections.additionalServices || []
			};
			renderScopeItems();
		}
	} else {
		projectForm.reset();
		document.getElementById("scopeTemplate").value = "";
		document.getElementById("scopeItemsContainer").style.display = "none";
	}
}

function loadScopeTemplate(templateKey) {
	if (!templateKey || templateKey === 'custom' || !SCOPE_TEMPLATES[templateKey]) {
		document.getElementById("scopeItemsContainer").style.display = "none";
		scopeItems = { pages: [], functions: [], additionalServices: [] };
		return;
	}
	
	const template = SCOPE_TEMPLATES[templateKey];
	
	// Load template items
	scopeItems = {
		pages: (template.pages || []).map(p => ({ ...p })),
		functions: (template.functions || []).map(f => ({ ...f })),
		additionalServices: (template.additionalServices || []).map(s => ({ ...s }))
	};
	
	renderScopeItems();
	document.getElementById("scopeItemsContainer").style.display = "block";
}

function renderScopeItems() {
	renderScopeItemList('pagesList', scopeItems.pages, 'page');
	renderScopeItemList('functionsList', scopeItems.functions, 'function');
	renderScopeItemList('servicesList', scopeItems.additionalServices, 'service');
}

function renderScopeItemList(containerId, items, type) {
	const container = document.getElementById(containerId);
	if (!container) return;
	
	if (items.length === 0) {
		container.innerHTML = '<div class="scope-empty">No items. Click + to add.</div>';
		return;
	}
	
	container.innerHTML = items.map((item, index) => `
		<div class="scope-item-block" data-index="${index}" data-type="${type}">
			<div class="scope-item-content">
				<input type="text" class="scope-item-name" value="${escapeAttr(item.name || '')}" placeholder="Item name" data-field="name">
				<div class="scope-item-meta">
					<input type="number" class="scope-item-hours" value="${item.hours || 0}" min="0" step="0.5" placeholder="Hours" data-field="hours">
					<span class="scope-item-label">hours</span>
				</div>
			</div>
			<button type="button" class="scope-item-remove" data-remove="${type}-${index}" title="Remove">×</button>
		</div>
	`).join('');
	
	// Attach event listeners
	container.querySelectorAll('.scope-item-name, .scope-item-hours').forEach(input => {
		input.addEventListener('input', (e) => {
			const block = e.target.closest('.scope-item-block');
			const index = parseInt(block.dataset.index);
			const field = e.target.dataset.field;
			const type = block.dataset.type;
			
			if (type === 'page') {
				scopeItems.pages[index][field] = field === 'hours' ? Number(e.target.value) : e.target.value;
			} else if (type === 'function') {
				scopeItems.functions[index][field] = field === 'hours' ? Number(e.target.value) : e.target.value;
			} else if (type === 'service') {
				scopeItems.additionalServices[index][field] = field === 'hours' ? Number(e.target.value) : e.target.value;
			}
		});
	});
	
	container.querySelectorAll('[data-remove]').forEach(btn => {
		btn.addEventListener('click', (e) => {
			const [type, index] = e.target.dataset.remove.split('-');
			removeScopeItem(type, parseInt(index));
		});
	});
}

function addScopeItem(type) {
	const newItem = { name: '', hours: 0, price: 0 };
	
	if (type === 'page') {
		scopeItems.pages.push(newItem);
	} else if (type === 'function') {
		scopeItems.functions.push(newItem);
	} else if (type === 'service') {
		scopeItems.additionalServices.push(newItem);
	}
	
	renderScopeItems();
}

function removeScopeItem(type, index) {
	if (type === 'page') {
		scopeItems.pages.splice(index, 1);
	} else if (type === 'function') {
		scopeItems.functions.splice(index, 1);
	} else if (type === 'service') {
		scopeItems.additionalServices.splice(index, 1);
	}
	
	renderScopeItems();
}
function closeModal() {
	projectModal.setAttribute("aria-hidden", "true");
	editProjectId = null;
}

async function renderProjectOptions() {
	try {
		const projects = await getProjects();
		const currentId = getCurrentProjectId();

		// Clear
		projectSelect.innerHTML = "";
		// Placeholder
		const ph = document.createElement("option");
		ph.value = "";
		ph.textContent = projects.length ? "Select a project…" : "No projects yet";
		ph.disabled = true;
		ph.selected = !currentId;
		projectSelect.appendChild(ph);

		projects.forEach(p => {
			const opt = document.createElement("option");
			opt.value = p.id;
			const status = p.projectStatus || 'draft';
			const statusBadge = status === 'draft' ? ' [Draft]' : status === 'active' ? ' [Active]' : status === 'completed' ? ' [Completed]' : status === 'on_hold' ? ' [On Hold]' : '';
			const companyName = p.companyName || 'Unnamed Project';
			const projectScope = p.projectScope || 'No scope';
			// Format: "Company Name - Website Type [Status]"
			// Use website type (projectScope) as the second part
			const displayName = companyName + " - " + projectScope + statusBadge;
			opt.textContent = displayName;
			if (p.id === currentId) opt.selected = true;
			projectSelect.appendChild(opt);
			console.log('Added project to dropdown:', { id: p.id, companyName: companyName, projectScope: projectScope });
		});

		if (currentId && !projects.find(p => p.id === currentId)) {
			setCurrentProjectId(null);
		}
	} catch (error) {
		console.error('Error rendering project options:', error);
		projectSelect.innerHTML = '<option value="">Error loading projects</option>';
	}
}

function setActiveNav() {
	const hash = location.hash || "#/estimate";
	document.querySelectorAll('[data-route]').forEach(a => {
		if (a.getAttribute("href") === hash) a.classList.add("active");
		else a.classList.remove("active");
	});
}

// Generate project scope from estimate items
async function generateProjectScopeFromEstimate(project) {
	const estimateItems = await getEstimateLineItems(project.id);
	
	// Group items by category
	const pages = estimateItems.filter(item => item.category === 'Pages' || item.description.toLowerCase().includes('page'));
	const functions = estimateItems.filter(item => item.category === 'Functions');
	const additionalServices = estimateItems.filter(item => item.category === 'Additional Services');
	
	let scopeText = '';
	
	// Add pages
	if (pages.length > 0) {
		scopeText += pages.map(item => `- ${item.description}`).join('\n') + '\n\n';
	} else {
		// Fallback to default pages if no estimate items
		scopeText += '- Home Page\n';
	}
	
	// Add functions as additional services
	if (functions.length > 0 || additionalServices.length > 0) {
		const allServices = [...functions, ...additionalServices];
		return {
			pages: scopeText.trim(),
			additionalServices: allServices.map(item => `- ${item.description}`).join('\n')
		};
	}
	
	return {
		pages: scopeText.trim() || '- Home Page',
		additionalServices: '- Website design adjustments using a pre-made template, chosen and purchased by the Client.\n- Technical setup of hosting and domain name (in collaboration with the technical person).\n- Fully developed and published website on Framer CMS.\n- CMS (Content Management System) functionality setup for Blog and Cases.\n- Mobile-responsive design (Desktop, Tablet, and Mobile breakpoints).\n- Single-language localization setup for four languages (Danish, English, Norwegian, German), including assistance in implementing translations.\n- Localization of specific website elements, such as images and/or sections.'
	};
}

// Get default contract variables
function getDefaultContractVariables(project) {
	const total = Number(project.hourlyRate || 0) * Number(project.estimatedHours || 0);
	const halfTotal = total / 2;
	const startDate = project.startDate ? new Date(project.startDate) : new Date();
	const endDate = project.endDate ? new Date(project.endDate) : new Date();
	const weeks = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24 * 7));
	const currentDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
	
	// Calculate payment dates (50% at start, 50% at end)
	const payment1Date = startDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
	const payment2Date = endDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
	
	return {
		"Company name": project.companyName || "",
		"Company registration number": project.contractVariables?.["Company registration number"] || "",
		"Standard rate": formatCurrency(project.hourlyRate || 0),
		"Total amount": formatCurrency(total),
		"Half of total amount": formatCurrency(halfTotal),
		"Payment 1 Date": payment1Date,
		"Payment 2 Date": payment2Date,
		"Project hours": Number(project.estimatedHours || 0).toLocaleString(),
		"Current date": currentDate,
		"Contract date": startDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
		"Project duration": weeks.toString(),
		"Developer name": project.contractVariables?.["Developer name"] || "Name Surname",
		"Developer company": project.contractVariables?.["Developer company"] || "Visualwise",
		"Client name": project.contractVariables?.["Client name"] || "",
		"Client company": project.companyName || ""
	};
}

// Legal page - Contract template editor
async function replaceVariables(template, project, customVars = {}) {
	// Get default variables
	const defaultVars = getDefaultContractVariables(project);
	
	// Merge with custom variables (from contract_variables field)
	const contractVars = project.contractVariables || {};
	
	// Generate project scope
	const scopeData = await generateProjectScopeFromEstimate(project);
	
	// Build variables object
	const vars = {
		...defaultVars,
		...contractVars,
		...customVars,
		"Project scope": scopeData.pages,
		"Additional services": scopeData.additionalServices
	};
	
	// Replace variables in template
	let result = template;
	for (const [key, value] of Object.entries(vars)) {
		const varPattern = new RegExp(`\\{\\{${key}\\}\\}`, "g");
		result = result.replace(varPattern, value || "");
	}
	
	return result;
}

async function renderLegal(project) {
	const template = project.contractTemplate || DEFAULT_CONTRACT_TEMPLATE;
	
	// Get default variables and merge with saved variables
	const defaultVars = getDefaultContractVariables(project);
	const savedVars = project.contractVariables || {};
	const allVars = { ...defaultVars, ...savedVars };
	
	// Extract all variables from template
	const varMatches = template.match(/\{\{([^}]+)\}\}/g) || [];
	const uniqueVars = [...new Set(varMatches.map(v => v.replace(/[{}]/g, '')))];
	
	// Generate preview
	const preview = await replaceVariables(template, project);
	
	// Highlight variables in template
	const highlightedTemplate = template.replace(/\{\{([^}]+)\}\}/g, '<mark class="variable-highlight">$&</mark>');
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Contract</h3>
				<div class="section-actions">
					<button class="btn" id="resetTemplateBtn">Reset Template</button>
					<button class="btn primary" id="downloadWordBtn">Download as Word</button>
				</div>
			</div>
			
			<div class="contract-layout">
				<div class="contract-variables-panel">
					<h4>Contract Variables</h4>
					<p class="muted" style="font-size: 12px; margin-bottom: 16px;">Edit variables below. Changes update the contract preview in real-time.</p>
					<div class="variables-table-wrapper">
						<table class="variables-table">
							<thead>
								<tr>
									<th>Variable Name</th>
									<th>Value</th>
								</tr>
							</thead>
							<tbody id="variablesTableBody">
								${uniqueVars.map(varName => {
									const value = allVars[varName] || '';
									return `
										<tr>
											<td class="var-name">${escapeHtml(varName)}</td>
											<td>
												<input type="text" 
													class="var-input" 
													data-var="${escapeAttr(varName)}" 
													value="${escapeAttr(value)}" 
													placeholder="Enter value...">
											</td>
										</tr>
									`;
								}).join('')}
							</tbody>
						</table>
					</div>
					<div class="variables-actions">
						<button class="btn primary" id="saveVariablesBtn">Save Variables</button>
					</div>
				</div>
				
				<div class="contract-template-panel">
					<h4>Contract Template</h4>
					<p class="muted" style="font-size: 12px; margin-bottom: 16px;">Variables are highlighted in <mark class="variable-highlight">yellow</mark>. Edit the template below.</p>
					<textarea id="contractTemplate" class="contract-textarea" rows="30" spellcheck="false">${escapeHtml(template)}</textarea>
					<div class="template-actions">
						<button class="btn" id="saveTemplateBtn">Save Template</button>
						<button class="btn" id="resetTemplateBtn2">Reset to Default</button>
					</div>
					
					<h4 style="margin-top: 24px;">Preview (with variables replaced)</h4>
					<div class="contract-preview" id="contractPreview">${escapeHtml(preview).replace(/\n/g, "<br>")}</div>
				</div>
			</div>
		</section>
	`;
	
	// Update preview when variables change
	const variablesTableBody = document.getElementById('variablesTableBody');
	const contractTemplate = document.getElementById('contractTemplate');
	const contractPreview = document.getElementById('contractPreview');
	
	async function updatePreview() {
		const currentTemplate = contractTemplate.value;
		const customVars = {};
		
		// Collect variable values from inputs
		variablesTableBody.querySelectorAll('.var-input').forEach(input => {
			const varName = input.getAttribute('data-var');
			const value = input.value.trim();
			if (value) {
				customVars[varName] = value;
			}
		});
		
		const updated = await getCurrentProject();
		const newPreview = await replaceVariables(currentTemplate, updated, customVars);
		contractPreview.innerHTML = escapeHtml(newPreview).replace(/\n/g, "<br>");
	}
	
	// Listen to variable input changes
	variablesTableBody.addEventListener('input', updatePreview);
	contractTemplate.addEventListener('input', updatePreview);
	
	// Save variables
	document.getElementById('saveVariablesBtn')?.addEventListener('click', async () => {
		const customVars = {};
		variablesTableBody.querySelectorAll('.var-input').forEach(input => {
			const varName = input.getAttribute('data-var');
			const value = input.value.trim();
			if (value) {
				customVars[varName] = value;
			}
		});
		
		try {
			await updateProject(project.id, { contractVariables: customVars });
			currentProjectCache = null;
			alert('Variables saved successfully!');
		} catch (error) {
			console.error('Error saving variables:', error);
			alert('Failed to save variables: ' + (error.message || 'Unknown error'));
		}
	});
	
	// Save template
	document.getElementById("saveTemplateBtn")?.addEventListener("click", async () => {
		const newTemplate = contractTemplate.value;
		try {
			await updateProject(project.id, { contractTemplate: newTemplate });
			currentProjectCache = null;
			await updatePreview();
			alert('Template saved successfully!');
		} catch (error) {
			console.error('Error saving template:', error);
			alert('Failed to save template: ' + (error.message || 'Unknown error'));
		}
	});
	
	// Reset template
	const resetTemplate = async () => {
		if (confirm("Reset template to default? This will overwrite your current template.")) {
			try {
				await updateProject(project.id, { contractTemplate: DEFAULT_CONTRACT_TEMPLATE });
				currentProjectCache = null;
				const updated = await getCurrentProject();
				renderLegal(updated);
			} catch (error) {
				console.error('Error resetting template:', error);
				alert('Failed to reset template: ' + (error.message || 'Unknown error'));
			}
		}
	};
	
	document.getElementById("resetTemplateBtn")?.addEventListener("click", resetTemplate);
	document.getElementById("resetTemplateBtn2")?.addEventListener("click", resetTemplate);
	
	// Download as Word
	document.getElementById("downloadWordBtn")?.addEventListener("click", async () => {
		const currentTemplate = contractTemplate.value;
		const customVars = {};
		variablesTableBody.querySelectorAll('.var-input').forEach(input => {
			const varName = input.getAttribute('data-var');
			const value = input.value.trim();
			if (value) customVars[varName] = value;
		});
		const updated = await getCurrentProject();
		const finalText = await replaceVariables(currentTemplate, updated, customVars);
		downloadAsWord(finalText, project);
	});
}

function downloadAsWord(content, project) {
	// Create a simple Word document using HTML format that Word can open
	// This creates a .doc file (Word 97-2003 format) that modern Word can open
	const htmlContent = `
		<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
		<head>
			<meta charset="utf-8">
			<title>Contract - ${escapeHtml(project.companyName)}</title>
			<!--[if gte mso 9]>
			<xml>
				<w:WordDocument>
					<w:View>Print</w:View>
					<w:Zoom>90</w:Zoom>
					<w:DoNotOptimizeForBrowser/>
				</w:WordDocument>
			</xml>
			<![endif]-->
			<style>
				body { font-family: "Times New Roman", serif; font-size: 12pt; line-height: 1.6; margin: 1in; }
				p { margin: 0.5em 0; }
				h1, h2, h3 { margin-top: 1em; margin-bottom: 0.5em; }
			</style>
		</head>
		<body>
			${content.split("\n").map(line => {
				if (line.trim() === "") return "<p>&nbsp;</p>";
				if (line.match(/^[A-Z\s]+$/)) return `<h2>${escapeHtml(line)}</h2>`;
				return `<p>${escapeHtml(line)}</p>`;
			}).join("")}
		</body>
		</html>
	`;
	
	// Create blob and download
	const blob = new Blob(['\ufeff', htmlContent], { type: 'application/msword' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = `Contract-${project.companyName.replace(/[^a-z0-9]/gi, "-")}-${new Date().toISOString().split("T")[0]}.doc`;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}

// Timeline page - Visual calendar/Gantt view
function getMonthsBetween(startDate, endDate) {
	const months = [];
	const start = dateFromISO(startDate);
	const end = dateFromISO(endDate);
	if (!(start instanceof Date) || isNaN(start) || !(end instanceof Date) || isNaN(end)) {
		return months;
	}
	let current = new Date(start.getFullYear(), start.getMonth(), 1);
	const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
	while (current <= endMonth) {
		const monthStart = new Date(current);
		const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 0);
		// Clamp to project dates
		const actualStart = monthStart < start ? start : monthStart;
		const actualEnd = monthEnd > end ? end : monthEnd;
		months.push({
			date: new Date(current),
			start: actualStart,
			end: actualEnd,
			label: new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric" }).format(current)
		});
		current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
	}
	return months;
}

function getPhaseTimeline(project) {
	const weeks = computeWeeks(project);
	if (weeks.length === 0) return [];
	const tasks = project.tasks || [];
	const phases = ["Discovery", "Design", "Development", "Testing", "Launch"];
	const phaseData = phases.map(phase => {
		const phaseTasks = tasks.filter(t => t.category === phase);
		if (phaseTasks.length === 0) return null;
		const weekIndices = phaseTasks.map(t => t.week).filter(w => w >= 0 && w < weeks.length);
		if (weekIndices.length === 0) return null;
		const minWeek = Math.min(...weekIndices);
		const maxWeek = Math.max(...weekIndices);
		const startDate = weeks[minWeek].start;
		const endDate = weeks[maxWeek].end;
		return {
			name: phase,
			startWeek: minWeek,
			endWeek: maxWeek,
			startDate,
			endDate,
			taskCount: phaseTasks.length
		};
	}).filter(p => p !== null);
	return phaseData;
}

function calculatePhasePosition(phase, months, project) {
	const weeks = computeWeeks(project);
	if (weeks.length === 0 || months.length === 0) return { left: 0, width: 0 };
	const projectStart = dateFromISO(project.startDate);
	const projectEnd = dateFromISO(project.endDate);
	if (!(projectStart instanceof Date) || isNaN(projectStart) || !(projectEnd instanceof Date) || isNaN(projectEnd)) {
		return { left: 0, width: 0 };
	}
	const totalDays = Math.max(1, Math.ceil((projectEnd - projectStart) / (1000 * 60 * 60 * 24)));
	const phaseStartDays = Math.max(0, Math.ceil((phase.startDate - projectStart) / (1000 * 60 * 60 * 24)));
	const phaseEndDays = Math.max(0, Math.ceil((phase.endDate - projectStart) / (1000 * 60 * 60 * 24)));
	const phaseDuration = Math.max(1, phaseEndDays - phaseStartDays);
	const left = (phaseStartDays / totalDays) * 100;
	const width = (phaseDuration / totalDays) * 100;
	return { left: Math.max(0, Math.min(100, left)), width: Math.max(1, Math.min(100, width)) };
}

// Process phases definition (Our Process)
const PROCESS_PHASES = [
	{
		name: "Strategy",
		category: "STARTING",
		activities: "Goals + Roadmap + Frameworks + Opportunities",
		duration: "1 week",
		color: "#ffffff",
		textColor: "#1f2937",
		icon: "strategy"
	},
	{
		name: "Empathize",
		category: "RESEARCH AND UNDERSTANDING",
		activities: "Benchmark report + Surveys + Pain points + Insights + User personas + Journey mapping",
		duration: "4 weeks",
		color: "#8b5cf6",
		textColor: "#ffffff",
		icon: "empathize"
	},
	{
		name: "Define",
		category: "PROBLEM FOCUSING",
		activities: "Jobs to be Done + Point Of View + Business Model Canvas + Functionalities",
		duration: "2 weeks",
		color: "#fbbf24",
		textColor: "#1f2937",
		icon: "define"
	},
	{
		name: "Ideate",
		category: "SOLUTION FINDING",
		activities: "Divergence/Convergence + MVP vs V1 + Architecture + User flow and cases + Lo-Fi Sketches + Voice and tone",
		duration: "3 weeks",
		color: "#f97316",
		textColor: "#ffffff",
		icon: "ideate"
	},
	{
		name: "Prototype",
		category: "DEVELOPMENT",
		activities: "Hi-Fi Mockups + Clickable prototype + Decision making (Fail fast and learn fast) + Patterns",
		duration: "4 weeks",
		color: "#7c2d12",
		textColor: "#ffffff",
		icon: "prototype"
	},
	{
		name: "Test",
		category: "VALIDATION",
		activities: "User testing + Feedback + Quick iterations + Usability reports",
		duration: "2 weeks",
		color: "#ef4444",
		textColor: "#ffffff",
		icon: "test"
	}
];

function renderTimeline(project) {
	const months = getMonthsBetween(project.startDate, project.endDate);
	const phases = getPhaseTimeline(project);
	const startDate = dateFromISO(project.startDate);
	const endDate = dateFromISO(project.endDate);
	const startLabel = startDate instanceof Date && !isNaN(startDate) 
		? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(startDate)
		: "N/A";
	const endLabel = endDate instanceof Date && !isNaN(endDate)
		? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(endDate)
		: "N/A";
	
	// Calculate weeks for Gantt chart
	const weeks = computeWeeks(project);
	const totalWeeks = weeks.length;
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Project Timeline</h3>
				<div class="timeline-meta">
					<span class="muted">${startLabel} → ${endLabel}</span>
				</div>
			</div>
			
			<!-- Enhanced Gantt Chart Timeline -->
			<div class="timeline-enhanced-container">
				${months.length > 0 && totalWeeks > 0 ? `
					<div class="gantt-header">
						<div class="gantt-weeks-row">
							${months.map(month => {
								const monthWeeks = weeks.filter(w => {
									const weekStart = new Date(w.start);
									return weekStart.getMonth() === month.date.getMonth() && 
										   weekStart.getFullYear() === month.date.getFullYear();
								});
								const firstWeekIndex = weeks.findIndex(w => {
									const weekStart = new Date(w.start);
									return weekStart.getMonth() === month.date.getMonth() && 
										   weekStart.getFullYear() === month.date.getFullYear();
								});
								return `
									<div class="gantt-month-column">
										<div class="gantt-month-label">${escapeHtml(month.label.toUpperCase())}</div>
										<div class="gantt-week-labels">
											${monthWeeks.map((w, idx) => `
												<div class="gantt-week-label">WEEK ${String((firstWeekIndex + idx) + 1).padStart(2, '0')}</div>
											`).join('')}
										</div>
									</div>
								`;
							}).join('')}
						</div>
					</div>
					
					<div class="gantt-phases-container">
						${phases.map(phase => {
							const pos = calculatePhasePosition(phase, months, project);
							const phaseColors = {
								"Discovery": "#8b5cf6",
								"Design": "#fbbf24",
								"Development": "#f97316",
								"Testing": "#7c2d12",
								"Launch": "#ef4444"
							};
							const color = phaseColors[phase.name] || "#6b7280";
							const startLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(phase.startDate);
							const endLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(phase.endDate);
							return `
								<div class="gantt-phase-row">
									<div class="gantt-phase-label">${escapeHtml(phase.name)}</div>
									<div class="gantt-phase-bar-container">
										<div class="gantt-phase-bar" style="left: ${pos.left}%; width: ${pos.width}%; background: ${color};">
											<span class="gantt-phase-bar-text">${startLabel} - ${endLabel}</span>
										</div>
									</div>
								</div>
							`;
						}).join("")}
					</div>
				` : `
					<div class="timeline-empty">
						<p class="muted">Please set valid start and end dates to view the timeline.</p>
					</div>
				`}
			</div>
			
			<!-- Our Process Section -->
			<div class="process-section">
				<h3>Our Process</h3>
				<p class="section-subtitle">A structured approach to delivering exceptional results</p>
				<div class="process-phases-grid">
					${PROCESS_PHASES.map(phase => `
						<div class="process-phase-card" style="background: ${phase.color}; color: ${phase.textColor};">
							<div class="process-phase-header">
								<div class="process-phase-icon" style="color: ${phase.textColor};">${renderIcon(phase.icon, 'process-icon')}</div>
								<div class="process-phase-info">
									<div class="process-phase-category">${phase.category}</div>
									<div class="process-phase-name">${phase.name}</div>
								</div>
							</div>
							<div class="process-phase-duration">${phase.duration}</div>
							<div class="process-phase-activities">${escapeHtml(phase.activities)}</div>
						</div>
					`).join('')}
				</div>
			</div>
			
			<!-- Our Approach Section -->
			<div class="approach-section">
				<h3>Our Approach</h3>
				<p class="section-subtitle">Showcasing our expertise and methodology</p>
				<div class="approach-grid">
					<div class="approach-column">
						<div class="approach-item">
							<div class="approach-icon">${renderIcon('goals', 'approach-icon-svg')}</div>
							<h4>Goals</h4>
							<ul>
								<li>Fulfill our objectives as planned</li>
								<li>Present our project and receive feedback from colleagues</li>
								<li>Continuous learning and improvement</li>
							</ul>
						</div>
						
						<div class="approach-item">
							<div class="approach-icon">${renderIcon('roles', 'approach-icon-svg')}</div>
							<h4>Our Roles</h4>
							<ul>
								<li>Product Owner</li>
								<li>Product Designer</li>
								<li>UX Designer</li>
								<li>UX Writing (basic)</li>
								<li>Research Design</li>
								<li>UI Designer</li>
								<li>Motion Designer</li>
							</ul>
						</div>
					</div>
					
					<div class="approach-column">
						<div class="approach-item">
							<div class="approach-icon">${renderIcon('achievements', 'approach-icon-svg')}</div>
							<h4>Challenges & Achievements</h4>
							<ul>
								<li>Execute general roles but focused on each stage of the chosen framework</li>
								<li>Take charge of the entire design process, from understanding users to high-fidelity prototypes</li>
								<li>Team working, debating and generating agreements, enhancing resolution capacity</li>
								<li>Coordinate, prioritize and agree the roadmap to meet defined deadlines</li>
								<li>Identifying and solving usability problems in a swift and intuitive manner</li>
								<li>Feasibility, desirability and viability assessment</li>
								<li>Provide and request feedback on our designs</li>
								<li>Project management excellence</li>
							</ul>
						</div>
						
						<div class="approach-item">
							<div class="approach-icon">${renderIcon('frameworks', 'approach-icon-svg')}</div>
							<h4>Frameworks</h4>
							<ul>
								<li><strong>User Centered Design (UCD):</strong> Placing users at the heart of every decision</li>
								<li><strong>Design Thinking:</strong> We believe it's the best framework to approach all stages</li>
							</ul>
						</div>
					</div>
				</div>
			</div>
		</section>
	`;
}

// Assets page - Links and file uploads
const ASSET_CATEGORIES = ["Brand Identity", "SEO Analysis", "Figma Files", "Other Documents"];

function formatFileSize(bytes) {
	if (!bytes) return "0 B";
	const k = 1024;
	const sizes = ["B", "KB", "MB", "GB"];
	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return Math.round(bytes / Math.pow(k, i) * 100) / 100 + " " + sizes[i];
}

function renderAssets(project) {
	const assets = project.assets || [];
	const assetsByCategory = ASSET_CATEGORIES.reduce((acc, cat) => {
		acc[cat] = assets.filter(a => a.category === cat);
		return acc;
	}, {});
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Assets</h3>
				<div class="section-actions">
					<button class="btn" id="addLinkBtn">Add Link</button>
					<button class="btn primary" id="uploadFileBtn">Upload File</button>
					<input type="file" id="fileInput" multiple style="display: none;">
				</div>
			</div>
			<div class="assets-container">
				${ASSET_CATEGORIES.map(category => {
					const categoryAssets = assetsByCategory[category] || [];
					return `
						<div class="assets-category">
							<h4>${escapeHtml(category)}</h4>
							${categoryAssets.length > 0 ? `
								<div class="assets-list">
									${categoryAssets.map(asset => {
										if (asset.type === "link") {
											return `
												<div class="asset-item asset-link" data-asset-id="${asset.id}">
													<div class="asset-icon">🔗</div>
													<div class="asset-content">
														<div class="asset-label">${escapeHtml(asset.label)}</div>
														<a href="${escapeAttr(asset.url || "#")}" target="_blank" rel="noopener" class="asset-url">${escapeHtml(asset.url || "")}</a>
													</div>
													<div class="asset-actions">
														<button class="icon-btn-small" data-edit-asset="${asset.id}" title="Edit">✏️</button>
														<button class="icon-btn-small" data-delete-asset="${asset.id}" title="Delete">🗑️</button>
													</div>
												</div>
											`;
										} else {
											return `
												<div class="asset-item asset-file" data-asset-id="${asset.id}">
													<div class="asset-icon">📄</div>
													<div class="asset-content">
														<div class="asset-label">${escapeHtml(asset.label || asset.fileName || "Unnamed file")}</div>
														<div class="asset-meta">${escapeHtml(asset.fileName || "")} • ${formatFileSize(asset.fileSize || 0)}</div>
													</div>
													<div class="asset-actions">
														<button class="icon-btn-small" data-download-asset="${asset.id}" title="Download">⬇️</button>
														<button class="icon-btn-small" data-edit-asset="${asset.id}" title="Edit">✏️</button>
														<button class="icon-btn-small" data-delete-asset="${asset.id}" title="Delete">🗑️</button>
													</div>
												</div>
											`;
										}
									}).join("")}
								</div>
							` : `
								<p class="muted" style="padding: 12px;">No assets in this category</p>
							`}
						</div>
					`;
				}).join("")}
			</div>
		</section>
		<!-- Modal: Add/Edit Asset -->
		<div id="assetModal" class="modal" aria-hidden="true" role="dialog" aria-modal="true">
			<div class="modal-backdrop" data-close-asset-modal></div>
			<div class="modal-content" role="document">
				<header class="modal-header">
					<h2 id="assetModalTitle">Add Asset</h2>
					<button class="icon-btn" id="closeAssetModal" aria-label="Close">✕</button>
				</header>
				<div class="modal-body">
					<form id="assetForm">
						<label>
							<span>Label</span>
							<input type="text" id="assetLabel" required placeholder="e.g., Logo files, Brand guidelines">
						</label>
						<label>
							<span>Category</span>
							<select id="assetCategory" required>
								${ASSET_CATEGORIES.map(cat => `<option value="${escapeAttr(cat)}">${escapeHtml(cat)}</option>`).join("")}
							</select>
						</label>
						<div id="assetLinkFields">
							<label>
								<span>Google Drive Link (or any URL)</span>
								<input type="url" id="assetUrl" placeholder="https://drive.google.com/...">
							</label>
						</div>
						<div class="form-actions">
							<button type="button" class="btn" id="cancelAssetBtn">Cancel</button>
							<button type="submit" class="btn primary" id="saveAssetBtn">Save</button>
						</div>
					</form>
				</div>
			</div>
		</div>
	`;
	
	// Wire up event listeners
	const addLinkBtn = document.getElementById("addLinkBtn");
	const uploadFileBtn = document.getElementById("uploadFileBtn");
	const fileInput = document.getElementById("fileInput");
	const assetModal = document.getElementById("assetModal");
	const closeAssetModal = document.getElementById("closeAssetModal");
	const cancelAssetBtn = document.getElementById("cancelAssetBtn");
	const assetForm = document.getElementById("assetForm");
	const assetModalTitle = document.getElementById("assetModalTitle");
	const saveAssetBtn = document.getElementById("saveAssetBtn");
	
	let editingAssetId = null;
	let currentAssetType = "link";
	
	function openAssetModal(type = "link", asset = null) {
		currentAssetType = type;
		editingAssetId = asset ? asset.id : null;
		assetModal.setAttribute("aria-hidden", "false");
		assetModalTitle.textContent = editingAssetId ? "Edit Asset" : (type === "link" ? "Add Link" : "Add File");
		document.getElementById("assetLinkFields").style.display = type === "link" ? "block" : "none";
		
		if (asset) {
			document.getElementById("assetLabel").value = asset.label || "";
			document.getElementById("assetCategory").value = asset.category || ASSET_CATEGORIES[0];
			if (type === "link") {
				document.getElementById("assetUrl").value = asset.url || "";
			}
		} else {
			document.getElementById("assetForm").reset();
			document.getElementById("assetCategory").value = ASSET_CATEGORIES[0];
		}
	}
	
	function closeAssetModalFunc() {
		assetModal.setAttribute("aria-hidden", "true");
		editingAssetId = null;
		currentAssetType = "link";
	}
	
	async function saveAsset(label, category, url) {
		try {
			const current = await getCurrentProject();
			if (!current) return;
			
			const assets = current.assets || [];
			let updatedAssets;
			
			if (editingAssetId) {
				updatedAssets = assets.map(a => 
					a.id === editingAssetId 
						? { ...a, label, category, url }
						: a
				);
			} else {
				updatedAssets = [...assets, {
					id: uid(),
					type: "link",
					label,
					category,
					url
				}];
			}
			
			await saveAssets(project.id, updatedAssets);
			currentProjectCache = null; // Clear cache
			closeAssetModalFunc();
			const updated = await getCurrentProject();
			renderAssets(updated);
		} catch (error) {
			console.error('Error saving asset:', error);
			alert('Failed to save asset: ' + (error.message || 'Unknown error'));
		}
	}
	
	async function saveFileAsset(label, category, file) {
		if (file.size > 5 * 1024 * 1024) {
			alert("File size exceeds 5MB limit. Please use a smaller file or upload to Google Drive and add as a link.");
			return;
		}
		
		const reader = new FileReader();
		reader.onload = async (e) => {
			try {
				const base64 = e.target.result;
				const current = await getCurrentProject();
				if (!current) return;
				
				const assets = current.assets || [];
				let updatedAssets;
				
				if (editingAssetId) {
					updatedAssets = assets.map(a => 
						a.id === editingAssetId 
							? { ...a, label, category, fileName: file.name, fileSize: file.size, fileData: base64, mimeType: file.type }
							: a
					);
				} else {
					updatedAssets = [...assets, {
						id: uid(),
						type: "file",
						label: label || file.name,
						category,
						fileName: file.name,
						fileSize: file.size,
						fileData: base64,
						mimeType: file.type
					}];
				}
				
				await saveAssets(project.id, updatedAssets);
				currentProjectCache = null; // Clear cache
				closeAssetModalFunc();
				const updated = await getCurrentProject();
				renderAssets(updated);
			} catch (error) {
				console.error('Error saving file asset:', error);
				alert('Failed to save file: ' + (error.message || 'Unknown error'));
			}
		};
		reader.readAsDataURL(file);
	}
	
	addLinkBtn?.addEventListener("click", () => openAssetModal("link", null));
	uploadFileBtn?.addEventListener("click", () => fileInput.click());
	fileInput?.addEventListener("change", async (e) => {
		const files = Array.from(e.target.files || []);
		if (files.length === 0) return;
		
		for (const file of files) {
			if (file.size > 5 * 1024 * 1024) {
				alert(`File "${file.name}" exceeds 5MB limit. Skipping.`);
				continue;
			}
			
			const reader = new FileReader();
			reader.onload = async (event) => {
				try {
					const base64 = event.target.result;
					const current = await getCurrentProject();
					if (!current) return;
					
					const assets = current.assets || [];
					const updatedAssets = [...assets, {
						id: uid(),
						type: "file",
						label: file.name,
						category: ASSET_CATEGORIES[0],
						fileName: file.name,
						fileSize: file.size,
						fileData: base64,
						mimeType: file.type
					}];
					
					await saveAssets(project.id, updatedAssets);
					currentProjectCache = null; // Clear cache
					const updated = await getCurrentProject();
					renderAssets(updated);
				} catch (error) {
					console.error('Error uploading file:', error);
					alert('Failed to upload file: ' + (error.message || 'Unknown error'));
				}
			};
			reader.readAsDataURL(file);
		}
		e.target.value = "";
	});
	
	closeAssetModal?.addEventListener("click", closeAssetModalFunc);
	cancelAssetBtn?.addEventListener("click", closeAssetModalFunc);
	assetModal?.addEventListener("click", (e) => {
		if (e.target && (e.target).hasAttribute && (e.target).hasAttribute("data-close-asset-modal")) {
			closeAssetModalFunc();
		}
	});
	
	assetForm?.addEventListener("submit", async (e) => {
		e.preventDefault();
		const label = document.getElementById("assetLabel").value.trim();
		const category = document.getElementById("assetCategory").value;
		
		if (currentAssetType === "link") {
			const url = document.getElementById("assetUrl").value.trim();
			if (!label || !url) {
				alert("Please provide both label and URL.");
				return;
			}
			await saveAsset(label, category, url);
		} else {
			// Editing file - update label and category only
			if (!label) {
				alert("Please provide a label.");
				return;
			}
			try {
				const current = await getCurrentProject();
				if (!current) return;
				
				const assets = current.assets || [];
				const updatedAssets = assets.map(a => 
					a.id === editingAssetId 
						? { ...a, label, category }
						: a
				);
				
				await saveAssets(project.id, updatedAssets);
				currentProjectCache = null; // Clear cache
				closeAssetModalFunc();
				const updated = await getCurrentProject();
				renderAssets(updated);
			} catch (error) {
				console.error('Error updating asset:', error);
				alert('Failed to update asset: ' + (error.message || 'Unknown error'));
			}
		}
	});
	
	// Edit/Delete handlers
	document.querySelectorAll("[data-edit-asset]").forEach(btn => {
		btn.addEventListener("click", () => {
			const assetId = btn.getAttribute("data-edit-asset");
			const asset = assets.find(a => a.id === assetId);
			if (asset) {
				openAssetModal(asset.type, asset);
			}
		});
	});
	
	document.querySelectorAll("[data-delete-asset]").forEach(btn => {
		btn.addEventListener("click", async () => {
			const assetId = btn.getAttribute("data-delete-asset");
			if (confirm("Delete this asset?")) {
				try {
					const current = await getCurrentProject();
					if (!current) return;
					
					const assets = (current.assets || []).filter(a => a.id !== assetId);
					await saveAssets(project.id, assets);
					currentProjectCache = null; // Clear cache
					const updated = await getCurrentProject();
					renderAssets(updated);
				} catch (error) {
					console.error('Error deleting asset:', error);
					alert('Failed to delete asset: ' + (error.message || 'Unknown error'));
				}
			}
		});
	});
	
	document.querySelectorAll("[data-download-asset]").forEach(btn => {
		btn.addEventListener("click", () => {
			const assetId = btn.getAttribute("data-download-asset");
			const asset = assets.find(a => a.id === assetId && a.type === "file");
			if (asset && asset.fileData) {
				const byteCharacters = atob(asset.fileData.split(",")[1]);
				const byteNumbers = new Array(byteCharacters.length);
				for (let i = 0; i < byteCharacters.length; i++) {
					byteNumbers[i] = byteCharacters.charCodeAt(i);
				}
				const byteArray = new Uint8Array(byteNumbers);
				const blob = new Blob([byteArray], { type: asset.mimeType || "application/octet-stream" });
				const url = URL.createObjectURL(blob);
				const a = document.createElement("a");
				a.href = url;
				a.download = asset.fileName || "download";
				document.body.appendChild(a);
				a.click();
				document.body.removeChild(a);
				URL.revokeObjectURL(url);
			}
		});
	});
}

// Sitemap page - XML upload and visualization
function parseSitemapXML(xmlText) {
	try {
		const parser = new DOMParser();
		const xmlDoc = parser.parseFromString(xmlText, "text/xml");
		
		// Check for parsing errors
		const parserError = xmlDoc.querySelector("parsererror");
		if (parserError) {
			throw new Error("Invalid XML format");
		}
		
		const urls = [];
		const urlElements = xmlDoc.querySelectorAll("url");
		
		urlElements.forEach(urlEl => {
			const loc = urlEl.querySelector("loc")?.textContent?.trim();
			if (!loc) return;
			
			urls.push({
				loc,
				lastmod: urlEl.querySelector("lastmod")?.textContent?.trim(),
				changefreq: urlEl.querySelector("changefreq")?.textContent?.trim(),
				priority: urlEl.querySelector("priority")?.textContent?.trim()
			});
		});
		
		// Also check for sitemapindex format
		if (urls.length === 0) {
			const sitemapElements = xmlDoc.querySelectorAll("sitemap");
			sitemapElements.forEach(sitemapEl => {
				const loc = sitemapEl.querySelector("loc")?.textContent?.trim();
				if (loc) {
					urls.push({ loc, type: "sitemap" });
				}
			});
		}
		
		return urls;
	} catch (err) {
		throw new Error("Failed to parse sitemap: " + err.message);
	}
}

function buildUrlTree(urls) {
	const tree = {};
	
	urls.forEach(url => {
		try {
			const urlObj = new URL(url.loc);
			const pathParts = urlObj.pathname.split("/").filter(p => p);
			const domain = urlObj.origin;
			
			if (!tree[domain]) {
				tree[domain] = { children: {}, urls: [] };
			}
			
			let current = tree[domain];
			pathParts.forEach((part, idx) => {
				if (!current.children[part]) {
					current.children[part] = { children: {}, urls: [] };
				}
				current = current.children[part];
			});
			
			current.urls.push(url);
		} catch {
			// Invalid URL, add to root
			if (!tree["_invalid"]) {
				tree["_invalid"] = { children: {}, urls: [] };
			}
			tree["_invalid"].urls.push(url);
		}
	});
	
	return tree;
}

function renderSitemapTree(node, depth = 0, domain = "") {
	if (!node) return "";
	
	let html = "";
	const indent = depth * 20;
	
	// Render URLs at this level
	if (node.urls && node.urls.length > 0) {
		node.urls.forEach(url => {
			html += `
				<div class="sitemap-item" style="padding-left: ${indent}px;">
					<div class="sitemap-url">
						<a href="${escapeAttr(url.loc)}" target="_blank" rel="noopener" class="sitemap-link">${escapeHtml(url.loc)}</a>
						${url.lastmod ? `<span class="sitemap-meta">Last mod: ${escapeHtml(url.lastmod)}</span>` : ""}
						${url.changefreq ? `<span class="sitemap-meta">Freq: ${escapeHtml(url.changefreq)}</span>` : ""}
						${url.priority ? `<span class="sitemap-meta">Priority: ${escapeHtml(url.priority)}</span>` : ""}
					</div>
				</div>
			`;
		});
	}
	
	// Render children
	const children = Object.keys(node.children || {}).sort();
	children.forEach(key => {
		html += `
			<div class="sitemap-folder" style="padding-left: ${indent}px;">
				<div class="sitemap-folder-header">
					<span class="sitemap-folder-icon">📁</span>
					<span class="sitemap-folder-name">${escapeHtml(key)}</span>
				</div>
			</div>
		`;
		html += renderSitemapTree(node.children[key], depth + 1, domain);
	});
	
	return html;
}

// Convert tree structure to visual nodes
function treeToNodes(tree, baseUrl = '') {
	const nodes = [];
	const edges = [];
	let nodeId = 0;
	
	function processNode(node, parentId = null, path = '', depth = 0) {
		const id = nodeId++;
		const url = baseUrl + path;
		const label = path.split('/').pop() || 'Home' || baseUrl;
		
		nodes.push({
			id,
			label: label.length > 30 ? label.substring(0, 27) + '...' : label,
			fullLabel: label,
			url: url || baseUrl,
			x: depth * 250 + 100,
			y: nodes.length * 120 + 100,
			parentId,
			depth
		});
		
		if (parentId !== null) {
			edges.push({ from: parentId, to: id });
		}
		
		// Process URLs at this level
		if (node.urls && node.urls.length > 0) {
			node.urls.forEach((urlObj, idx) => {
				const urlId = nodeId++;
				const urlPath = urlObj.loc;
				const urlLabel = urlPath.split('/').pop() || urlPath;
				
				nodes.push({
					id: urlId,
					label: urlLabel.length > 30 ? urlLabel.substring(0, 27) + '...' : urlLabel,
					fullLabel: urlLabel,
					url: urlPath,
					x: (depth + 1) * 250 + 100,
					y: (nodes.length + idx) * 120 + 100,
					parentId: id,
					depth: depth + 1,
					isPage: true
				});
				
				edges.push({ from: id, to: urlId });
			});
		}
		
		// Process children
		Object.keys(node.children || {}).forEach(key => {
			processNode(node.children[key], id, path + '/' + key, depth + 1);
		});
	}
	
	Object.keys(tree).forEach(domain => {
		if (domain === "_invalid") return;
		const domainNode = tree[domain];
		processNode(domainNode, null, '', 0);
	});
	
	return { nodes, edges };
}

// Convert nodes back to URL array
function nodesToUrls(nodes, edges) {
	const urls = [];
	const nodeMap = new Map();
	
	// Build node map
	nodes.forEach(node => {
		nodeMap.set(node.id, node);
	});
	
	// Collect all page nodes (nodes with URLs)
	nodes.forEach(node => {
		if (node.url && node.isPage) {
			urls.push({ loc: node.url });
		}
	});
	
	// If no page nodes, collect all nodes with URLs
	if (urls.length === 0) {
		nodes.forEach(node => {
			if (node.url) {
				urls.push({ loc: node.url });
			}
		});
	}
	
	return urls;
}

// Auto-layout nodes in hierarchical structure
function autoLayoutNodes(nodes, edges) {
	const nodeMap = new Map(nodes.map(n => [n.id, n]));
	const childrenMap = new Map();
	
	// Build children map
	edges.forEach(edge => {
		if (!childrenMap.has(edge.from)) {
			childrenMap.set(edge.from, []);
		}
		childrenMap.get(edge.from).push(edge.to);
	});
	
	// Find root nodes
	const rootNodes = nodes.filter(n => !edges.some(e => e.to === n.id));
	
	let yOffset = 100;
	
	function layoutNode(nodeId, x, y) {
		const node = nodeMap.get(nodeId);
		if (!node) return y;
		
		node.x = x;
		node.y = y;
		
		const children = childrenMap.get(nodeId) || [];
		let currentY = y + 150;
		
		children.forEach(childId => {
			currentY = layoutNode(childId, x + 250, currentY);
		});
		
		return Math.max(y + 150, currentY);
	}
	
	rootNodes.forEach((root, idx) => {
		yOffset = layoutNode(root.id, 100, yOffset + (idx * 200));
	});
	
	return nodes;
}

function renderSitemap(project) {
	const sitemap = project.sitemap;
	const hasSitemap = sitemap && sitemap.urls && sitemap.urls.length > 0;
	
	// Convert to visual nodes if sitemap exists
	let visualData = { nodes: [], edges: [] };
	if (hasSitemap) {
		const tree = buildUrlTree(sitemap.urls);
		visualData = treeToNodes(tree);
		visualData.nodes = autoLayoutNodes(visualData.nodes, visualData.edges);
	}
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Sitemap</h3>
				<div class="section-actions">
					<button class="btn" id="addPageBtn">+ Add Page</button>
					<label for="sitemapFileInput" class="btn" style="cursor: pointer; margin: 0;">
						Upload XML
						<input type="file" id="sitemapFileInput" accept=".xml" style="display: none;">
					</label>
					<button class="btn" id="exportXmlBtn" ${visualData.nodes.length === 0 ? 'disabled' : ''}>Export XML</button>
					${hasSitemap ? `<button class="btn" id="clearSitemapBtn">Clear</button>` : ""}
				</div>
			</div>
			
			<div class="sitemap-visual-container">
				<div class="sitemap-toolbar">
					<div class="sitemap-stats">
						<span class="stat-badge">${visualData.nodes.length} Pages</span>
					</div>
					<div class="sitemap-controls">
						<button class="btn-icon" id="zoomInBtn" title="Zoom In">+</button>
						<button class="btn-icon" id="zoomOutBtn" title="Zoom Out">−</button>
						<button class="btn-icon" id="fitToScreenBtn" title="Fit to Screen">⌂</button>
						<button class="btn-icon" id="autoLayoutBtn" title="Auto Layout">⟲</button>
					</div>
				</div>
				
				<div class="sitemap-canvas-wrapper" id="sitemapCanvasWrapper">
					<svg class="sitemap-lines" id="sitemapLines"></svg>
					<div class="sitemap-nodes" id="sitemapNodes"></div>
				</div>
			</div>
		</section>
		
		<!-- Modal: Add/Edit Page -->
		<div id="pageModal" class="modal" aria-hidden="true">
			<div class="modal-backdrop" data-close-page-modal></div>
			<div class="modal-content">
				<header class="modal-header">
					<h2 id="pageModalTitle">Add Page</h2>
					<button class="icon-btn" id="closePageModal" aria-label="Close">✕</button>
				</header>
				<div class="modal-body">
					<form id="pageForm">
						<label>
							<span>Page Name</span>
							<input type="text" id="pageName" required placeholder="e.g., Home, About Us">
						</label>
						<label>
							<span>URL</span>
							<input type="url" id="pageUrl" required placeholder="https://example.com/page">
						</label>
						<label>
							<span>Parent Page (optional)</span>
							<select id="pageParent">
								<option value="">-- None (Root) --</option>
								${visualData.nodes.map(n => `<option value="${n.id}">${escapeHtml(n.fullLabel)}</option>`).join('')}
							</select>
						</label>
						<div class="form-actions">
							<button type="button" class="btn" id="cancelPageBtn">Cancel</button>
							<button type="submit" class="btn primary" id="savePageBtn">Save</button>
						</div>
					</form>
				</div>
			</div>
		</div>
	`;
	
	// Initialize visual sitemap
	initVisualSitemap(visualData, project);
}

let sitemapState = {
	nodes: [],
	edges: [],
	zoom: 1,
	panX: 0,
	panY: 0,
	isDragging: false,
	dragNode: null,
	dragOffset: { x: 0, y: 0 },
	currentProject: null
};

function initVisualSitemap(visualData, project) {
	sitemapState.nodes = visualData.nodes || [];
	sitemapState.edges = visualData.edges || [];
	sitemapState.currentProject = project;
	
	renderSitemapNodes();
	renderSitemapLines();
	setupSitemapInteractions();
	setupSitemapEventListeners(project);
}

function renderSitemapNodes() {
	const container = document.getElementById('sitemapNodes');
	if (!container) return;
	
	container.innerHTML = sitemapState.nodes.map(node => `
		<div class="sitemap-node ${node.isPage ? 'sitemap-node-page' : 'sitemap-node-folder'}" 
		     data-node-id="${node.id}"
		     style="left: ${node.x}px; top: ${node.y}px; transform: scale(${sitemapState.zoom});">
			<div class="sitemap-node-content">
				<div class="sitemap-node-label">${escapeHtml(node.label)}</div>
				${node.url ? `<div class="sitemap-node-url">${escapeHtml(node.url.length > 40 ? node.url.substring(0, 37) + '...' : node.url)}</div>` : ''}
			</div>
			<div class="sitemap-node-actions">
				<button class="sitemap-node-btn" data-edit-node="${node.id}" title="Edit">✏️</button>
				<button class="sitemap-node-btn" data-delete-node="${node.id}" title="Delete">🗑️</button>
			</div>
		</div>
	`).join('');
}

function renderSitemapLines() {
	const svg = document.getElementById('sitemapLines');
	if (!svg) return;
	
	// Clear existing lines
	svg.innerHTML = '';
	
	// Set SVG size to cover all nodes
	const wrapper = document.getElementById('sitemapCanvasWrapper');
	if (wrapper) {
		if (sitemapState.nodes.length > 0) {
			const maxX = Math.max(...sitemapState.nodes.map(n => n.x), 0) + 300;
			const maxY = Math.max(...sitemapState.nodes.map(n => n.y), 0) + 150;
			svg.setAttribute('width', Math.max(wrapper.offsetWidth, maxX));
			svg.setAttribute('height', Math.max(wrapper.offsetHeight, maxY));
		} else {
			svg.setAttribute('width', wrapper.offsetWidth);
			svg.setAttribute('height', wrapper.offsetHeight);
		}
	}
	
	sitemapState.edges.forEach(edge => {
		const fromNode = sitemapState.nodes.find(n => n.id === edge.from);
		const toNode = sitemapState.nodes.find(n => n.id === edge.to);
		
		if (!fromNode || !toNode) return;
		
		const x1 = fromNode.x + 120; // Center of node
		const y1 = fromNode.y + 40;
		const x2 = toNode.x + 120;
		const y2 = toNode.y + 40;
		
		const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
		line.setAttribute('x1', x1);
		line.setAttribute('y1', y1);
		line.setAttribute('x2', x2);
		line.setAttribute('y2', y2);
		line.setAttribute('stroke', 'var(--border)');
		line.setAttribute('stroke-width', '2');
		line.setAttribute('marker-end', 'url(#arrowhead)');
		
		svg.appendChild(line);
	});
	
	// Add arrow marker if not exists
	if (!svg.querySelector('#arrowhead')) {
		const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
		const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
		marker.setAttribute('id', 'arrowhead');
		marker.setAttribute('markerWidth', '10');
		marker.setAttribute('markerHeight', '10');
		marker.setAttribute('refX', '9');
		marker.setAttribute('refY', '3');
		marker.setAttribute('orient', 'auto');
		const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
		polygon.setAttribute('points', '0 0, 10 3, 0 6');
		polygon.setAttribute('fill', 'var(--border)');
		marker.appendChild(polygon);
		defs.appendChild(marker);
		svg.appendChild(defs);
	}
}

function setupSitemapInteractions() {
	const nodes = document.querySelectorAll('.sitemap-node');
	
	nodes.forEach(nodeEl => {
		// Drag functionality
		nodeEl.addEventListener('mousedown', (e) => {
			if (e.target.closest('.sitemap-node-btn')) return;
			
			const nodeId = parseInt(nodeEl.dataset.nodeId);
			const node = sitemapState.nodes.find(n => n.id === nodeId);
			if (!node) return;
			
			const wrapper = document.getElementById('sitemapCanvasWrapper');
			const rect = wrapper ? wrapper.getBoundingClientRect() : { left: 0, top: 0 };
			
			sitemapState.isDragging = true;
			sitemapState.dragNode = node;
			sitemapState.dragOffset.x = e.clientX - rect.left - node.x;
			sitemapState.dragOffset.y = e.clientY - rect.top - node.y;
			
			nodeEl.style.cursor = 'grabbing';
			e.preventDefault();
		});
	});
	
	// Edit/Delete buttons
	document.querySelectorAll('[data-edit-node]').forEach(btn => {
		btn.addEventListener('click', (e) => {
			const nodeId = parseInt(btn.dataset.editNode);
			openPageModal(nodeId);
		});
	});
	
	document.querySelectorAll('[data-delete-node]').forEach(btn => {
		btn.addEventListener('click', (e) => {
			const nodeId = parseInt(btn.dataset.deleteNode);
			deleteNode(nodeId);
		});
	});
	
	// Global mouse events for dragging
	document.addEventListener('mousemove', (e) => {
		if (sitemapState.isDragging && sitemapState.dragNode) {
			const wrapper = document.getElementById('sitemapCanvasWrapper');
			if (wrapper) {
				const rect = wrapper.getBoundingClientRect();
				sitemapState.dragNode.x = e.clientX - rect.left - sitemapState.dragOffset.x;
				sitemapState.dragNode.y = e.clientY - rect.top - sitemapState.dragOffset.y;
			} else {
				sitemapState.dragNode.x = e.clientX - sitemapState.dragOffset.x;
				sitemapState.dragNode.y = e.clientY - sitemapState.dragOffset.y;
			}
			renderSitemapNodes();
			renderSitemapLines();
		}
	});
	
	document.addEventListener('mouseup', () => {
		if (sitemapState.isDragging) {
			sitemapState.isDragging = false;
			sitemapState.dragNode = null;
			document.querySelectorAll('.sitemap-node').forEach(n => n.style.cursor = 'grab');
			saveSitemapState();
		}
	});
}

function setupSitemapEventListeners(project) {
	// Add page button
	document.getElementById('addPageBtn')?.addEventListener('click', () => {
		openPageModal(null);
	});
	
	// Zoom controls
	document.getElementById('zoomInBtn')?.addEventListener('click', () => {
		sitemapState.zoom = Math.min(sitemapState.zoom + 0.1, 2);
		renderSitemapNodes();
	});
	
	document.getElementById('zoomOutBtn')?.addEventListener('click', () => {
		sitemapState.zoom = Math.max(sitemapState.zoom - 0.1, 0.5);
		renderSitemapNodes();
	});
	
	document.getElementById('fitToScreenBtn')?.addEventListener('click', () => {
		sitemapState.zoom = 1;
		renderSitemapNodes();
	});
	
	document.getElementById('autoLayoutBtn')?.addEventListener('click', () => {
		sitemapState.nodes = autoLayoutNodes(sitemapState.nodes, sitemapState.edges);
		renderSitemapNodes();
		renderSitemapLines();
		saveSitemapState();
	});
	
	// XML Upload
	const fileInput = document.getElementById('sitemapFileInput');
	fileInput?.addEventListener('change', async (e) => {
		const file = e.target.files?.[0];
		if (!file) return;
		
		if (!file.name.toLowerCase().endsWith('.xml')) {
			alert('Please upload an XML file.');
			e.target.value = '';
			return;
		}
		
		const reader = new FileReader();
		reader.onload = async (event) => {
			try {
				const urls = parseSitemapXML(event.target.result);
				if (urls.length === 0) {
					alert('No URLs found in sitemap file.');
					return;
				}
				
				const tree = buildUrlTree(urls);
				const visualData = treeToNodes(tree);
				sitemapState.nodes = autoLayoutNodes(visualData.nodes, visualData.edges);
				sitemapState.edges = visualData.edges;
				
				renderSitemapNodes();
				renderSitemapLines();
				saveSitemapState();
			} catch (err) {
				console.error('Error parsing sitemap:', err);
				alert('Error parsing sitemap: ' + err.message);
			}
		};
		reader.readAsText(file);
		e.target.value = '';
	});
	
	// Export XML
	document.getElementById('exportXmlBtn')?.addEventListener('click', () => {
		exportSitemapToXML();
	});
	
	// Clear
	document.getElementById('clearSitemapBtn')?.addEventListener('click', async () => {
		if (confirm('Clear sitemap data?')) {
			try {
				await saveSitemap(project.id, { urls: [], lastModified: null });
				sitemapState.nodes = [];
				sitemapState.edges = [];
				renderSitemapNodes();
				renderSitemapLines();
				currentProjectCache = null;
				const updated = await getCurrentProject();
				renderSitemap(updated);
			} catch (error) {
				console.error('Error clearing sitemap:', error);
				alert('Failed to clear sitemap: ' + (error.message || 'Unknown error'));
			}
		}
	});
	
	// Page modal
	setupPageModal(project);
}

function openPageModal(nodeId = null) {
	const modal = document.getElementById('pageModal');
	const form = document.getElementById('pageForm');
	const title = document.getElementById('pageModalTitle');
	const nameInput = document.getElementById('pageName');
	const urlInput = document.getElementById('pageUrl');
	const parentSelect = document.getElementById('pageParent');
	
	if (nodeId) {
		const node = sitemapState.nodes.find(n => n.id === nodeId);
		if (node) {
			title.textContent = 'Edit Page';
			nameInput.value = node.fullLabel;
			urlInput.value = node.url || '';
			parentSelect.value = node.parentId || '';
			form.dataset.nodeId = nodeId;
		}
	} else {
		title.textContent = 'Add Page';
		form.reset();
		delete form.dataset.nodeId;
	}
	
	// Update parent options
	parentSelect.innerHTML = '<option value="">-- None (Root) --</option>' +
		sitemapState.nodes
			.filter(n => !n.id || n.id !== parseInt(form.dataset.nodeId || '0'))
			.map(n => `<option value="${n.id}">${escapeHtml(n.fullLabel)}</option>`)
			.join('');
	
	modal.setAttribute('aria-hidden', 'false');
}

function setupPageModal(project) {
	const modal = document.getElementById('pageModal');
	const form = document.getElementById('pageForm');
	const closeBtn = document.getElementById('closePageModal');
	const cancelBtn = document.getElementById('cancelPageBtn');
	const backdrop = document.querySelector('[data-close-page-modal]');
	
	const closeModal = () => {
		modal.setAttribute('aria-hidden', 'true');
		form.reset();
	};
	
	closeBtn?.addEventListener('click', closeModal);
	cancelBtn?.addEventListener('click', closeModal);
	backdrop?.addEventListener('click', closeModal);
	
	form?.addEventListener('submit', async (e) => {
		e.preventDefault();
		
		const nodeId = form.dataset.nodeId ? parseInt(form.dataset.nodeId) : null;
		const name = document.getElementById('pageName').value.trim();
		const url = document.getElementById('pageUrl').value.trim();
		const parentId = document.getElementById('pageParent').value ? parseInt(document.getElementById('pageParent').value) : null;
		
		if (nodeId) {
			// Update existing node
			const node = sitemapState.nodes.find(n => n.id === nodeId);
			if (node) {
				node.fullLabel = name;
				node.label = name.length > 30 ? name.substring(0, 27) + '...' : name;
				node.url = url;
				
				// Update parent relationship
				if (node.parentId !== parentId) {
					// Remove old edge
					sitemapState.edges = sitemapState.edges.filter(e => !(e.from === node.parentId && e.to === nodeId));
					
					// Add new edge
					if (parentId !== null) {
						node.parentId = parentId;
						sitemapState.edges.push({ from: parentId, to: nodeId });
					} else {
						node.parentId = null;
					}
				}
			}
		} else {
			// Create new node
			const newNodeId = Math.max(...sitemapState.nodes.map(n => n.id), 0) + 1;
			const newNode = {
				id: newNodeId,
				label: name.length > 30 ? name.substring(0, 27) + '...' : name,
				fullLabel: name,
				url: url,
				x: 200,
				y: sitemapState.nodes.length * 120 + 100,
				parentId: parentId,
				depth: parentId ? (sitemapState.nodes.find(n => n.id === parentId)?.depth || 0) + 1 : 0,
				isPage: true
			};
			
			sitemapState.nodes.push(newNode);
			
			if (parentId !== null) {
				sitemapState.edges.push({ from: parentId, to: newNodeId });
			}
		}
		
		renderSitemapNodes();
		renderSitemapLines();
		saveSitemapState();
		closeModal();
	});
}

function deleteNode(nodeId) {
	if (!confirm('Delete this page?')) return;
	
	// Remove node
	sitemapState.nodes = sitemapState.nodes.filter(n => n.id !== nodeId);
	
	// Remove edges
	sitemapState.edges = sitemapState.edges.filter(e => e.from !== nodeId && e.to !== nodeId);
	
	// Remove children recursively
	const children = sitemapState.edges.filter(e => e.from === nodeId).map(e => e.to);
	children.forEach(childId => deleteNode(childId));
	
	renderSitemapNodes();
	renderSitemapLines();
	saveSitemapState();
}

async function saveSitemapState() {
	if (!sitemapState.currentProject) return;
	
	try {
		const urls = nodesToUrls(sitemapState.nodes, sitemapState.edges);
		const sitemapData = {
			urls,
			lastModified: new Date().toISOString().split('T')[0]
		};
		
		await saveSitemap(sitemapState.currentProject.id, sitemapData);
		currentProjectCache = null;
	} catch (error) {
		console.error('Error saving sitemap:', error);
	}
}

function exportSitemapToXML() {
	const urls = nodesToUrls(sitemapState.nodes, sitemapState.edges);
	
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url>
    <loc>${escapeHtml(url.loc)}</loc>
    ${url.lastmod ? `<lastmod>${escapeHtml(url.lastmod)}</lastmod>` : ''}
    ${url.changefreq ? `<changefreq>${escapeHtml(url.changefreq)}</changefreq>` : ''}
    ${url.priority ? `<priority>${escapeHtml(url.priority)}</priority>` : ''}
  </url>`).join('\n')}
</urlset>`;
	
	const blob = new Blob([xml], { type: 'application/xml' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = 'sitemap.xml';
	a.click();
	URL.revokeObjectURL(url);
}

// Overview page - Main dashboard
async function renderOverview(project) {
	const userRole = getCurrentUserRole();
	const isAdminUser = userRole === "admin";
	project = await ensureProjectTasks({ ...project });
	const { totals } = computeTaskStats(project);
	const overallPct = pct(totals.done, totals.total);
	const budgetTotal = Number(project.hourlyRate || 0) * Number(project.estimatedHours || 0);
	const hoursUsed = Number(project.hoursUsed || 0);
	const hoursRemaining = Math.max(0, Number(project.estimatedHours || 0) - hoursUsed);
	const budgetUsed = hoursUsed * Number(project.hourlyRate || 0);
	const budgetRemaining = budgetTotal - budgetUsed;
	const durationDays = formatDaysBetween(project.startDate, project.endDate);
	const today = new Date();
	const startDate = dateFromISO(project.startDate);
	const endDate = dateFromISO(project.endDate);
	const daysElapsed = Math.max(0, Math.ceil((today - startDate) / (1000 * 60 * 60 * 24)));
	const daysRemaining = Math.max(0, Math.ceil((endDate - today) / (1000 * 60 * 60 * 24)));
	const currentPhase = project.currentPhase || "Planning";
	const projectStatus = project.projectStatus || "active";
	
	// Calculate weeks into project
	const totalWeeks = computeWeeks(project).length;
	const currentWeek = Math.min(Math.ceil(daysElapsed / 7), totalWeeks);
	
	// Status badge
	const statusBadge = projectStatus === 'active' ? 'On Track' : 
	                   projectStatus === 'completed' ? 'Completed' : 
	                   projectStatus === 'on_hold' ? 'On Hold' : 'Draft';
	const statusClass = projectStatus === 'active' ? 'ok' : 
	                   projectStatus === 'completed' ? 'ok' : 
	                   projectStatus === 'on_hold' ? 'warning' : 'muted';
	
	if (isAdminUser) {
		// Admin Overview
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="section-header">
					<div>
						<h2 style="margin:0;">${escapeHtml(project.companyName)}</h2>
						<p class="muted" style="margin:4px 0 0 0;">${escapeHtml(project.projectScope)}</p>
					</div>
					<div class="section-actions">
						<span class="chip ${statusClass}">${statusBadge}</span>
					</div>
				</div>
				
				<div class="overview-grid">
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Current Phase</h3>
						</div>
						<div class="overview-card-body">
							<div class="phase-indicator">
								<div class="phase-name">${escapeHtml(currentPhase)}</div>
								<div class="phase-meta">Week ${currentWeek} of ${totalWeeks}</div>
							</div>
						</div>
					</div>
					
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Overall Progress</h3>
						</div>
						<div class="overview-card-body">
							<div class="progress-large">
								<div class="progress-bar" style="width:${overallPct}%"></div>
							</div>
							<div class="progress-label">${overallPct}% Complete</div>
							<div class="progress-sub">${totals.done} of ${totals.total} tasks completed</div>
						</div>
					</div>
					
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Quick Stats</h3>
						</div>
						<div class="overview-card-body">
							<div class="stat-row">
								<span class="stat-label">Total Hours:</span>
								<span class="stat-value">${Number(project.estimatedHours || 0).toLocaleString()}h</span>
							</div>
							<div class="stat-row">
								<span class="stat-label">Hours Used:</span>
								<span class="stat-value">${hoursUsed.toLocaleString()}h</span>
							</div>
							<div class="stat-row">
								<span class="stat-label">Hours Remaining:</span>
								<span class="stat-value">${hoursRemaining.toLocaleString()}h</span>
							</div>
							<div class="stat-row">
								<span class="stat-label">Budget Remaining:</span>
								<span class="stat-value">${formatCurrency(budgetRemaining)}</span>
							</div>
						</div>
					</div>
					
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Timeline</h3>
						</div>
						<div class="overview-card-body">
							<div class="timeline-info">
								<div class="timeline-item">
									<span class="timeline-label">Start:</span>
									<span class="timeline-value">${escapeHtml(project.startDate)}</span>
								</div>
								<div class="timeline-item">
									<span class="timeline-label">End:</span>
									<span class="timeline-value">${escapeHtml(project.endDate)}</span>
								</div>
								<div class="timeline-item">
									<span class="timeline-label">Days Elapsed:</span>
									<span class="timeline-value">${daysElapsed}</span>
								</div>
								<div class="timeline-item">
									<span class="timeline-label">Days Remaining:</span>
									<span class="timeline-value">${daysRemaining}</span>
								</div>
							</div>
						</div>
					</div>
				</div>
				
				<div class="overview-actions">
					<a href="#/timeline" class="btn">View Timeline</a>
					<a href="#/status" class="btn">View Status</a>
					<a href="#/tasks" class="btn">View Tasks</a>
					<a href="#/financials" class="btn">View Financials</a>
				</div>
			</section>
		`;
	} else {
		// Client Overview
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="section-header">
					<div>
						<h2 style="margin:0;">${escapeHtml(project.companyName)}</h2>
						<p class="muted" style="margin:4px 0 0 0;">${escapeHtml(project.projectScope)}</p>
					</div>
				</div>
				
				<div class="overview-grid">
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Current Phase</h3>
						</div>
						<div class="overview-card-body">
							<div class="phase-indicator">
								<div class="phase-name">${escapeHtml(currentPhase)}</div>
								<div class="phase-meta">We're currently in the ${escapeHtml(currentPhase)} phase</div>
							</div>
						</div>
					</div>
					
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Project Progress</h3>
						</div>
						<div class="overview-card-body">
							<div class="progress-large">
								<div class="progress-bar" style="width:${overallPct}%"></div>
							</div>
							<div class="progress-label">${overallPct}% Complete</div>
							<div class="progress-sub">${totals.done} of ${totals.total} tasks completed</div>
						</div>
					</div>
					
					<div class="overview-card">
						<div class="overview-card-header">
							<h3>Timeline</h3>
						</div>
						<div class="overview-card-body">
							<div class="timeline-info">
								<div class="timeline-item">
									<span class="timeline-label">Started:</span>
									<span class="timeline-value">${escapeHtml(project.startDate)}</span>
								</div>
								<div class="timeline-item">
									<span class="timeline-label">Expected Completion:</span>
									<span class="timeline-value">${escapeHtml(project.endDate)}</span>
								</div>
								<div class="timeline-item">
									<span class="timeline-label">Days Remaining:</span>
									<span class="timeline-value">${daysRemaining}</span>
								</div>
							</div>
						</div>
					</div>
				</div>
				
				<div class="overview-actions">
					<a href="#/timeline" class="btn">View Timeline</a>
					<a href="#/status" class="btn">View Status</a>
					<a href="#/assets" class="btn">View Assets</a>
				</div>
			</section>
		`;
	}
}

// Client Onboarding page (Admin only)
async function renderOnboarding(project) {
	// Handle case when no project is selected
	if (!project) {
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="section-header">
					<h3 style="margin:0;">Client Onboarding</h3>
				</div>
				<div class="empty-state">
					<div class="empty-kicker">No project selected</div>
					<div class="empty-title">Please select a project to view or fill out the onboarding form</div>
					<div class="empty-actions">
						<button class="btn primary" id="createProjectForOnboarding">Create New Project</button>
					</div>
				</div>
			</section>
		`;
		
		document.getElementById('createProjectForOnboarding')?.addEventListener('click', () => {
			openModal(false, null);
		});
		return;
	}
	
	const onboarding = await getClientOnboarding(project.id);
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Client Onboarding</h3>
				<div class="section-actions">
					${onboarding ? `
						<button class="btn" id="editOnboardingBtn">Edit Form</button>
					` : ''}
				</div>
			</div>
			<div id="onboardingContent"></div>
		</section>
	`;
	
	const contentDiv = document.getElementById('onboardingContent');
	let isEditing = !onboarding; // Start in edit mode if no data exists
	
	// Event listener management
	let formEventListeners = [];
	
	function cleanupEventListeners() {
		formEventListeners.forEach(({ element, event, handler }) => {
			if (element && element.removeEventListener) {
				element.removeEventListener(event, handler);
			}
		});
		formEventListeners = [];
	}
	
	function addEventListenerWithCleanup(element, event, handler) {
		if (element && element.addEventListener) {
			element.addEventListener(event, handler);
			formEventListeners.push({ element, event, handler });
		}
	}
	
	// Initialize form state
	let formState = {
		currentStep: 1,
		totalSteps: 7,
		data: {
			// Step 1
			fullName: onboarding?.full_name || onboarding?.contact_name || '',
			email: onboarding?.contact_email || '',
			companyName: onboarding?.company_name || '',
			role: onboarding?.role || '',
			currentWebsiteUrl: onboarding?.current_website_url || '',
			
			// Step 2
			servicesInterested: onboarding?.services_interested || [],
			websiteType: onboarding?.website_type || '',
			needsBranding: onboarding?.needs_branding || false,
			needsMigration: onboarding?.needs_migration || false,
			migrationFromPlatform: onboarding?.migration_from_platform || '',
			otherServices: onboarding?.other_services || '',
			
			// Step 3
			businessDescription: onboarding?.business_description || '',
			mainGoals: onboarding?.main_goals || '',
			whatMakesStandOut: onboarding?.what_makes_stand_out || '',
			targetCustomer: onboarding?.target_customer || '',
			
			// Step 4
			expectedBudget: onboarding?.expected_budget || '',
			needsHelpWith: onboarding?.needs_help_with || [],
			idealLaunchDate: onboarding?.ideal_launch_date || '',
			preferredCommunication: onboarding?.preferred_communication || '',
			
			// Step 5
			styleWords: onboarding?.style_words || '',
			hasBrandAssets: onboarding?.has_brand_assets || '',
			brandAssetsLink: onboarding?.brand_assets_link || '',
			hasWebsiteCopy: onboarding?.has_website_copy || '',
			websiteCopyLink: onboarding?.website_copy_link || '',
			inspirationWebsites: onboarding?.inspiration_websites && onboarding.inspiration_websites.length > 0 ? onboarding.inspiration_websites : [''],
			pinterestMoodboardUrl: onboarding?.pinterest_moodboard_url || '',
			
			// Step 6
			neededPages: onboarding?.needed_pages || [],
			hasSitemap: onboarding?.has_sitemap || false,
			sitemapUrl: onboarding?.sitemap_url || '',
			blogCategories: onboarding?.blog_categories || '',
			needsMultiLanguage: onboarding?.needs_multi_language || false,
			propertyCategories: onboarding?.property_categories || '',
			otherPages: onboarding?.other_pages || '',
			
			// Step 7
			preferredLanguages: onboarding?.preferred_languages || [],
			additionalNotes: onboarding?.additional_notes || ''
		}
	};
	
	function renderForm() {
		const step = formState.currentStep;
		const d = formState.data;
		
		let stepContent = '';
		
		// Step 1: Basic Info
		if (step === 1) {
			stepContent = `
				<div class="form-step" data-step="1">
					<h4>Basic Info</h4>
					<p class="form-step-description">Identify who is filling the form + contact details</p>
					<div class="form-fields">
						<label>
							<span>Full name <span class="required">*</span></span>
							<input type="text" name="fullName" value="${escapeAttr(d.fullName)}" required>
						</label>
						<label>
							<span>Email <span class="required">*</span></span>
							<input type="email" name="email" value="${escapeAttr(d.email)}" required>
						</label>
						<label>
							<span>Company name</span>
							<input type="text" name="companyName" value="${escapeAttr(d.companyName)}">
						</label>
						<label>
							<span>Role</span>
							<select name="role">
								<option value="">-- Select --</option>
								<option value="CEO" ${d.role === 'CEO' ? 'selected' : ''}>CEO</option>
								<option value="Founder" ${d.role === 'Founder' ? 'selected' : ''}>Founder</option>
								<option value="Marketing Lead" ${d.role === 'Marketing Lead' ? 'selected' : ''}>Marketing Lead</option>
								<option value="Designer" ${d.role === 'Designer' ? 'selected' : ''}>Designer</option>
								<option value="Other" ${d.role === 'Other' ? 'selected' : ''}>Other</option>
							</select>
						</label>
						<label>
							<span>Current website URL (optional)</span>
							<input type="url" name="currentWebsiteUrl" value="${escapeAttr(d.currentWebsiteUrl)}" placeholder="https://example.com">
						</label>
					</div>
				</div>
			`;
		}
		
		// Step 2: Project Type & Services
		else if (step === 2) {
			const services = ['Branding / Rebranding', 'Website design', 'Website development', 'Full website design + development', 'Other'];
			const websiteTypes = ['Service website', 'E-commerce', 'SaaS/Product site', 'Portfolio', 'Blog/Content site', 'Real estate listing platform', 'Other'];
			const hasBranding = d.servicesInterested.includes('Branding / Rebranding');
			const hasOther = d.servicesInterested.includes('Other');
			const hasMigration = d.needsMigration;
			
			stepContent = `
				<div class="form-step" data-step="2">
					<h4>Project Type & Services Needed</h4>
					<p class="form-step-description">Understand what they want and at what level</p>
					<div class="form-fields">
						<label>
							<span>What services are you interested in? <span class="required">*</span></span>
							<div class="checkbox-group">
								${services.map(s => `
									<label class="checkbox-label">
										<input type="checkbox" name="servicesInterested" value="${escapeAttr(s)}" ${d.servicesInterested.includes(s) ? 'checked' : ''}>
										<span>${escapeHtml(s)}</span>
									</label>
								`).join('')}
							</div>
							<input type="text" name="otherServices" value="${escapeAttr(d.otherServices)}" placeholder="Please specify" style="margin-top: 8px; display: ${hasOther ? 'block' : 'none'};">
						</label>
						<label>
							<span>What type of website are you building? <span class="required">*</span></span>
							<select name="websiteType" required>
								<option value="">-- Select --</option>
								${websiteTypes.map(t => `<option value="${escapeAttr(t)}" ${d.websiteType === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
							</select>
						</label>
						${hasBranding ? `
							<label>
								<span>Do you need branding?</span>
								<div class="radio-group">
									<label class="radio-label"><input type="radio" name="needsBranding" value="true" ${d.needsBranding ? 'checked' : ''}><span>Yes</span></label>
									<label class="radio-label"><input type="radio" name="needsBranding" value="false" ${!d.needsBranding ? 'checked' : ''}><span>No</span></label>
								</div>
							</label>
						` : ''}
						${hasMigration ? `
							<label>
								<span>From which platform?</span>
								<input type="text" name="migrationFromPlatform" value="${escapeAttr(d.migrationFromPlatform)}" placeholder="e.g., WordPress, Shopify, Wix">
							</label>
						` : ''}
					</div>
				</div>
			`;
		}
		
		// Step 3: Business Details
		else if (step === 3) {
			stepContent = `
				<div class="form-step" data-step="3">
					<h4>Business Details & Strategy Context</h4>
					<p class="form-step-description">Understand the business so design/content can be aligned</p>
					<div class="form-fields">
						<label>
							<span>What does your business do? <span class="required">*</span></span>
							<textarea name="businessDescription" rows="4" required>${escapeHtml(d.businessDescription)}</textarea>
						</label>
						<label>
							<span>What are your main goals for this website? <span class="required">*</span></span>
							<textarea name="mainGoals" rows="4" required>${escapeHtml(d.mainGoals)}</textarea>
						</label>
						<label>
							<span>What makes you stand out? How should people perceive you? <span class="required">*</span></span>
							<textarea name="whatMakesStandOut" rows="4" required>${escapeHtml(d.whatMakesStandOut)}</textarea>
						</label>
						<label>
							<span>Who is your target customer? <span class="required">*</span></span>
							<textarea name="targetCustomer" rows="4" required>${escapeHtml(d.targetCustomer)}</textarea>
						</label>
					</div>
				</div>
			`;
		}
		
		// Step 4: Budget, Timeline & Readiness
		else if (step === 4) {
			const budgetOptions = [
				{ value: 'A', label: 'Under €3,000' },
				{ value: 'B', label: '€3,000 - €6,000' },
				{ value: 'C', label: '€6,000 - €12,000' },
				{ value: 'D', label: '€12,000 - €25,000' },
				{ value: 'E', label: '€25,000+' }
			];
			const helpOptions = ['Domain & Hosting', 'Copywriting', 'Branding/Visual Identity', 'Images/Media', 'Email Marketing setup', 'Booking or Calendars', 'Payment integrations', 'CRM (HubSpot)', 'Quiz/forms'];
			const lowBudget = ['A', 'B'].includes(d.expectedBudget);
			const isServiceWebsite = d.websiteType === 'Service website';
			
			stepContent = `
				<div class="form-step" data-step="4">
					<h4>Budget, Timeline & Readiness</h4>
					<p class="form-step-description">Qualify if they are a fit and how ready they are</p>
					<div class="form-fields">
						<label>
							<span>Expected budget <span class="required">*</span></span>
							<div class="radio-group">
								${budgetOptions.map(opt => `
									<label class="radio-label">
										<input type="radio" name="expectedBudget" value="${opt.value}" ${d.expectedBudget === opt.value ? 'checked' : ''} required>
										<span>${escapeHtml(opt.label)}</span>
									</label>
								`).join('')}
							</div>
							${lowBudget && isServiceWebsite ? `
								<div class="form-notice" style="margin-top: 12px; padding: 12px; background: var(--elev); border-radius: 8px;">
									<p class="muted">💡 For smaller budgets, consider using our template service or consultation package.</p>
								</div>
							` : ''}
						</label>
						<label>
							<span>Do you need help with any of these?</span>
							<div class="checkbox-group">
								${helpOptions.map(opt => `
									<label class="checkbox-label">
										<input type="checkbox" name="needsHelpWith" value="${escapeAttr(opt)}" ${d.needsHelpWith.includes(opt) ? 'checked' : ''}>
										<span>${escapeHtml(opt)}</span>
									</label>
								`).join('')}
							</div>
						</label>
						<label>
							<span>Ideal launch date</span>
							<input type="date" name="idealLaunchDate" value="${d.idealLaunchDate || ''}">
						</label>
						<label>
							<span>Preferred communication method <span class="required">*</span></span>
							<select name="preferredCommunication" required>
								<option value="">-- Select --</option>
								<option value="Email" ${d.preferredCommunication === 'Email' ? 'selected' : ''}>Email</option>
								<option value="WhatsApp" ${d.preferredCommunication === 'WhatsApp' ? 'selected' : ''}>WhatsApp</option>
								<option value="Zoom" ${d.preferredCommunication === 'Zoom' ? 'selected' : ''}>Zoom</option>
								<option value="Other" ${d.preferredCommunication === 'Other' ? 'selected' : ''}>Other</option>
							</select>
						</label>
					</div>
				</div>
			`;
		}
		
		// Step 5: Creative Direction
		else if (step === 5) {
			const hasBrandAssets = d.hasBrandAssets === 'yes';
			const copyFromDoc = d.hasWebsiteCopy === 'from_doc';
			
			stepContent = `
				<div class="form-step" data-step="5">
					<h4>Creative Direction & Inspiration</h4>
					<p class="form-step-description">Collect references for the creative direction</p>
					<div class="form-fields">
						<label>
							<span>Words that describe the style</span>
							<input type="text" name="styleWords" value="${escapeAttr(d.styleWords)}" placeholder="e.g., modern, minimalist, bold, playful">
						</label>
						<label>
							<span>Do you have existing brand assets?</span>
							<select name="hasBrandAssets">
								<option value="">-- Select --</option>
								<option value="yes" ${d.hasBrandAssets === 'yes' ? 'selected' : ''}>Yes – upload link</option>
								<option value="not_yet" ${d.hasBrandAssets === 'not_yet' ? 'selected' : ''}>Not yet</option>
								<option value="waiting" ${d.hasBrandAssets === 'waiting' ? 'selected' : ''}>Waiting for it to be finalized</option>
							</select>
						</label>
						${hasBrandAssets ? `
							<label>
								<span>Brand assets link</span>
								<input type="url" name="brandAssetsLink" value="${escapeAttr(d.brandAssetsLink)}" placeholder="https://drive.google.com/...">
							</label>
						` : ''}
						<label>
							<span>Do you already have website copy?</span>
							<select name="hasWebsiteCopy">
								<option value="">-- Select --</option>
								<option value="from_website" ${d.hasWebsiteCopy === 'from_website' ? 'selected' : ''}>Yes – use from current website</option>
								<option value="from_doc" ${d.hasWebsiteCopy === 'from_doc' ? 'selected' : ''}>Yes – share Google doc</option>
								<option value="not_yet" ${d.hasWebsiteCopy === 'not_yet' ? 'selected' : ''}>Not yet</option>
							</select>
						</label>
						${copyFromDoc ? `
							<label>
								<span>Website copy link</span>
								<input type="url" name="websiteCopyLink" value="${escapeAttr(d.websiteCopyLink)}" placeholder="https://docs.google.com/...">
							</label>
						` : ''}
						<label>
							<span>Link 2–3 websites you like</span>
							<div id="inspirationWebsitesContainer">
								${d.inspirationWebsites.map((url, idx) => `
									<div class="url-input-group" style="display: flex; gap: 8px; margin-bottom: 8px;">
										<input type="url" name="inspirationWebsites" value="${escapeAttr(url)}" placeholder="https://example.com" style="flex: 1;">
										${idx > 0 ? `<button type="button" class="btn-icon-small remove-url-btn" data-index="${idx}">×</button>` : ''}
									</div>
								`).join('')}
								${d.inspirationWebsites.length < 3 ? `
									<button type="button" class="btn btn-sm" id="addInspirationUrlBtn" style="margin-top: 8px;">+ Add URL</button>
								` : ''}
							</div>
						</label>
						<label>
							<span>Pinterest moodboard URL (optional)</span>
							<input type="url" name="pinterestMoodboardUrl" value="${escapeAttr(d.pinterestMoodboardUrl)}" placeholder="https://pinterest.com/...">
						</label>
					</div>
				</div>
			`;
		}
		
		// Step 6: Website Structure
		else if (step === 6) {
			const pages = ['Home', 'About', 'Contact', 'Services', 'Blog', 'Pricing', 'Portfolio', 'Courses / Academy', 'Other'];
			const hasBlog = d.neededPages.includes('Blog');
			const hasCourses = d.neededPages.includes('Courses / Academy');
			const hasOther = d.neededPages.includes('Other');
			const isRealEstate = d.websiteType === 'Real estate listing platform';
			const manyPages = d.neededPages.length > 10;
			
			stepContent = `
				<div class="form-step" data-step="6">
					<h4>Website Structure (Sitemap & Content)</h4>
					<p class="form-step-description">Define the size of the project and structure</p>
					<div class="form-fields">
						<label>
							<span>What pages do you need? <span class="required">*</span></span>
							<div class="checkbox-group">
								${pages.map(p => `
									<label class="checkbox-label">
										<input type="checkbox" name="neededPages" value="${escapeAttr(p)}" ${d.neededPages.includes(p) ? 'checked' : ''}>
										<span>${escapeHtml(p)}</span>
									</label>
								`).join('')}
							</div>
							<input type="text" name="otherPages" value="${escapeAttr(d.otherPages)}" placeholder="Please specify other pages" style="margin-top: 8px; display: ${hasOther ? 'block' : 'none'};">
							${manyPages ? `
								<div class="form-notice" style="margin-top: 12px; padding: 12px; background: var(--elev); border-radius: 8px;">
									<p class="muted">📋 This qualifies as a larger project. We'll discuss scope in detail.</p>
								</div>
							` : ''}
						</label>
						${hasBlog ? `
							<label>
								<span>Do you have blog categories?</span>
								<input type="text" name="blogCategories" value="${escapeAttr(d.blogCategories)}" placeholder="e.g., Design, Development, Marketing">
							</label>
						` : ''}
						${hasCourses ? `
							<label>
								<span>Do you need multi-language support?</span>
								<div class="radio-group">
									<label class="radio-label"><input type="radio" name="needsMultiLanguage" value="true" ${d.needsMultiLanguage ? 'checked' : ''}><span>Yes</span></label>
									<label class="radio-label"><input type="radio" name="needsMultiLanguage" value="false" ${!d.needsMultiLanguage ? 'checked' : ''}><span>No</span></label>
								</div>
							</label>
						` : ''}
						${isRealEstate ? `
							<label>
								<span>Property categories</span>
								<input type="text" name="propertyCategories" value="${escapeAttr(d.propertyCategories)}" placeholder="e.g., Residential, Commercial, Land">
							</label>
						` : ''}
						<label>
							<span>Do you have a sitemap?</span>
							<div class="radio-group">
								<label class="radio-label"><input type="radio" name="hasSitemap" value="true" ${d.hasSitemap ? 'checked' : ''}><span>Yes</span></label>
								<label class="radio-label"><input type="radio" name="hasSitemap" value="false" ${!d.hasSitemap ? 'checked' : ''}><span>No</span></label>
							</div>
						</label>
						${d.hasSitemap ? `
							<label>
								<span>Sitemap URL or upload</span>
								<input type="url" name="sitemapUrl" value="${escapeAttr(d.sitemapUrl)}" placeholder="https://example.com/sitemap.xml or file link">
							</label>
						` : ''}
					</div>
				</div>
			`;
		}
		
		// Step 7: Final Details
		else if (step === 7) {
			const languages = ['English', 'Danish', 'German', 'French', 'Spanish', 'Other'];
			
			stepContent = `
				<div class="form-step" data-step="7">
					<h4>Final Details</h4>
					<p class="form-step-description">Express preferences or add missing context</p>
					<div class="form-fields">
						<label>
							<span>Preferred languages for website</span>
							<div class="checkbox-group">
								${languages.map(lang => `
									<label class="checkbox-label">
										<input type="checkbox" name="preferredLanguages" value="${escapeAttr(lang)}" ${d.preferredLanguages.includes(lang) ? 'checked' : ''}>
										<span>${escapeHtml(lang)}</span>
									</label>
								`).join('')}
							</div>
						</label>
						<label>
							<span>Anything else you'd like us to know? (optional)</span>
							<textarea name="additionalNotes" rows="4">${escapeHtml(d.additionalNotes)}</textarea>
						</label>
						<div class="form-completion-message" style="margin-top: 24px; padding: 16px; background: var(--elev); border-radius: 8px; border-left: 4px solid var(--primary);">
							<h5 style="margin: 0 0 8px 0;">What happens next?</h5>
							<p class="muted" style="margin: 0;">
								After you submit this form, we'll review your information and get back to you within 24-48 hours. 
								We'll schedule a call to discuss your project in detail and provide a customized proposal.
							</p>
						</div>
					</div>
				</div>
			`;
		}
		
		contentDiv.innerHTML = `
			<div class="onboarding-form-container">
				<div class="onboarding-form-header">
					<div class="form-progress">
						<div class="progress-bar">
							<div class="progress-fill" style="width: ${(step / formState.totalSteps) * 100}%"></div>
						</div>
						<span class="progress-text">Step ${step} of ${formState.totalSteps}</span>
					</div>
				</div>
				<form id="onboardingForm" class="onboarding-form">
					${stepContent}
					<div class="form-actions">
						${step > 1 ? '<button type="button" class="btn" id="prevStepBtn">Previous</button>' : '<div></div>'}
						${step < formState.totalSteps 
							? '<button type="button" class="btn primary" id="nextStepBtn">Next</button>'
							: '<button type="submit" class="btn primary" id="submitFormBtn">Submit</button>'
						}
					</div>
				</form>
			</div>
		`;
		
		setupFormListeners();
	}
	
	function renderData() {
		const o = onboarding;
		contentDiv.innerHTML = `
			<div class="onboarding-details">
				<div class="onboarding-section">
					<h4>Basic Information</h4>
					<div class="detail-grid">
						<div class="detail-item">
							<label>Full Name</label>
							<div class="detail-value">${escapeHtml(o.full_name || o.contact_name || 'N/A')}</div>
						</div>
						<div class="detail-item">
							<label>Email</label>
							<div class="detail-value">${escapeHtml(o.contact_email || 'N/A')}</div>
						</div>
						<div class="detail-item">
							<label>Company Name</label>
							<div class="detail-value">${escapeHtml(o.company_name || 'N/A')}</div>
						</div>
						<div class="detail-item">
							<label>Role</label>
							<div class="detail-value">${escapeHtml(o.role || 'N/A')}</div>
						</div>
						${o.current_website_url ? `
							<div class="detail-item">
								<label>Current Website</label>
								<div class="detail-value"><a href="${escapeAttr(o.current_website_url)}" target="_blank">${escapeHtml(o.current_website_url)}</a></div>
							</div>
						` : ''}
					</div>
				</div>
				
				${o.services_interested && o.services_interested.length > 0 ? `
					<div class="onboarding-section">
						<h4>Project Details</h4>
						<div class="detail-grid">
							<div class="detail-item">
								<label>Services Interested</label>
								<div class="detail-value">
									${o.services_interested.map(s => `<span class="chip">${escapeHtml(s)}</span>`).join(' ')}
								</div>
							</div>
							${o.website_type ? `
								<div class="detail-item">
									<label>Website Type</label>
									<div class="detail-value">${escapeHtml(o.website_type)}</div>
								</div>
							` : ''}
							${o.expected_budget ? `
								<div class="detail-item">
									<label>Expected Budget</label>
									<div class="detail-value">${escapeHtml(o.expected_budget)}</div>
								</div>
							` : ''}
							${o.ideal_launch_date ? `
								<div class="detail-item">
									<label>Ideal Launch Date</label>
									<div class="detail-value">${new Date(o.ideal_launch_date).toLocaleDateString()}</div>
								</div>
							` : ''}
							${o.preferred_communication ? `
								<div class="detail-item">
									<label>Preferred Communication</label>
									<div class="detail-value">${escapeHtml(o.preferred_communication)}</div>
								</div>
							` : ''}
						</div>
					</div>
				` : ''}
				
				${(o.business_description || o.main_goals || o.what_makes_stand_out || o.target_customer) ? `
					<div class="onboarding-section">
						<h4>Business Context</h4>
						<div class="detail-grid">
							${o.business_description ? `
								<div class="detail-item span-2">
									<label>Business Description</label>
									<div class="detail-value">${escapeHtml(o.business_description)}</div>
								</div>
							` : ''}
							${o.main_goals ? `
								<div class="detail-item span-2">
									<label>Main Goals</label>
									<div class="detail-value">${escapeHtml(o.main_goals)}</div>
								</div>
							` : ''}
							${o.what_makes_stand_out ? `
								<div class="detail-item span-2">
									<label>What Makes You Stand Out</label>
									<div class="detail-value">${escapeHtml(o.what_makes_stand_out)}</div>
								</div>
							` : ''}
							${o.target_customer ? `
								<div class="detail-item span-2">
									<label>Target Customer</label>
									<div class="detail-value">${escapeHtml(o.target_customer)}</div>
								</div>
							` : ''}
						</div>
					</div>
				` : ''}
				
				<div class="onboarding-meta">
					<p class="muted">Last updated: ${o.updated_at ? new Date(o.updated_at).toLocaleString() : 'N/A'}</p>
				</div>
			</div>
		`;
	}
	
	function setupFormListeners() {
		// Clean up old listeners first
		cleanupEventListeners();
		
		// Next button
		const nextBtn = document.getElementById('nextStepBtn');
		if (nextBtn) {
			addEventListenerWithCleanup(nextBtn, 'click', () => {
				if (validateStep()) {
					saveStepData();
					formState.currentStep++;
					renderForm();
				}
			});
		}
		
		// Previous button
		const prevBtn = document.getElementById('prevStepBtn');
		if (prevBtn) {
			addEventListenerWithCleanup(prevBtn, 'click', () => {
				formState.currentStep--;
				renderForm();
			});
		}
		
		// Form submission
		const form = document.getElementById('onboardingForm');
		if (form) {
			addEventListenerWithCleanup(form, 'submit', async (e) => {
				e.preventDefault();
				if (validateStep()) {
					saveStepData();
					await submitForm();
				}
			});
		}
		
		// Dynamic handlers
		setupDynamicHandlers();
	}
	
	function setupDynamicHandlers() {
		// Services checkbox - show/hide other services
		document.querySelectorAll('input[name="servicesInterested"]').forEach(cb => {
			addEventListenerWithCleanup(cb, 'change', () => {
				const checked = Array.from(document.querySelectorAll('input[name="servicesInterested"]:checked')).map(c => c.value);
				formState.data.servicesInterested = checked;
				
				// Show/hide "Other" input
				const otherInput = document.querySelector('input[name="otherServices"]');
				if (otherInput) {
					otherInput.style.display = checked.includes('Other') ? 'block' : 'none';
				}
				
				// Check for migration
				formState.data.needsMigration = checked.some(s => s.toLowerCase().includes('migration'));
				
				// Re-render to show conditional fields
				renderForm();
			});
		});
		
		// Brand assets dropdown
		const brandAssetsSelect = document.querySelector('select[name="hasBrandAssets"]');
		if (brandAssetsSelect) {
			addEventListenerWithCleanup(brandAssetsSelect, 'change', () => {
				formState.data.hasBrandAssets = brandAssetsSelect.value;
				renderForm();
			});
		}
		
		// Website copy dropdown
		const copySelect = document.querySelector('select[name="hasWebsiteCopy"]');
		if (copySelect) {
			addEventListenerWithCleanup(copySelect, 'change', () => {
				formState.data.hasWebsiteCopy = copySelect.value;
				renderForm();
			});
		}
		
		// Add inspiration URL
		const addUrlBtn = document.getElementById('addInspirationUrlBtn');
		if (addUrlBtn) {
			addEventListenerWithCleanup(addUrlBtn, 'click', () => {
				if (formState.data.inspirationWebsites.length < 3) {
					formState.data.inspirationWebsites.push('');
					renderForm();
				}
			});
		}
		
		// Remove URL buttons
		document.querySelectorAll('.remove-url-btn').forEach(btn => {
			addEventListenerWithCleanup(btn, 'click', (e) => {
				const index = parseInt(e.target.dataset.index || e.target.closest('.remove-url-btn')?.dataset.index || '0');
				if (!isNaN(index) && index > 0) {
					formState.data.inspirationWebsites.splice(index, 1);
					renderForm();
				}
			});
		});
		
		// Sitemap radio
		document.querySelectorAll('input[name="hasSitemap"]').forEach(radio => {
			addEventListenerWithCleanup(radio, 'change', () => {
				formState.data.hasSitemap = radio.value === 'true';
				renderForm();
			});
		});
		
		// Needed pages checkbox
		document.querySelectorAll('input[name="neededPages"]').forEach(cb => {
			addEventListenerWithCleanup(cb, 'change', () => {
				const checked = Array.from(document.querySelectorAll('input[name="neededPages"]:checked')).map(c => c.value);
				formState.data.neededPages = checked;
				renderForm();
			});
		});
	}
	
	function validateStep() {
		const stepElement = document.querySelector(`[data-step="${formState.currentStep}"]`);
		if (!stepElement) return true;
		
		// Remove previous error messages
		stepElement.querySelectorAll('.field-error').forEach(el => el.remove());
		
		const requiredFields = stepElement.querySelectorAll('[required]');
		let isValid = true;
		let firstError = null;
		
		requiredFields.forEach(field => {
			if (!field.value.trim()) {
				isValid = false;
				field.style.borderColor = 'var(--danger)';
				
				// Add inline error message
				const errorMsg = document.createElement('div');
				errorMsg.className = 'field-error';
				errorMsg.style.color = 'var(--danger)';
				errorMsg.style.fontSize = '0.875rem';
				errorMsg.style.marginTop = '4px';
				errorMsg.textContent = 'This field is required';
				field.parentElement.appendChild(errorMsg);
				
				if (!firstError) {
					firstError = field;
				}
			} else {
				field.style.borderColor = '';
			}
		});
		
		if (!isValid) {
			// Scroll to first error
			if (firstError) {
				firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
				firstError.focus();
			}
		}
		
		return isValid;
	}
	
	function saveStepData() {
		const form = document.getElementById('onboardingForm');
		if (!form) return;
		
		const formData = new FormData(form);
		const d = formState.data;
		
		// Save all form data
		d.fullName = formData.get('fullName') || '';
		d.email = formData.get('email') || '';
		d.companyName = formData.get('companyName') || '';
		d.role = formData.get('role') || '';
		d.currentWebsiteUrl = formData.get('currentWebsiteUrl') || '';
		
		d.servicesInterested = formData.getAll('servicesInterested');
		d.websiteType = formData.get('websiteType') || '';
		d.needsBranding = formData.get('needsBranding') === 'true';
		d.needsMigration = formData.get('needsMigration') === 'true';
		d.migrationFromPlatform = formData.get('migrationFromPlatform') || '';
		d.otherServices = formData.get('otherServices') || '';
		
		d.businessDescription = formData.get('businessDescription') || '';
		d.mainGoals = formData.get('mainGoals') || '';
		d.whatMakesStandOut = formData.get('whatMakesStandOut') || '';
		d.targetCustomer = formData.get('targetCustomer') || '';
		
		d.expectedBudget = formData.get('expectedBudget') || '';
		d.needsHelpWith = formData.getAll('needsHelpWith');
		d.idealLaunchDate = formData.get('idealLaunchDate') || '';
		d.preferredCommunication = formData.get('preferredCommunication') || '';
		
		d.styleWords = formData.get('styleWords') || '';
		d.hasBrandAssets = formData.get('hasBrandAssets') || '';
		d.brandAssetsLink = formData.get('brandAssetsLink') || '';
		d.hasWebsiteCopy = formData.get('hasWebsiteCopy') || '';
		d.websiteCopyLink = formData.get('websiteCopyLink') || '';
		d.inspirationWebsites = formData.getAll('inspirationWebsites').filter(url => url.trim());
		d.pinterestMoodboardUrl = formData.get('pinterestMoodboardUrl') || '';
		
		d.neededPages = formData.getAll('neededPages');
		d.hasSitemap = formData.get('hasSitemap') === 'true';
		d.sitemapUrl = formData.get('sitemapUrl') || '';
		d.blogCategories = formData.get('blogCategories') || '';
		d.needsMultiLanguage = formData.get('needsMultiLanguage') === 'true';
		d.propertyCategories = formData.get('propertyCategories') || '';
		d.otherPages = formData.get('otherPages') || '';
		
		d.preferredLanguages = formData.getAll('preferredLanguages');
		d.additionalNotes = formData.get('additionalNotes') || '';
	}
	
	async function submitForm() {
		try {
			const submitBtn = document.getElementById('submitFormBtn');
			if (submitBtn) {
				submitBtn.disabled = true;
				submitBtn.textContent = 'Submitting...';
			}
			
			const d = formState.data;
			
			// Log data being sent (for debugging)
			console.log('Submitting onboarding data:', d);
			
			const onboardingData = {
				full_name: d.fullName || null,
				contact_email: d.email || null,
				company_name: d.companyName || null,
				role: d.role || null,
				current_website_url: d.currentWebsiteUrl || null,
				services_interested: Array.isArray(d.servicesInterested) ? d.servicesInterested : [],
				website_type: d.websiteType || null,
				needs_branding: Boolean(d.needsBranding),
				needs_migration: Boolean(d.needsMigration),
				migration_from_platform: d.migrationFromPlatform || null,
				other_services: d.otherServices || null,
				business_description: d.businessDescription || null,
				main_goals: d.mainGoals || null,
				what_makes_stand_out: d.whatMakesStandOut || null,
				target_customer: d.targetCustomer || null,
				expected_budget: d.expectedBudget || null,
				needs_help_with: Array.isArray(d.needsHelpWith) ? d.needsHelpWith : [],
				ideal_launch_date: d.idealLaunchDate || null,
				preferred_communication: d.preferredCommunication || null,
				style_words: d.styleWords || null,
				has_brand_assets: d.hasBrandAssets || null,
				brand_assets_link: d.brandAssetsLink || null,
				has_website_copy: d.hasWebsiteCopy || null,
				website_copy_link: d.websiteCopyLink || null,
				inspiration_websites: Array.isArray(d.inspirationWebsites) ? d.inspirationWebsites.filter(url => url && url.trim()) : [],
				pinterest_moodboard_url: d.pinterestMoodboardUrl || null,
				needed_pages: Array.isArray(d.neededPages) ? d.neededPages : [],
				has_sitemap: Boolean(d.hasSitemap),
				sitemap_url: d.sitemapUrl || null,
				blog_categories: d.blogCategories || null,
				needs_multi_language: Boolean(d.needsMultiLanguage),
				property_categories: d.propertyCategories || null,
				other_pages: d.otherPages || null,
				preferred_languages: Array.isArray(d.preferredLanguages) ? d.preferredLanguages : [],
				additional_notes: d.additionalNotes || null
			};
			
			console.log('Processed onboarding data:', onboardingData);
			
			const result = await saveClientOnboarding(project.id, onboardingData);
			console.log('Save result:', result);
			
			// Better success message
			alert('Onboarding form submitted successfully!');
			window.location.reload();
			
		} catch (error) {
			console.error('Error submitting form:', error);
			console.error('Error details:', {
				message: error.message,
				code: error.code,
				details: error.details,
				hint: error.hint
			});
			
			// More detailed error message
			const errorMsg = error.message || error.details || 'Unknown error';
			alert(`Failed to submit form: ${errorMsg}\n\nCheck the browser console for more details.`);
			
			const submitBtn = document.getElementById('submitFormBtn');
			if (submitBtn) {
				submitBtn.disabled = false;
				submitBtn.textContent = 'Submit';
			}
		}
	}
	
	// Initial render
	if (isEditing) {
		renderForm();
	} else {
		renderData();
	}
	
	// Edit button handler
	document.getElementById('editOnboardingBtn')?.addEventListener('click', () => {
		isEditing = true;
		renderForm();
	});
}

// Details Page - Admin review and confirmation of customer inputs + admin-only fields
async function renderDetails(project) {
	console.log('renderDetails called with project:', project);
	
	if (!project) {
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="section-header">
					<h3 style="margin:0;">Project Details</h3>
				</div>
				<div class="empty-state">
					<div class="empty-kicker">No project selected</div>
					<div class="empty-title">Please select a project to view details</div>
				</div>
			</section>
		`;
		return;
	}
	
	const userRole = getCurrentUserRole();
	console.log('User role:', userRole);
	const isAdminUser = userRole === "admin";
	
	if (!isAdminUser) {
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="empty-state">
					<div class="empty-kicker">Access Denied</div>
					<div class="empty-title">This page is only available to administrators</div>
				</div>
			</section>
		`;
		return;
	}
	
	// Get onboarding data
	console.log('Fetching onboarding data for project:', project.id);
	console.log('Project object:', project);
	let onboarding;
	try {
		onboarding = await getClientOnboarding(project.id);
		console.log('Onboarding data retrieved:', onboarding);
		if (onboarding) {
			console.log('Onboarding data keys:', Object.keys(onboarding));
			console.log('Sample fields:', {
				full_name: onboarding.full_name,
				company_name: onboarding.company_name,
				contact_email: onboarding.contact_email
			});
		} else {
			console.log('No onboarding data found for this project');
		}
	} catch (error) {
		console.error('Error fetching onboarding data:', error);
		console.error('Error details:', error);
		onboarding = null;
	}
	
	const projectStatus = project.projectStatus || 'draft';
	const isDraft = projectStatus === 'draft';
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<div>
					<h2 style="margin:0;">Project Details</h2>
					<p class="muted" style="margin:4px 0 0 0;">Review and confirm customer information, then add project details</p>
				</div>
				<div class="section-actions">
					<span class="chip ${isDraft ? 'warning' : projectStatus === 'active' ? 'ok' : 'muted'}">
						${isDraft ? 'Not Started' : projectStatus === 'active' ? 'Active' : projectStatus === 'completed' ? 'Completed' : 'On Hold'}
					</span>
				</div>
			</div>
			
			${!onboarding ? `
				<div class="empty-state" style="margin-top: 32px;">
					<div class="empty-kicker">No onboarding data</div>
					<div class="empty-title">This project doesn't have any onboarding information yet</div>
					<div class="empty-actions">
						<a href="#/onboarding" class="btn primary">Fill Out Onboarding Form</a>
					</div>
				</div>
			` : `
				<div class="details-container">
					<!-- Customer Inputs Section (Editable) -->
					<div class="details-section">
						<div class="details-section-header">
							<h3>Customer Information</h3>
							<button class="btn btn-sm" id="editCustomerInfoBtn">${onboarding ? 'Edit' : 'Add'}</button>
						</div>
						<div id="customerInfoDisplay" class="details-content">
							${renderCustomerInfoDisplay(onboarding)}
						</div>
						<div id="customerInfoEdit" class="details-content" style="display: none;">
							${renderCustomerInfoEdit(onboarding)}
						</div>
					</div>
					
					<!-- Admin-Only Fields Section -->
					<div class="details-section">
						<div class="details-section-header">
							<h3>Additional Project Details (Admin Only)</h3>
						</div>
						<div class="details-content">
							${renderAdminFields(project)}
						</div>
					</div>
					
					<!-- Action Buttons -->
					<div class="details-actions" style="margin-top: 32px; padding-top: 24px; border-top: 1px solid var(--border);">
						<div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
							${isDraft ? `
								<button class="btn primary" id="startProjectBtn">
									🚀 Start Project
								</button>
							` : `
								<div class="form-notice" style="padding: 16px; background: var(--elev); border-radius: 8px; flex: 1;">
									<p style="margin: 0; color: var(--text-secondary);">
										✅ This project has been started. You can manage it from the other pages.
									</p>
								</div>
							`}
							<button class="btn" id="deleteProjectBtn" style="background: var(--danger); color: white; border-color: var(--danger);">
								🗑️ Delete Project
							</button>
						</div>
						${isDraft ? `
							<p class="muted" style="margin-top: 12px; font-size: 0.9rem;">
								Once you start the project, it will move to "Active" status and become available in the project workflow.
							</p>
						` : ''}
					</div>
				</div>
			`}
		</section>
	`;
	
	// Setup event listeners
	setupDetailsListeners(project, onboarding, isDraft);
}

function renderCustomerInfoDisplay(onboarding) {
	if (!onboarding) return '<p class="muted">No onboarding data available</p>';
	
	const o = onboarding;
	
	// Debug: log all onboarding data
	console.log('renderCustomerInfoDisplay - Full onboarding object:', o);
	console.log('renderCustomerInfoDisplay - All keys:', Object.keys(o));
	
	return `
		<!-- Step 1: Basic Info -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 1: Basic Information</h4>
			<div class="detail-grid">
				<div class="detail-item">
					<label>Full Name</label>
					<div class="detail-value">${escapeHtml(o.full_name || o.contact_name || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Email</label>
					<div class="detail-value">${escapeHtml(o.contact_email || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Company Name</label>
					<div class="detail-value">${escapeHtml(o.company_name || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Role</label>
					<div class="detail-value">${escapeHtml(o.role || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Current Website</label>
					<div class="detail-value">${o.current_website_url ? `<a href="${escapeAttr(o.current_website_url)}" target="_blank">${escapeHtml(o.current_website_url)}</a>` : 'Not provided'}</div>
				</div>
			</div>
		</div>
		
		<!-- Step 2: Project Type & Services -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 2: Project Type & Services</h4>
			<div class="detail-grid">
				<div class="detail-item">
					<label>Website Type</label>
					<div class="detail-value">${escapeHtml(o.website_type || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Services Interested</label>
					<div class="detail-value">
						${o.services_interested && Array.isArray(o.services_interested) && o.services_interested.length > 0 
							? o.services_interested.map(s => `<span class="chip">${escapeHtml(s)}</span>`).join(' ')
							: 'Not provided'}
					</div>
				</div>
				<div class="detail-item">
					<label>Needs Branding</label>
					<div class="detail-value">${o.needs_branding ? 'Yes' : 'No'}</div>
				</div>
				<div class="detail-item">
					<label>Needs Migration</label>
					<div class="detail-value">${o.needs_migration ? 'Yes' : 'No'}</div>
				</div>
				<div class="detail-item">
					<label>Migration From Platform</label>
					<div class="detail-value">${escapeHtml(o.migration_from_platform || 'Not provided')}</div>
				</div>
				<div class="detail-item span-2">
					<label>Other Services</label>
					<div class="detail-value">${escapeHtml(o.other_services || 'Not provided')}</div>
				</div>
			</div>
		</div>
		
		<!-- Step 3: Business Details -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 3: Business Details</h4>
			<div class="detail-grid">
				<div class="detail-item span-2">
					<label>Business Description</label>
					<div class="detail-value">${escapeHtml(o.business_description || 'Not provided')}</div>
				</div>
				<div class="detail-item span-2">
					<label>Main Goals</label>
					<div class="detail-value">${escapeHtml(o.main_goals || 'Not provided')}</div>
				</div>
				<div class="detail-item span-2">
					<label>What Makes You Stand Out</label>
					<div class="detail-value">${escapeHtml(o.what_makes_stand_out || 'Not provided')}</div>
				</div>
				<div class="detail-item span-2">
					<label>Target Customer</label>
					<div class="detail-value">${escapeHtml(o.target_customer || 'Not provided')}</div>
				</div>
			</div>
		</div>
		
		<!-- Step 4: Budget, Timeline & Readiness -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 4: Budget, Timeline & Readiness</h4>
			<div class="detail-grid">
				<div class="detail-item">
					<label>Expected Budget</label>
					<div class="detail-value">${escapeHtml(o.expected_budget || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Needs Help With</label>
					<div class="detail-value">
						${o.needs_help_with && Array.isArray(o.needs_help_with) && o.needs_help_with.length > 0
							? o.needs_help_with.map(item => `<span class="chip">${escapeHtml(item)}</span>`).join(' ')
							: 'Not provided'}
					</div>
				</div>
				<div class="detail-item">
					<label>Ideal Launch Date</label>
					<div class="detail-value">${o.ideal_launch_date ? new Date(o.ideal_launch_date).toLocaleDateString() : 'Not provided'}</div>
				</div>
				<div class="detail-item">
					<label>Preferred Communication</label>
					<div class="detail-value">${escapeHtml(o.preferred_communication || 'Not provided')}</div>
				</div>
			</div>
		</div>
		
		<!-- Step 5: Creative Direction -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 5: Creative Direction</h4>
			<div class="detail-grid">
				<div class="detail-item span-2">
					<label>Style Words</label>
					<div class="detail-value">${escapeHtml(o.style_words || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Has Brand Assets</label>
					<div class="detail-value">${escapeHtml(o.has_brand_assets || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Brand Assets Link</label>
					<div class="detail-value">${o.brand_assets_link ? `<a href="${escapeAttr(o.brand_assets_link)}" target="_blank">${escapeHtml(o.brand_assets_link)}</a>` : 'Not provided'}</div>
				</div>
				<div class="detail-item">
					<label>Has Website Copy</label>
					<div class="detail-value">${escapeHtml(o.has_website_copy || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Website Copy Link</label>
					<div class="detail-value">${o.website_copy_link ? `<a href="${escapeAttr(o.website_copy_link)}" target="_blank">${escapeHtml(o.website_copy_link)}</a>` : 'Not provided'}</div>
				</div>
				<div class="detail-item span-2">
					<label>Inspiration Websites</label>
					<div class="detail-value">
						${o.inspiration_websites && Array.isArray(o.inspiration_websites) && o.inspiration_websites.length > 0
							? o.inspiration_websites.map(url => `<a href="${escapeAttr(url)}" target="_blank" style="display: block; margin-bottom: 4px;">${escapeHtml(url)}</a>`).join('')
							: 'Not provided'}
					</div>
				</div>
				<div class="detail-item">
					<label>Pinterest Moodboard</label>
					<div class="detail-value">${o.pinterest_moodboard_url ? `<a href="${escapeAttr(o.pinterest_moodboard_url)}" target="_blank">${escapeHtml(o.pinterest_moodboard_url)}</a>` : 'Not provided'}</div>
				</div>
			</div>
		</div>
		
		<!-- Step 6: Website Structure -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 6: Website Structure</h4>
			<div class="detail-grid">
				<div class="detail-item">
					<label>Needed Pages</label>
					<div class="detail-value">
						${o.needed_pages && Array.isArray(o.needed_pages) && o.needed_pages.length > 0
							? o.needed_pages.map(page => `<span class="chip">${escapeHtml(page)}</span>`).join(' ')
							: 'Not provided'}
					</div>
				</div>
				<div class="detail-item">
					<label>Has Sitemap</label>
					<div class="detail-value">${o.has_sitemap !== undefined && o.has_sitemap !== null ? (o.has_sitemap ? 'Yes' : 'No') : 'Not provided'}</div>
				</div>
				<div class="detail-item">
					<label>Sitemap URL</label>
					<div class="detail-value">${o.sitemap_url ? `<a href="${escapeAttr(o.sitemap_url)}" target="_blank">${escapeHtml(o.sitemap_url)}</a>` : 'Not provided'}</div>
				</div>
				<div class="detail-item">
					<label>Blog Categories</label>
					<div class="detail-value">${escapeHtml(o.blog_categories || 'Not provided')}</div>
				</div>
				<div class="detail-item">
					<label>Needs Multi-Language</label>
					<div class="detail-value">${o.needs_multi_language !== undefined && o.needs_multi_language !== null ? (o.needs_multi_language ? 'Yes' : 'No') : 'Not provided'}</div>
				</div>
				<div class="detail-item">
					<label>Property Categories</label>
					<div class="detail-value">${escapeHtml(o.property_categories || 'Not provided')}</div>
				</div>
				<div class="detail-item span-2">
					<label>Other Pages</label>
					<div class="detail-value">${escapeHtml(o.other_pages || 'Not provided')}</div>
				</div>
			</div>
		</div>
		
		<!-- Step 7: Final Details -->
		<div style="margin-bottom: 32px;">
			<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 7: Final Details</h4>
			<div class="detail-grid">
				<div class="detail-item">
					<label>Preferred Languages</label>
					<div class="detail-value">
						${o.preferred_languages && Array.isArray(o.preferred_languages) && o.preferred_languages.length > 0
							? o.preferred_languages.map(lang => `<span class="chip">${escapeHtml(lang)}</span>`).join(' ')
							: 'Not provided'}
					</div>
				</div>
				<div class="detail-item span-2">
					<label>Additional Notes</label>
					<div class="detail-value">${escapeHtml(o.additional_notes || 'Not provided')}</div>
				</div>
			</div>
		</div>
	`;
}

function renderCustomerInfoEdit(onboarding) {
	const o = onboarding || {};
	const websiteTypes = ['Service website', 'E-commerce', 'SaaS/Product site', 'Portfolio', 'Blog/Content site', 'Real estate listing platform', 'Other'];
	const services = ['Branding / Rebranding', 'Website design', 'Website development', 'Full website design + development', 'Other'];
	const needsHelpWithOptions = ['Content creation', 'SEO optimization', 'Social media integration', 'Analytics setup', 'Other'];
	const neededPagesOptions = ['Home', 'About', 'Services', 'Portfolio', 'Blog', 'Contact', 'Other'];
	const preferredLanguagesOptions = ['English', 'Spanish', 'French', 'German', 'Danish', 'Other'];
	
	return `
		<form id="customerInfoEditForm" class="form-fields" style="display: grid; gap: 24px;">
			<!-- Step 1: Basic Info -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 1: Basic Information</h4>
				<div class="grid-2" style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
					<label>
						<span>Full Name</span>
						<input type="text" name="fullName" value="${escapeAttr(o.full_name || o.contact_name || '')}">
					</label>
					<label>
						<span>Email</span>
						<input type="email" name="email" value="${escapeAttr(o.contact_email || '')}">
					</label>
					<label>
						<span>Company Name</span>
						<input type="text" name="companyName" value="${escapeAttr(o.company_name || '')}">
					</label>
					<label>
						<span>Role</span>
						<select name="role">
							<option value="">-- Select --</option>
							<option value="CEO" ${o.role === 'CEO' ? 'selected' : ''}>CEO</option>
							<option value="Founder" ${o.role === 'Founder' ? 'selected' : ''}>Founder</option>
							<option value="Marketing Lead" ${o.role === 'Marketing Lead' ? 'selected' : ''}>Marketing Lead</option>
							<option value="Designer" ${o.role === 'Designer' ? 'selected' : ''}>Designer</option>
							<option value="Other" ${o.role === 'Other' ? 'selected' : ''}>Other</option>
						</select>
					</label>
					<label class="span-2">
						<span>Current Website URL</span>
						<input type="url" name="currentWebsiteUrl" value="${escapeAttr(o.current_website_url || '')}" placeholder="https://example.com">
					</label>
				</div>
			</div>
			
			<!-- Step 2: Project Type & Services -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 2: Project Type & Services</h4>
				<div style="display: grid; gap: 16px;">
					<label>
						<span>Website Type</span>
						<select name="websiteType">
							<option value="">-- Select --</option>
							${websiteTypes.map(t => `<option value="${escapeAttr(t)}" ${o.website_type === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
						</select>
					</label>
					<label>
						<span>Services Interested</span>
						<div class="checkbox-group">
							${services.map(s => {
								const checked = Array.isArray(o.services_interested) && o.services_interested.includes(s);
								return `<label class="checkbox-label">
									<input type="checkbox" name="servicesInterested" value="${escapeAttr(s)}" ${checked ? 'checked' : ''}>
									<span>${escapeHtml(s)}</span>
								</label>`;
							}).join('')}
						</div>
					</label>
					<label>
						<span>Needs Branding</span>
						<div class="radio-group">
							<label class="radio-label"><input type="radio" name="needsBranding" value="true" ${o.needs_branding ? 'checked' : ''}><span>Yes</span></label>
							<label class="radio-label"><input type="radio" name="needsBranding" value="false" ${!o.needs_branding ? 'checked' : ''}><span>No</span></label>
						</div>
					</label>
					<label>
						<span>Needs Migration</span>
						<div class="radio-group">
							<label class="radio-label"><input type="radio" name="needsMigration" value="true" ${o.needs_migration ? 'checked' : ''}><span>Yes</span></label>
							<label class="radio-label"><input type="radio" name="needsMigration" value="false" ${!o.needs_migration ? 'checked' : ''}><span>No</span></label>
						</div>
					</label>
					<label>
						<span>Migration From Platform</span>
						<input type="text" name="migrationFromPlatform" value="${escapeAttr(o.migration_from_platform || '')}" placeholder="e.g., WordPress, Shopify, Wix">
					</label>
					<label>
						<span>Other Services</span>
						<input type="text" name="otherServices" value="${escapeAttr(o.other_services || '')}">
					</label>
				</div>
			</div>
			
			<!-- Step 3: Business Details -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 3: Business Details</h4>
				<div style="display: grid; gap: 16px;">
					<label>
						<span>Business Description</span>
						<textarea name="businessDescription" rows="4">${escapeHtml(o.business_description || '')}</textarea>
					</label>
					<label>
						<span>Main Goals</span>
						<textarea name="mainGoals" rows="4">${escapeHtml(o.main_goals || '')}</textarea>
					</label>
					<label>
						<span>What Makes You Stand Out</span>
						<textarea name="whatMakesStandOut" rows="4">${escapeHtml(o.what_makes_stand_out || '')}</textarea>
					</label>
					<label>
						<span>Target Customer</span>
						<textarea name="targetCustomer" rows="4">${escapeHtml(o.target_customer || '')}</textarea>
					</label>
				</div>
			</div>
			
			<!-- Step 4: Budget, Timeline & Readiness -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 4: Budget, Timeline & Readiness</h4>
				<div class="grid-2" style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;">
					<label>
						<span>Expected Budget</span>
						<input type="text" name="expectedBudget" value="${escapeAttr(o.expected_budget || '')}">
					</label>
					<label>
						<span>Ideal Launch Date</span>
						<input type="date" name="idealLaunchDate" value="${o.ideal_launch_date ? o.ideal_launch_date.split('T')[0] : ''}">
					</label>
					<label>
						<span>Preferred Communication</span>
						<input type="text" name="preferredCommunication" value="${escapeAttr(o.preferred_communication || '')}">
					</label>
					<label>
						<span>Needs Help With</span>
						<div class="checkbox-group">
							${needsHelpWithOptions.map(opt => {
								const checked = Array.isArray(o.needs_help_with) && o.needs_help_with.includes(opt);
								return `<label class="checkbox-label">
									<input type="checkbox" name="needsHelpWith" value="${escapeAttr(opt)}" ${checked ? 'checked' : ''}>
									<span>${escapeHtml(opt)}</span>
								</label>`;
							}).join('')}
						</div>
					</label>
				</div>
			</div>
			
			<!-- Step 5: Creative Direction -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 5: Creative Direction</h4>
				<div style="display: grid; gap: 16px;">
					<label>
						<span>Style Words</span>
						<input type="text" name="styleWords" value="${escapeAttr(o.style_words || '')}">
					</label>
					<label>
						<span>Has Brand Assets</span>
						<input type="text" name="hasBrandAssets" value="${escapeAttr(o.has_brand_assets || '')}">
					</label>
					<label>
						<span>Brand Assets Link</span>
						<input type="url" name="brandAssetsLink" value="${escapeAttr(o.brand_assets_link || '')}">
					</label>
					<label>
						<span>Has Website Copy</span>
						<input type="text" name="hasWebsiteCopy" value="${escapeAttr(o.has_website_copy || '')}">
					</label>
					<label>
						<span>Website Copy Link</span>
						<input type="url" name="websiteCopyLink" value="${escapeAttr(o.website_copy_link || '')}">
					</label>
					<label>
						<span>Pinterest Moodboard URL</span>
						<input type="url" name="pinterestMoodboardUrl" value="${escapeAttr(o.pinterest_moodboard_url || '')}">
					</label>
					<label>
						<span>Inspiration Websites (one per line)</span>
						<textarea name="inspirationWebsites" rows="4" placeholder="https://example1.com&#10;https://example2.com">${Array.isArray(o.inspiration_websites) ? o.inspiration_websites.join('\n') : ''}</textarea>
					</label>
				</div>
			</div>
			
			<!-- Step 6: Website Structure -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 6: Website Structure</h4>
				<div style="display: grid; gap: 16px;">
					<label>
						<span>Needed Pages</span>
						<div class="checkbox-group">
							${neededPagesOptions.map(page => {
								const checked = Array.isArray(o.needed_pages) && o.needed_pages.includes(page);
								return `<label class="checkbox-label">
									<input type="checkbox" name="neededPages" value="${escapeAttr(page)}" ${checked ? 'checked' : ''}>
									<span>${escapeHtml(page)}</span>
								</label>`;
							}).join('')}
						</div>
					</label>
					<label>
						<span>Has Sitemap</span>
						<div class="radio-group">
							<label class="radio-label"><input type="radio" name="hasSitemap" value="true" ${o.has_sitemap ? 'checked' : ''}><span>Yes</span></label>
							<label class="radio-label"><input type="radio" name="hasSitemap" value="false" ${!o.has_sitemap ? 'checked' : ''}><span>No</span></label>
						</div>
					</label>
					<label>
						<span>Sitemap URL</span>
						<input type="url" name="sitemapUrl" value="${escapeAttr(o.sitemap_url || '')}">
					</label>
					<label>
						<span>Blog Categories</span>
						<input type="text" name="blogCategories" value="${escapeAttr(o.blog_categories || '')}">
					</label>
					<label>
						<span>Needs Multi-Language</span>
						<div class="radio-group">
							<label class="radio-label"><input type="radio" name="needsMultiLanguage" value="true" ${o.needs_multi_language ? 'checked' : ''}><span>Yes</span></label>
							<label class="radio-label"><input type="radio" name="needsMultiLanguage" value="false" ${!o.needs_multi_language ? 'checked' : ''}><span>No</span></label>
						</div>
					</label>
					<label>
						<span>Property Categories</span>
						<input type="text" name="propertyCategories" value="${escapeAttr(o.property_categories || '')}">
					</label>
					<label>
						<span>Other Pages</span>
						<input type="text" name="otherPages" value="${escapeAttr(o.other_pages || '')}">
					</label>
				</div>
			</div>
			
			<!-- Step 7: Final Details -->
			<div style="border-bottom: 1px solid var(--border); padding-bottom: 20px;">
				<h4 style="margin: 0 0 16px 0; font-size: 1.1rem; color: var(--primary);">Step 7: Final Details</h4>
				<div style="display: grid; gap: 16px;">
					<label>
						<span>Preferred Languages</span>
						<div class="checkbox-group">
							${preferredLanguagesOptions.map(lang => {
								const checked = Array.isArray(o.preferred_languages) && o.preferred_languages.includes(lang);
								return `<label class="checkbox-label">
									<input type="checkbox" name="preferredLanguages" value="${escapeAttr(lang)}" ${checked ? 'checked' : ''}>
									<span>${escapeHtml(lang)}</span>
								</label>`;
							}).join('')}
						</div>
					</label>
					<label>
						<span>Additional Notes</span>
						<textarea name="additionalNotes" rows="4">${escapeHtml(o.additional_notes || '')}</textarea>
					</label>
				</div>
			</div>
			
			<div class="form-actions" style="margin-top: 24px;">
				<button type="button" class="btn" id="cancelEditBtn">Cancel</button>
				<button type="submit" class="btn primary">Save Changes</button>
			</div>
		</form>
	`;
}

function renderAdminFields(project) {
	return `
		<form id="adminFieldsForm" class="form-fields" style="display: grid; gap: 24px;">
			<div class="grid-2">
				<label>
					<span>Hourly Rate</span>
					<input type="number" name="hourlyRate" value="${project.hourlyRate || ''}" step="0.01" placeholder="0.00">
				</label>
				<label>
					<span>Estimated Hours</span>
					<input type="number" name="estimatedHours" value="${project.estimatedHours || ''}" placeholder="0">
				</label>
			</div>
			
			<div class="grid-2">
				<label>
					<span>Project Start Date</span>
					<input type="date" name="startDate" value="${project.startDate || ''}">
				</label>
				<label>
					<span>Project End Date / Deadline</span>
					<input type="date" name="endDate" value="${project.endDate || ''}">
				</label>
			</div>
			
			<div class="grid-2">
				<label>
					<span>Tool Costs Budget</span>
					<input type="number" name="toolCostsBudget" value="${project.toolCostsBudget || ''}" step="0.01" placeholder="0.00">
				</label>
				<label>
					<span>Outsourcing Budget</span>
					<input type="number" name="outsourcingBudget" value="${project.outsourcingBudget || ''}" step="0.01" placeholder="0.00">
				</label>
			</div>
			
			<label>
				<span>Payment Terms</span>
				<textarea name="paymentTerms" rows="3" placeholder="e.g., 50% upfront, 50% on completion">${escapeHtml(project.paymentTerms || '')}</textarea>
			</label>
			
			<label>
				<span>Project Brief / Notes</span>
				<textarea name="projectBrief" rows="4" placeholder="Additional project details, requirements, or notes...">${escapeHtml(project.projectBrief || '')}</textarea>
			</label>
			
			<div class="form-actions">
				<button type="submit" class="btn primary">Save Project Details</button>
			</div>
		</form>
	`;
}

function setupDetailsListeners(project, onboarding, isDraft) {
	// Edit customer info button
	const editBtn = document.getElementById('editCustomerInfoBtn');
	const displayDiv = document.getElementById('customerInfoDisplay');
	const editDiv = document.getElementById('customerInfoEdit');
	
	if (editBtn && displayDiv && editDiv) {
		editBtn.addEventListener('click', () => {
			const isEditing = editDiv.style.display !== 'none';
			if (isEditing) {
				editDiv.style.display = 'none';
				displayDiv.style.display = 'block';
				editBtn.textContent = 'Edit';
			} else {
				displayDiv.style.display = 'none';
				editDiv.style.display = 'block';
				editBtn.textContent = 'Cancel';
			}
		});
	}
	
	// Cancel edit button
	const cancelBtn = document.getElementById('cancelEditBtn');
	if (cancelBtn && displayDiv && editDiv) {
		cancelBtn.addEventListener('click', () => {
			editDiv.style.display = 'none';
			displayDiv.style.display = 'block';
			editBtn.textContent = 'Edit';
		});
	}
	
	// Save customer info form
	const customerForm = document.getElementById('customerInfoEditForm');
	if (customerForm) {
		customerForm.addEventListener('submit', async (e) => {
			e.preventDefault();
			const formData = new FormData(customerForm);
			
			// Collect all fields from the edit form
			const updates = {
				// Step 1: Basic Info
				full_name: formData.get('fullName') || null,
				contact_email: formData.get('email') || null,
				company_name: formData.get('companyName') || null,
				role: formData.get('role') || null,
				current_website_url: formData.get('currentWebsiteUrl') || null,
				
				// Step 2: Project Type & Services
				website_type: formData.get('websiteType') || null,
				services_interested: formData.getAll('servicesInterested'),
				needs_branding: formData.get('needsBranding') === 'true',
				needs_migration: formData.get('needsMigration') === 'true',
				migration_from_platform: formData.get('migrationFromPlatform') || null,
				other_services: formData.get('otherServices') || null,
				
				// Step 3: Business Details
				business_description: formData.get('businessDescription') || null,
				main_goals: formData.get('mainGoals') || null,
				what_makes_stand_out: formData.get('whatMakesStandOut') || null,
				target_customer: formData.get('targetCustomer') || null,
				
				// Step 4: Budget, Timeline & Readiness
				expected_budget: formData.get('expectedBudget') || null,
				needs_help_with: formData.getAll('needsHelpWith'),
				ideal_launch_date: formData.get('idealLaunchDate') || null,
				preferred_communication: formData.get('preferredCommunication') || null,
				
				// Step 5: Creative Direction
				style_words: formData.get('styleWords') || null,
				has_brand_assets: formData.get('hasBrandAssets') || null,
				brand_assets_link: formData.get('brandAssetsLink') || null,
				has_website_copy: formData.get('hasWebsiteCopy') || null,
				website_copy_link: formData.get('websiteCopyLink') || null,
				pinterest_moodboard_url: formData.get('pinterestMoodboardUrl') || null,
				inspiration_websites: formData.get('inspirationWebsites') ? formData.get('inspirationWebsites').split('\n').filter(url => url.trim()) : [],
				
				// Step 6: Website Structure
				needed_pages: formData.getAll('neededPages'),
				has_sitemap: formData.get('hasSitemap') === 'true',
				sitemap_url: formData.get('sitemapUrl') || null,
				blog_categories: formData.get('blogCategories') || null,
				needs_multi_language: formData.get('needsMultiLanguage') === 'true',
				property_categories: formData.get('propertyCategories') || null,
				other_pages: formData.get('otherPages') || null,
				
				// Step 7: Final Details
				preferred_languages: formData.getAll('preferredLanguages'),
				additional_notes: formData.get('additionalNotes') || null
			};
			
			console.log('Saving customer info updates:', updates);
			
			try {
				await saveClientOnboarding(project.id, updates);
				alert('Customer information updated successfully!');
				location.reload();
			} catch (error) {
				console.error('Error updating customer info:', error);
				alert(`Failed to update: ${error.message}`);
			}
		});
	}
	
	// Save admin fields form
	const adminForm = document.getElementById('adminFieldsForm');
	if (adminForm) {
		adminForm.addEventListener('submit', async (e) => {
			e.preventDefault();
			const formData = new FormData(adminForm);
			
			const updates = {
				hourlyRate: formData.get('hourlyRate') ? Number(formData.get('hourlyRate')) : null,
				estimatedHours: formData.get('estimatedHours') ? Number(formData.get('estimatedHours')) : null,
				startDate: formData.get('startDate') || null,
				endDate: formData.get('endDate') || null,
				toolCostsBudget: formData.get('toolCostsBudget') ? Number(formData.get('toolCostsBudget')) : null,
				outsourcingBudget: formData.get('outsourcingBudget') ? Number(formData.get('outsourcingBudget')) : null,
				paymentTerms: formData.get('paymentTerms') || null,
				projectBrief: formData.get('projectBrief') || null
			};
			
			try {
				await updateProject(project.id, updates);
				alert('Project details saved successfully!');
				location.reload();
			} catch (error) {
				console.error('Error updating project:', error);
				alert(`Failed to save: ${error.message}`);
			}
		});
	}
	
	// Start Project button
	const startBtn = document.getElementById('startProjectBtn');
	if (startBtn && isDraft) {
		startBtn.addEventListener('click', async () => {
			if (!confirm('Are you sure you want to start this project? This will change the status to "Active" and make it available in the project workflow.')) {
				return;
			}
			
			try {
				startBtn.disabled = true;
				startBtn.textContent = 'Starting...';
				
				// Update project status to active and set started_at timestamp
				await updateProject(project.id, {
					projectStatus: 'active',
					startedAt: new Date().toISOString()
				});
				
				alert('Project started successfully!');
				location.reload();
			} catch (error) {
				console.error('Error starting project:', error);
				alert(`Failed to start project: ${error.message}`);
				startBtn.disabled = false;
				startBtn.textContent = '🚀 Start Project';
			}
		});
	}
	
	// Delete Project button
	const deleteBtn = document.getElementById('deleteProjectBtn');
	if (deleteBtn) {
		deleteBtn.addEventListener('click', async () => {
			const projectName = project.companyName || project.projectScope || 'this project';
			if (!confirm(`Are you sure you want to delete "${projectName}"? This action cannot be undone and will delete all associated data (tasks, assets, onboarding data, etc.).`)) {
				return;
			}
			
			// Double confirmation for safety
			if (!confirm('This is your final warning. Are you absolutely sure you want to delete this project?')) {
				return;
			}
			
			try {
				deleteBtn.disabled = true;
				deleteBtn.textContent = 'Deleting...';
				
				await deleteProject(project.id);
				
				alert('Project deleted successfully!');
				// Clear current project selection and redirect to overview
				setCurrentProjectId(null);
				await renderProjectOptions();
				window.location.hash = '#/overview';
				location.reload();
			} catch (error) {
				console.error('Error deleting project:', error);
				alert(`Failed to delete project: ${error.message}`);
				deleteBtn.disabled = false;
				deleteBtn.textContent = '🗑️ Delete Project';
			}
		});
	}
}

// Public Onboarding Form (FitCheck) - No authentication required
async function renderPublicOnboarding(project) {
	// Get token and submitted status from hash query params
	// Hash format: #/fitcheck?token=xxx&submitted=true
	const hash = window.location.hash || '';
	const hashMatch = hash.match(/\?(.+)$/);
	const urlParams = hashMatch ? new URLSearchParams(hashMatch[1]) : new URLSearchParams();
	const token = urlParams.get('token');
	const submitted = urlParams.get('submitted') === 'true';
	
	console.log('renderPublicOnboarding called with:', { hash, token, submitted, project });
	
	let existingProject = null;
	if (token) {
		existingProject = await getProjectByToken(token);
		console.log('Found existing project:', existingProject?.id);
	}
	
	// Check if form was already submitted (via URL param or project status)
	if (submitted || (existingProject && existingProject.onboardingCompletedAt)) {
		console.log('Showing thank you page');
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="onboarding-form-container">
					<div class="onboarding-form-header">
						<h2>Thank You!</h2>
						<p class="form-step-description">Your FitCheck form has been submitted successfully.</p>
					</div>
					<div class="form-completion-message" style="text-align: center; padding: 40px 20px;">
						<div style="font-size: 48px; margin-bottom: 20px;">✅</div>
						<h3 style="margin: 0 0 16px 0;">We've received your information</h3>
						<p style="color: var(--text-secondary); margin: 0 0 24px 0; max-width: 600px; margin-left: auto; margin-right: auto;">
							Our team will review your submission and get back to you within 24-48 hours. 
							You'll receive a confirmation email shortly with next steps.
						</p>
						${existingProject ? `
							<p style="color: var(--text-secondary); font-size: 0.9rem; margin-top: 24px;">
								Project Reference: ${escapeHtml(existingProject.id.substring(0, 8))}...
							</p>
						` : ''}
					</div>
				</div>
			</section>
		`;
		return;
	}
	
	// Initialize form state
	const formState = {
		currentStep: 1,
		data: existingProject ? (await getClientOnboarding(existingProject.id)) || {} : {}
	};
	
	// If project exists but no onboarding data, initialize empty
	if (!formState.data || Object.keys(formState.data).length === 0) {
		formState.data = {
			fullName: '',
			email: '',
			companyName: '',
			role: '',
			currentWebsiteUrl: '',
			servicesInterested: [],
			websiteType: '',
			needsBranding: false,
			needsMigration: false,
			migrationFromPlatform: '',
			otherServices: '',
			businessDescription: '',
			mainGoals: '',
			whatMakesStandOut: '',
			targetCustomer: '',
			expectedBudget: '',
			needsHelpWith: [],
			idealLaunchDate: '',
			preferredCommunication: '',
			styleWords: '',
			hasBrandAssets: '',
			brandAssetsLink: '',
			hasWebsiteCopy: '',
			websiteCopyLink: '',
			inspirationWebsites: [],
			pinterestMoodboardUrl: '',
			neededPages: [],
			hasSitemap: false,
			sitemapUrl: '',
			blogCategories: '',
			needsMultiLanguage: false,
			propertyCategories: '',
			otherPages: '',
			preferredLanguages: [],
			additionalInfo: ''
		};
	}
	
	// Render the public form with intro
	renderPublicForm(formState, existingProject);
	
	// Helper function to render form step HTML (reused from renderOnboarding)
	function renderFormStepHTML(step, data) {
		// This will be populated with the same logic from renderOnboarding's renderForm()
		// For now, we'll inline a simplified version
		// TODO: Extract to shared function for better code reuse
		return renderOnboardingFormStep(step, data);
	}
	
	function renderPublicForm(state, project) {
		const totalSteps = 7;
		const progress = (state.currentStep / totalSteps) * 100;
		
		appRoot.innerHTML = `
			<section class="panel section">
				<div class="onboarding-form-container">
					<div class="onboarding-form-header">
						<h2>FitCheck Form</h2>
						<p class="form-step-description">Let's get to know your project and see if we're a good fit!</p>
					</div>
					
					${state.currentStep === 1 ? `
						<div class="form-intro-section" style="margin-bottom: 32px; padding: 24px; background: var(--elev); border-radius: 12px;">
							<h3 style="margin: 0 0 16px 0;">Welcome to FitCheck</h3>
							<p style="margin: 0 0 20px 0; color: var(--text-secondary);">
								This form helps us understand your project needs and ensures we can provide the best service. 
								The process takes about 10-15 minutes to complete.
							</p>
							<div style="margin-bottom: 20px;">
								<h4 style="margin: 0 0 12px 0; font-size: 1rem;">What to expect:</h4>
								<ul style="margin: 0; padding-left: 20px; color: var(--text-secondary);">
									<li>7 simple steps covering your project details</li>
									<li>You can save and come back later</li>
									<li>We'll review your submission and get back to you within 24-48 hours</li>
								</ul>
							</div>
							${project ? `
								<div class="form-notice" style="margin-top: 16px; padding: 12px; background: var(--panel); border-radius: 8px;">
									<p style="margin: 0; font-size: 0.9rem; color: var(--text-secondary);">
										📝 You're continuing a previous submission. Your progress has been saved.
									</p>
								</div>
							` : ''}
						</div>
					` : ''}
					
					<div class="form-progress">
						<div class="progress-bar">
							<div class="progress-fill" style="width: ${progress}%"></div>
						</div>
						<div class="progress-text">Step ${state.currentStep} of ${totalSteps}</div>
					</div>
					
					<form id="publicOnboardingForm" class="onboarding-form">
						${renderOnboardingFormStep(state.currentStep, state.data)}
					</form>
					
					<div class="form-actions">
						${state.currentStep > 1 ? `<button class="btn" id="prevBtn">Previous</button>` : '<div></div>'}
						${state.currentStep < totalSteps ? 
							`<button class="btn primary" id="nextBtn">Next</button>` : 
							`<button class="btn primary" id="submitBtn">Submit FitCheck</button>`
						}
					</div>
				</div>
			</section>
		`;
		
		// Setup form listeners
		setupPublicFormListeners(state, project);
	}
	
	// Extract form step rendering to shared function
	function renderOnboardingFormStep(step, d) {
		let stepContent = '';
		
		// Step 1: Basic Info
		if (step === 1) {
			stepContent = `
				<div class="form-step" data-step="1">
					<h4>Basic Info</h4>
					<p class="form-step-description">Identify who is filling the form + contact details</p>
					<div class="form-fields">
						<label>
							<span>Full name <span class="required">*</span></span>
							<input type="text" name="fullName" value="${escapeAttr(d.fullName || '')}" required>
						</label>
						<label>
							<span>Email <span class="required">*</span></span>
							<input type="email" name="email" value="${escapeAttr(d.email || '')}" required>
						</label>
						<label>
							<span>Company name</span>
							<input type="text" name="companyName" value="${escapeAttr(d.companyName || '')}">
						</label>
						<label>
							<span>Role</span>
							<select name="role">
								<option value="">-- Select --</option>
								<option value="CEO" ${d.role === 'CEO' ? 'selected' : ''}>CEO</option>
								<option value="Founder" ${d.role === 'Founder' ? 'selected' : ''}>Founder</option>
								<option value="Marketing Lead" ${d.role === 'Marketing Lead' ? 'selected' : ''}>Marketing Lead</option>
								<option value="Designer" ${d.role === 'Designer' ? 'selected' : ''}>Designer</option>
								<option value="Other" ${d.role === 'Other' ? 'selected' : ''}>Other</option>
							</select>
						</label>
						<label>
							<span>Current website URL (optional)</span>
							<input type="url" name="currentWebsiteUrl" value="${escapeAttr(d.currentWebsiteUrl || '')}" placeholder="https://example.com">
						</label>
					</div>
				</div>
			`;
		}
		// Step 2: Project Type & Services
		else if (step === 2) {
			const services = ['Branding / Rebranding', 'Website design', 'Website development', 'Full website design + development', 'Other'];
			const websiteTypes = ['Service website', 'E-commerce', 'SaaS/Product site', 'Portfolio', 'Blog/Content site', 'Real estate listing platform', 'Other'];
			const hasBranding = (d.servicesInterested || []).includes('Branding / Rebranding');
			const hasOther = (d.servicesInterested || []).includes('Other');
			const hasMigration = d.needsMigration;
			
			stepContent = `
				<div class="form-step" data-step="2">
					<h4>Project Type & Services Needed</h4>
					<p class="form-step-description">Understand what they want and at what level</p>
					<div class="form-fields">
						<label>
							<span>What services are you interested in? <span class="required">*</span></span>
							<div class="checkbox-group">
								${services.map(s => `
									<label class="checkbox-label">
										<input type="checkbox" name="servicesInterested" value="${escapeAttr(s)}" ${(d.servicesInterested || []).includes(s) ? 'checked' : ''}>
										<span>${escapeHtml(s)}</span>
									</label>
								`).join('')}
							</div>
							<input type="text" name="otherServices" value="${escapeAttr(d.otherServices || '')}" placeholder="Please specify" style="margin-top: 8px; display: ${hasOther ? 'block' : 'none'};">
						</label>
						<label>
							<span>What type of website are you building? <span class="required">*</span></span>
							<select name="websiteType" required>
								<option value="">-- Select --</option>
								${websiteTypes.map(t => `<option value="${escapeAttr(t)}" ${d.websiteType === t ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}
							</select>
						</label>
						${hasBranding ? `
							<label>
								<span>Do you need branding?</span>
								<div class="radio-group">
									<label class="radio-label"><input type="radio" name="needsBranding" value="true" ${d.needsBranding ? 'checked' : ''}><span>Yes</span></label>
									<label class="radio-label"><input type="radio" name="needsBranding" value="false" ${!d.needsBranding ? 'checked' : ''}><span>No</span></label>
								</div>
							</label>
						` : ''}
						${hasMigration ? `
							<label>
								<span>From which platform?</span>
								<input type="text" name="migrationFromPlatform" value="${escapeAttr(d.migrationFromPlatform || '')}" placeholder="e.g., WordPress, Shopify, Wix">
							</label>
						` : ''}
					</div>
				</div>
			`;
		}
		// Step 3: Business Details
		else if (step === 3) {
			stepContent = `
				<div class="form-step" data-step="3">
					<h4>Business Details & Strategy Context</h4>
					<p class="form-step-description">Understand the business so design/content can be aligned</p>
					<div class="form-fields">
						<label>
							<span>What does your business do? <span class="required">*</span></span>
							<textarea name="businessDescription" rows="4" required>${escapeHtml(d.businessDescription || '')}</textarea>
						</label>
						<label>
							<span>What are your main goals for this website? <span class="required">*</span></span>
							<textarea name="mainGoals" rows="4" required>${escapeHtml(d.mainGoals || '')}</textarea>
						</label>
						<label>
							<span>What makes you stand out? How should people perceive you? <span class="required">*</span></span>
							<textarea name="whatMakesStandOut" rows="4" required>${escapeHtml(d.whatMakesStandOut || '')}</textarea>
						</label>
						<label>
							<span>Who is your target customer? <span class="required">*</span></span>
							<textarea name="targetCustomer" rows="4" required>${escapeHtml(d.targetCustomer || '')}</textarea>
						</label>
					</div>
				</div>
			`;
		}
		// Step 4: Budget, Timeline & Readiness
		else if (step === 4) {
			const budgetOptions = [
				{ value: 'A', label: 'Under €3,000' },
				{ value: 'B', label: '€3,000 - €6,000' },
				{ value: 'C', label: '€6,000 - €12,000' },
				{ value: 'D', label: '€12,000 - €25,000' },
				{ value: 'E', label: '€25,000+' }
			];
			const helpOptions = ['Domain & Hosting', 'Copywriting', 'Branding/Visual Identity', 'Images/Media', 'Email Marketing setup', 'Booking or Calendars', 'Payment integrations', 'CRM (HubSpot)', 'Quiz/forms'];
			const lowBudget = ['A', 'B'].includes(d.expectedBudget);
			const isServiceWebsite = d.websiteType === 'Service website';
			
			stepContent = `
				<div class="form-step" data-step="4">
					<h4>Budget, Timeline & Readiness</h4>
					<p class="form-step-description">Qualify if they are a fit and how ready they are</p>
					<div class="form-fields">
						<label>
							<span>Expected budget <span class="required">*</span></span>
							<div class="radio-group">
								${budgetOptions.map(opt => `
									<label class="radio-label">
										<input type="radio" name="expectedBudget" value="${opt.value}" ${d.expectedBudget === opt.value ? 'checked' : ''} required>
										<span>${escapeHtml(opt.label)}</span>
									</label>
								`).join('')}
							</div>
							${lowBudget && isServiceWebsite ? `
								<div class="form-notice" style="margin-top: 12px; padding: 12px; background: var(--elev); border-radius: 8px;">
									<p class="muted">💡 For smaller budgets, consider using our template service or consultation package.</p>
								</div>
							` : ''}
						</label>
						<label>
							<span>Do you need help with any of these?</span>
							<div class="checkbox-group">
								${helpOptions.map(opt => `
									<label class="checkbox-label">
										<input type="checkbox" name="needsHelpWith" value="${escapeAttr(opt)}" ${(d.needsHelpWith || []).includes(opt) ? 'checked' : ''}>
										<span>${escapeHtml(opt)}</span>
									</label>
								`).join('')}
							</div>
						</label>
						<label>
							<span>Ideal launch date</span>
							<input type="date" name="idealLaunchDate" value="${d.idealLaunchDate || ''}">
						</label>
						<label>
							<span>Preferred communication method <span class="required">*</span></span>
							<select name="preferredCommunication" required>
								<option value="">-- Select --</option>
								<option value="Email" ${d.preferredCommunication === 'Email' ? 'selected' : ''}>Email</option>
								<option value="WhatsApp" ${d.preferredCommunication === 'WhatsApp' ? 'selected' : ''}>WhatsApp</option>
								<option value="Zoom" ${d.preferredCommunication === 'Zoom' ? 'selected' : ''}>Zoom</option>
								<option value="Other" ${d.preferredCommunication === 'Other' ? 'selected' : ''}>Other</option>
							</select>
						</label>
					</div>
				</div>
			`;
		}
		// Step 5: Creative Direction
		else if (step === 5) {
			const hasBrandAssets = d.hasBrandAssets === 'yes';
			const copyFromDoc = d.hasWebsiteCopy === 'from_doc';
			
			stepContent = `
				<div class="form-step" data-step="5">
					<h4>Creative Direction & Inspiration</h4>
					<p class="form-step-description">Collect references for the creative direction</p>
					<div class="form-fields">
						<label>
							<span>Words that describe the style</span>
							<input type="text" name="styleWords" value="${escapeAttr(d.styleWords || '')}" placeholder="e.g., modern, minimalist, bold, playful">
						</label>
						<label>
							<span>Do you have existing brand assets?</span>
							<select name="hasBrandAssets">
								<option value="">-- Select --</option>
								<option value="yes" ${d.hasBrandAssets === 'yes' ? 'selected' : ''}>Yes – upload link</option>
								<option value="not_yet" ${d.hasBrandAssets === 'not_yet' ? 'selected' : ''}>Not yet</option>
								<option value="waiting" ${d.hasBrandAssets === 'waiting' ? 'selected' : ''}>Waiting for it to be finalized</option>
							</select>
						</label>
						${hasBrandAssets ? `
							<label>
								<span>Brand assets link</span>
								<input type="url" name="brandAssetsLink" value="${escapeAttr(d.brandAssetsLink || '')}" placeholder="https://drive.google.com/...">
							</label>
						` : ''}
						<label>
							<span>Do you already have website copy?</span>
							<select name="hasWebsiteCopy">
								<option value="">-- Select --</option>
								<option value="from_website" ${d.hasWebsiteCopy === 'from_website' ? 'selected' : ''}>Yes – use from current website</option>
								<option value="from_doc" ${d.hasWebsiteCopy === 'from_doc' ? 'selected' : ''}>Yes – share Google doc</option>
								<option value="not_yet" ${d.hasWebsiteCopy === 'not_yet' ? 'selected' : ''}>Not yet</option>
							</select>
						</label>
						${copyFromDoc ? `
							<label>
								<span>Website copy link</span>
								<input type="url" name="websiteCopyLink" value="${escapeAttr(d.websiteCopyLink || '')}" placeholder="https://docs.google.com/...">
							</label>
						` : ''}
						<label>
							<span>Link 2–3 websites you like</span>
							<div id="inspirationWebsitesContainer">
								${(d.inspirationWebsites || ['']).map((url, idx) => `
									<div class="url-input-group" style="display: flex; gap: 8px; margin-bottom: 8px;">
										<input type="url" name="inspirationWebsites" value="${escapeAttr(url)}" placeholder="https://example.com" style="flex: 1;">
										${idx > 0 ? `<button type="button" class="btn-icon-small remove-url-btn" data-index="${idx}">×</button>` : ''}
									</div>
								`).join('')}
								${(d.inspirationWebsites || []).length < 3 ? `
									<button type="button" class="btn btn-sm" id="addInspirationUrlBtn" style="margin-top: 8px;">+ Add URL</button>
								` : ''}
							</div>
						</label>
						<label>
							<span>Pinterest moodboard URL (optional)</span>
							<input type="url" name="pinterestMoodboardUrl" value="${escapeAttr(d.pinterestMoodboardUrl || '')}" placeholder="https://pinterest.com/...">
						</label>
					</div>
				</div>
			`;
		}
		// Step 6: Website Structure
		else if (step === 6) {
			const pages = ['Home', 'About', 'Contact', 'Services', 'Blog', 'Pricing', 'Portfolio', 'Courses / Academy', 'Other'];
			const hasBlog = (d.neededPages || []).includes('Blog');
			const hasCourses = (d.neededPages || []).includes('Courses / Academy');
			const hasOther = (d.neededPages || []).includes('Other');
			const isRealEstate = d.websiteType === 'Real estate listing platform';
			const manyPages = (d.neededPages || []).length > 10;
			
			stepContent = `
				<div class="form-step" data-step="6">
					<h4>Website Structure (Sitemap & Content)</h4>
					<p class="form-step-description">Define the size of the project and structure</p>
					<div class="form-fields">
						<label>
							<span>What pages do you need? <span class="required">*</span></span>
							<div class="checkbox-group">
								${pages.map(p => `
									<label class="checkbox-label">
										<input type="checkbox" name="neededPages" value="${escapeAttr(p)}" ${(d.neededPages || []).includes(p) ? 'checked' : ''}>
										<span>${escapeHtml(p)}</span>
									</label>
								`).join('')}
							</div>
							<input type="text" name="otherPages" value="${escapeAttr(d.otherPages || '')}" placeholder="Please specify other pages" style="margin-top: 8px; display: ${hasOther ? 'block' : 'none'};">
							${manyPages ? `
								<div class="form-notice" style="margin-top: 12px; padding: 12px; background: var(--elev); border-radius: 8px;">
									<p class="muted">📋 This qualifies as a larger project. We'll discuss scope in detail.</p>
								</div>
							` : ''}
						</label>
						${hasBlog ? `
							<label>
								<span>Do you have blog categories?</span>
								<input type="text" name="blogCategories" value="${escapeAttr(d.blogCategories || '')}" placeholder="e.g., Design, Development, Marketing">
							</label>
						` : ''}
						${hasCourses ? `
							<label>
								<span>Do you need multi-language support?</span>
								<div class="radio-group">
									<label class="radio-label"><input type="radio" name="needsMultiLanguage" value="true" ${d.needsMultiLanguage ? 'checked' : ''}><span>Yes</span></label>
									<label class="radio-label"><input type="radio" name="needsMultiLanguage" value="false" ${!d.needsMultiLanguage ? 'checked' : ''}><span>No</span></label>
								</div>
							</label>
						` : ''}
						${isRealEstate ? `
							<label>
								<span>Property categories</span>
								<input type="text" name="propertyCategories" value="${escapeAttr(d.propertyCategories || '')}" placeholder="e.g., Residential, Commercial, Land">
							</label>
						` : ''}
						<label>
							<span>Do you have a sitemap?</span>
							<div class="radio-group">
								<label class="radio-label"><input type="radio" name="hasSitemap" value="true" ${d.hasSitemap ? 'checked' : ''}><span>Yes</span></label>
								<label class="radio-label"><input type="radio" name="hasSitemap" value="false" ${!d.hasSitemap ? 'checked' : ''}><span>No</span></label>
							</div>
						</label>
						${d.hasSitemap ? `
							<label>
								<span>Sitemap URL or upload</span>
								<input type="url" name="sitemapUrl" value="${escapeAttr(d.sitemapUrl || '')}" placeholder="https://example.com/sitemap.xml or file link">
							</label>
						` : ''}
					</div>
				</div>
			`;
		}
		// Step 7: Final Details
		else if (step === 7) {
			const languages = ['English', 'Danish', 'German', 'French', 'Spanish', 'Other'];
			
			stepContent = `
				<div class="form-step" data-step="7">
					<h4>Final Details</h4>
					<p class="form-step-description">Express preferences or add missing context</p>
					<div class="form-fields">
						<label>
							<span>Preferred languages for website</span>
							<div class="checkbox-group">
								${languages.map(lang => `
									<label class="checkbox-label">
										<input type="checkbox" name="preferredLanguages" value="${escapeAttr(lang)}" ${(d.preferredLanguages || []).includes(lang) ? 'checked' : ''}>
										<span>${escapeHtml(lang)}</span>
									</label>
								`).join('')}
							</div>
						</label>
						<label>
							<span>Anything else you'd like us to know? (optional)</span>
							<textarea name="additionalNotes" rows="4">${escapeHtml(d.additionalNotes || '')}</textarea>
						</label>
						<div class="form-completion-message" style="margin-top: 24px; padding: 16px; background: var(--elev); border-radius: 8px; border-left: 4px solid var(--primary);">
							<h5 style="margin: 0 0 8px 0;">What happens next?</h5>
							<p class="muted" style="margin: 0;">
								After you submit this form, we'll review your information and get back to you within 24-48 hours. 
								We'll schedule a call to discuss your project in detail and provide a customized proposal.
							</p>
						</div>
					</div>
				</div>
			`;
		}
		
		return stepContent;
	}
	
	function setupPublicFormListeners(state, project) {
		// Next button
		const nextBtn = document.getElementById('nextBtn');
		if (nextBtn) {
			nextBtn.addEventListener('click', () => {
				if (validatePublicStep(state.currentStep)) {
					savePublicStepData(state);
					state.currentStep++;
					renderPublicForm(state, project);
				}
			});
		}
		
		// Previous button
		const prevBtn = document.getElementById('prevBtn');
		if (prevBtn) {
			prevBtn.addEventListener('click', () => {
				state.currentStep--;
				renderPublicForm(state, project);
			});
		}
		
		// Submit button
		const submitBtn = document.getElementById('submitBtn');
		if (submitBtn) {
			submitBtn.addEventListener('click', async (e) => {
				e.preventDefault();
				if (validatePublicStep(state.currentStep)) {
					savePublicStepData(state);
					await submitPublicForm(state, project);
				}
			});
		}
		
		// Dynamic handlers for conditional fields
		setupPublicDynamicHandlers(state, project);
	}
	
	function setupPublicDynamicHandlers(state, project) {
		// Services checkbox - show/hide other services
		document.querySelectorAll('input[name="servicesInterested"]').forEach(cb => {
			cb.addEventListener('change', () => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				const checked = Array.from(document.querySelectorAll('input[name="servicesInterested"]:checked')).map(c => c.value);
				state.data.servicesInterested = checked;
				
				// Show/hide "Other" input
				const otherInput = document.querySelector('input[name="otherServices"]');
				if (otherInput) {
					otherInput.style.display = checked.includes('Other') ? 'block' : 'none';
				}
				
				// Check for migration
				state.data.needsMigration = checked.some(s => s.toLowerCase().includes('migration'));
				
				// Re-render to show conditional fields
				renderPublicForm(state, project);
			});
		});
		
		// Brand assets dropdown
		const brandAssetsSelect = document.querySelector('select[name="hasBrandAssets"]');
		if (brandAssetsSelect) {
			brandAssetsSelect.addEventListener('change', () => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				state.data.hasBrandAssets = brandAssetsSelect.value;
				renderPublicForm(state, project);
			});
		}
		
		// Website copy dropdown
		const copySelect = document.querySelector('select[name="hasWebsiteCopy"]');
		if (copySelect) {
			copySelect.addEventListener('change', () => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				state.data.hasWebsiteCopy = copySelect.value;
				renderPublicForm(state, project);
			});
		}
		
		// Add inspiration URL
		const addUrlBtn = document.getElementById('addInspirationUrlBtn');
		if (addUrlBtn) {
			addUrlBtn.addEventListener('click', () => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				if ((state.data.inspirationWebsites || []).length < 3) {
					if (!state.data.inspirationWebsites) state.data.inspirationWebsites = [''];
					state.data.inspirationWebsites.push('');
					renderPublicForm(state, project);
				}
			});
		}
		
		// Remove URL buttons
		document.querySelectorAll('.remove-url-btn').forEach(btn => {
			btn.addEventListener('click', (e) => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				const index = parseInt(e.target.dataset.index || e.target.closest('.remove-url-btn')?.dataset.index || '0');
				if (!isNaN(index) && index > 0 && state.data.inspirationWebsites) {
					state.data.inspirationWebsites.splice(index, 1);
					renderPublicForm(state, project);
				}
			});
		});
		
		// Sitemap radio
		document.querySelectorAll('input[name="hasSitemap"]').forEach(radio => {
			radio.addEventListener('change', () => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				state.data.hasSitemap = radio.value === 'true';
				renderPublicForm(state, project);
			});
		});
		
		// Needed pages checkbox
		document.querySelectorAll('input[name="neededPages"]').forEach(cb => {
			cb.addEventListener('change', () => {
				// Save current form data before re-rendering
				savePublicStepData(state);
				
				const checked = Array.from(document.querySelectorAll('input[name="neededPages"]:checked')).map(c => c.value);
				state.data.neededPages = checked;
				
				// Show/hide "Other" input
				const otherInput = document.querySelector('input[name="otherPages"]');
				if (otherInput) {
					otherInput.style.display = checked.includes('Other') ? 'block' : 'none';
				}
				
				// Re-render to show conditional fields
				renderPublicForm(state, project);
			});
		});
	}
	
	function validatePublicStep(step) {
		const stepElement = document.querySelector(`[data-step="${step}"]`);
		if (!stepElement) return true;
		
		const requiredFields = stepElement.querySelectorAll('[required]');
		let isValid = true;
		
		requiredFields.forEach(field => {
			if (!field.value.trim()) {
				isValid = false;
				field.style.borderColor = 'var(--danger)';
			} else {
				field.style.borderColor = '';
			}
		});
		
		return isValid;
	}
	
	function savePublicStepData(state) {
		const form = document.getElementById('publicOnboardingForm');
		if (!form) {
			console.warn('Form not found when trying to save step data');
			return;
		}
		
		const formData = new FormData(form);
		const d = state.data;
		
		console.log('Saving step data from form. Form found:', !!form);
		console.log('Form inputs count:', form.querySelectorAll('input, select, textarea').length);
		console.log('Current step:', state.currentStep);
		
		// IMPORTANT: Read ALL fields from the form, not just current step
		// This ensures we capture data from all steps, even if they're not visible
		// Use FormData.get() first, then fallback to querySelector for hidden fields
		
		// Step 1: Basic Info
		d.fullName = formData.get('fullName') || form.querySelector('[name="fullName"]')?.value || d.fullName || '';
		d.email = formData.get('email') || form.querySelector('[name="email"]')?.value || d.email || '';
		d.companyName = formData.get('companyName') || form.querySelector('[name="companyName"]')?.value || d.companyName || '';
		d.role = formData.get('role') || form.querySelector('[name="role"]')?.value || d.role || '';
		d.currentWebsiteUrl = formData.get('currentWebsiteUrl') || form.querySelector('[name="currentWebsiteUrl"]')?.value || d.currentWebsiteUrl || '';
		
		// Step 2: Project Type & Services
		const servicesInterestedCheckboxes = form.querySelectorAll('[name="servicesInterested"]:checked');
		if (servicesInterestedCheckboxes.length > 0) {
			d.servicesInterested = Array.from(servicesInterestedCheckboxes).map(cb => cb.value);
		} else if (formData.getAll('servicesInterested').length > 0) {
			d.servicesInterested = formData.getAll('servicesInterested');
		} else {
			// Don't overwrite if no checkboxes found - preserve existing data
		}
		
		d.websiteType = formData.get('websiteType') || form.querySelector('[name="websiteType"]')?.value || d.websiteType || '';
		
		const needsBrandingRadio = form.querySelector('[name="needsBranding"]:checked');
		if (needsBrandingRadio) {
			d.needsBranding = needsBrandingRadio.value === 'true';
		}
		
		const needsMigrationCheckbox = form.querySelector('[name="needsMigration"]:checked');
		if (needsMigrationCheckbox) {
			d.needsMigration = needsMigrationCheckbox.value === 'true';
		}
		
		d.migrationFromPlatform = formData.get('migrationFromPlatform') || form.querySelector('[name="migrationFromPlatform"]')?.value || d.migrationFromPlatform || '';
		d.otherServices = formData.get('otherServices') || form.querySelector('[name="otherServices"]')?.value || d.otherServices || '';
		
		// Step 3: Business Details
		d.businessDescription = formData.get('businessDescription') || form.querySelector('[name="businessDescription"]')?.value || d.businessDescription || '';
		d.mainGoals = formData.get('mainGoals') || form.querySelector('[name="mainGoals"]')?.value || d.mainGoals || '';
		d.whatMakesStandOut = formData.get('whatMakesStandOut') || form.querySelector('[name="whatMakesStandOut"]')?.value || d.whatMakesStandOut || '';
		d.targetCustomer = formData.get('targetCustomer') || form.querySelector('[name="targetCustomer"]')?.value || d.targetCustomer || '';
		
		// Step 4: Budget, Timeline & Readiness
		d.expectedBudget = formData.get('expectedBudget') || form.querySelector('[name="expectedBudget"]')?.value || d.expectedBudget || '';
		
		const needsHelpWithCheckboxes = form.querySelectorAll('[name="needsHelpWith"]:checked');
		if (needsHelpWithCheckboxes.length > 0) {
			d.needsHelpWith = Array.from(needsHelpWithCheckboxes).map(cb => cb.value);
		} else if (formData.getAll('needsHelpWith').length > 0) {
			d.needsHelpWith = formData.getAll('needsHelpWith');
		}
		
		d.idealLaunchDate = formData.get('idealLaunchDate') || form.querySelector('[name="idealLaunchDate"]')?.value || d.idealLaunchDate || '';
		d.preferredCommunication = formData.get('preferredCommunication') || form.querySelector('[name="preferredCommunication"]')?.value || d.preferredCommunication || '';
		
		// Step 5: Creative Direction
		d.styleWords = formData.get('styleWords') || form.querySelector('[name="styleWords"]')?.value || d.styleWords || '';
		d.hasBrandAssets = formData.get('hasBrandAssets') || form.querySelector('[name="hasBrandAssets"]')?.value || d.hasBrandAssets || '';
		d.brandAssetsLink = formData.get('brandAssetsLink') || form.querySelector('[name="brandAssetsLink"]')?.value || d.brandAssetsLink || '';
		d.hasWebsiteCopy = formData.get('hasWebsiteCopy') || form.querySelector('[name="hasWebsiteCopy"]')?.value || d.hasWebsiteCopy || '';
		d.websiteCopyLink = formData.get('websiteCopyLink') || form.querySelector('[name="websiteCopyLink"]')?.value || d.websiteCopyLink || '';
		
		const inspirationWebsitesInputs = form.querySelectorAll('[name="inspirationWebsites"]');
		if (inspirationWebsitesInputs.length > 0) {
			d.inspirationWebsites = Array.from(inspirationWebsitesInputs).map(input => input.value.trim()).filter(url => url);
		} else if (formData.getAll('inspirationWebsites').length > 0) {
			d.inspirationWebsites = formData.getAll('inspirationWebsites').filter(url => url && url.trim());
		}
		
		d.pinterestMoodboardUrl = formData.get('pinterestMoodboardUrl') || form.querySelector('[name="pinterestMoodboardUrl"]')?.value || d.pinterestMoodboardUrl || '';
		
		// Step 6: Website Structure
		const neededPagesCheckboxes = form.querySelectorAll('[name="neededPages"]:checked');
		if (neededPagesCheckboxes.length > 0) {
			d.neededPages = Array.from(neededPagesCheckboxes).map(cb => cb.value);
		} else if (formData.getAll('neededPages').length > 0) {
			d.neededPages = formData.getAll('neededPages');
		}
		
		const hasSitemapRadio = form.querySelector('[name="hasSitemap"]:checked');
		if (hasSitemapRadio) {
			d.hasSitemap = hasSitemapRadio.value === 'true';
		}
		
		d.sitemapUrl = formData.get('sitemapUrl') || form.querySelector('[name="sitemapUrl"]')?.value || d.sitemapUrl || '';
		d.blogCategories = formData.get('blogCategories') || form.querySelector('[name="blogCategories"]')?.value || d.blogCategories || '';
		
		const needsMultiLanguageRadio = form.querySelector('[name="needsMultiLanguage"]:checked');
		if (needsMultiLanguageRadio) {
			d.needsMultiLanguage = needsMultiLanguageRadio.value === 'true';
		}
		
		d.propertyCategories = formData.get('propertyCategories') || form.querySelector('[name="propertyCategories"]')?.value || d.propertyCategories || '';
		d.otherPages = formData.get('otherPages') || form.querySelector('[name="otherPages"]')?.value || d.otherPages || '';
		
		// Step 7: Final Details
		const preferredLanguagesCheckboxes = form.querySelectorAll('[name="preferredLanguages"]:checked');
		if (preferredLanguagesCheckboxes.length > 0) {
			d.preferredLanguages = Array.from(preferredLanguagesCheckboxes).map(cb => cb.value);
		} else if (formData.getAll('preferredLanguages').length > 0) {
			d.preferredLanguages = formData.getAll('preferredLanguages');
		}
		
		d.additionalNotes = formData.get('additionalNotes') || form.querySelector('[name="additionalNotes"]')?.value || d.additionalNotes || '';
		
		console.log('Saved ALL step data:', {
			fullName: d.fullName,
			email: d.email,
			companyName: d.companyName,
			websiteType: d.websiteType,
			businessDescription: d.businessDescription,
			mainGoals: d.mainGoals,
			expectedBudget: d.expectedBudget,
			styleWords: d.styleWords
		});
	}
	
	async function submitPublicForm(state, existingProject) {
		const submitBtn = document.getElementById('submitBtn');
		try {
			if (submitBtn) {
				submitBtn.disabled = true;
				submitBtn.textContent = 'Submitting...';
			}
			
			// Save current step data one last time - ensure form exists
			console.log('About to save step data before submission');
			savePublicStepData(state);
			
			// Wait a tiny bit to ensure DOM is ready
			await new Promise(resolve => setTimeout(resolve, 100));
			
			// Save again after brief delay to catch any async updates
			savePublicStepData(state);
			
			// IMPORTANT: Read ALL form data directly from the DOM, not just from state
			// This ensures we get the actual current values from all form inputs
			const form = document.getElementById('publicOnboardingForm');
			if (form) {
				const formData = new FormData(form);
				const d = state.data;
				
				// Override state.data with actual form values
				d.fullName = formData.get('fullName') || form.querySelector('[name="fullName"]')?.value || d.fullName || '';
				d.email = formData.get('email') || form.querySelector('[name="email"]')?.value || d.email || '';
				d.companyName = formData.get('companyName') || form.querySelector('[name="companyName"]')?.value || d.companyName || '';
				d.role = formData.get('role') || form.querySelector('[name="role"]')?.value || d.role || '';
				d.currentWebsiteUrl = formData.get('currentWebsiteUrl') || form.querySelector('[name="currentWebsiteUrl"]')?.value || d.currentWebsiteUrl || '';
				d.websiteType = formData.get('websiteType') || form.querySelector('[name="websiteType"]')?.value || d.websiteType || '';
				
				console.log('Form values read directly:', {
					fullName: d.fullName,
					email: d.email,
					companyName: d.companyName,
					websiteType: d.websiteType
				});
			}
			
			const d = state.data;
			
			console.log('Submitting form with data:', d);
			console.log('Sample values:', {
				fullName: d.fullName,
				email: d.email,
				companyName: d.companyName,
				websiteType: d.websiteType,
				role: d.role
			});
			
			// Prepare onboarding data (all fields)
			// Ensure company_name is properly set - prioritize companyName, fallback to fullName
			const companyName = (d.companyName && d.companyName.trim()) || (d.fullName && d.fullName.trim()) || null;
			const websiteType = (d.websiteType && d.websiteType.trim()) || null;
			
			const onboardingData = {
				full_name: d.fullName || null,
				contact_email: d.email || null,
				company_name: companyName,
				role: d.role || null,
				current_website_url: d.currentWebsiteUrl || null,
				services_interested: Array.isArray(d.servicesInterested) ? d.servicesInterested : [],
				website_type: websiteType,
				needs_branding: Boolean(d.needsBranding),
				needs_migration: Boolean(d.needsMigration),
				migration_from_platform: d.migrationFromPlatform || null,
				other_services: d.otherServices || null,
				business_description: d.businessDescription || null,
				main_goals: d.mainGoals || null,
				what_makes_stand_out: d.whatMakesStandOut || null,
				target_customer: d.targetCustomer || null,
				expected_budget: d.expectedBudget || null,
				needs_help_with: Array.isArray(d.needsHelpWith) ? d.needsHelpWith : [],
				ideal_launch_date: d.idealLaunchDate || null,
				preferred_communication: d.preferredCommunication || null,
				style_words: d.styleWords || null,
				has_brand_assets: d.hasBrandAssets || null,
				brand_assets_link: d.brandAssetsLink || null,
				has_website_copy: d.hasWebsiteCopy || null,
				website_copy_link: d.websiteCopyLink || null,
				inspiration_websites: Array.isArray(d.inspirationWebsites) ? d.inspirationWebsites.filter(url => url && url.trim()) : [],
				pinterest_moodboard_url: d.pinterestMoodboardUrl || null,
				needed_pages: Array.isArray(d.neededPages) ? d.neededPages : [],
				has_sitemap: Boolean(d.hasSitemap),
				sitemap_url: d.sitemapUrl || null,
				blog_categories: d.blogCategories || null,
				needs_multi_language: Boolean(d.needsMultiLanguage),
				property_categories: d.propertyCategories || null,
				other_pages: d.otherPages || null,
				preferred_languages: Array.isArray(d.preferredLanguages) ? d.preferredLanguages : [],
				additional_notes: d.additionalNotes || null
			};
			
			console.log('Processed onboarding data:', onboardingData);
			
			let project;
			let token;
			
			if (existingProject) {
				// Update existing project's onboarding data
				console.log('Updating existing project:', existingProject.id);
				await saveClientOnboarding(existingProject.id, onboardingData);
				project = existingProject;
				token = existingProject.onboardingToken;
			} else {
				// Create new project from onboarding
				console.log('Creating new project from onboarding');
				const result = await createProjectFromOnboarding(onboardingData);
				project = result.project;
				token = result.token;
				console.log('Project created:', project.id, 'Token:', token);
			}
			
			console.log('Submission successful, redirecting...');
			console.log('Project ID:', project.id, 'Token:', token);
			console.log('Project company name:', project.companyName);
			console.log('Project data:', project);
			
			// Refresh project dropdown if user is logged in (for admin to see new project)
			try {
				const { data: { user } } = await supabase.auth.getUser();
				if (user) {
					console.log('User is logged in, refreshing project dropdown');
					// Force a full refresh of projects
					await renderProjectOptions();
					console.log('Project dropdown refreshed');
				}
			} catch (err) {
				console.log('Not logged in or error refreshing projects:', err);
			}
			
			// Redirect to success page
			const newHash = `#/fitcheck?token=${encodeURIComponent(token)}&submitted=true`;
			console.log('Setting hash to:', newHash);
			
			// Set hash and immediately render the thank you page
			window.location.hash = newHash;
			
			// Wait a moment for hash to update, then render
			setTimeout(async () => {
				console.log('Rendering thank you page after redirect');
				await renderPublicOnboarding(null);
			}, 150);
			
		} catch (error) {
			console.error('Error submitting public form:', error);
			console.error('Error details:', {
				message: error.message,
				stack: error.stack,
				error: error
			});
			
			alert(`Failed to submit form: ${error.message}\n\nCheck the browser console for more details.`);
			
			if (submitBtn) {
				submitBtn.disabled = false;
				submitBtn.textContent = 'Submit FitCheck';
			}
		}
	}
}

// Public routes (don't require authentication)
const publicRoutes = ["/fitcheck"];

// Routing
const routes = {
	"/overview": renderOverview,
	"/details": renderDetails,
	"/financials": renderFinancials,
	"/estimate": renderEstimate,
	"/timeline": renderTimeline,
	"/status": renderStatus,
	"/legal": renderLegal,
	"/sitemap": renderSitemap,
	"/assets": renderAssets,
	"/tasks": renderTasks,
	"/onboarding": renderOnboarding,
	"/settings": renderSettings,
	"/fitcheck": renderPublicOnboarding
};

function getRoute() {
	const hash = location.hash || "#/overview";
	const path = hash.replace(/^#/, "").split("?")[0]; // Remove query params for routing
	return routes[path] ? path : "/overview";
}

function isPublicRoute(path) {
	return publicRoutes.includes(path) || path.startsWith("/fitcheck");
}

// Financials page - Budget, payments, expenses, time tracking
async function renderFinancials(project) {
	// Calculate financial metrics
	const hourlyRate = Number(project.hourlyRate || 0);
	const estimatedHours = Number(project.estimatedHours || 0);
	const hoursUsed = Number(project.hoursUsed || 0);
	const toolCostsBudget = Number(project.toolCostsBudget || 0);
	const outsourcingBudget = Number(project.outsourcingBudget || 0);
	
	const totalBudget = (hourlyRate * estimatedHours) + toolCostsBudget + outsourcingBudget;
	const laborCost = hourlyRate * hoursUsed;
	const toolCostsActual = Number(project.toolCostsActual || 0); // We'll need to sum from expenses
	const outsourcingCostsActual = Number(project.outsourcingCostsActual || 0); // We'll need to sum from expenses
	const totalExpenses = toolCostsActual + outsourcingCostsActual;
	const totalCosts = laborCost + totalExpenses;
	const remainingBudget = totalBudget - totalCosts;
	const profitMargin = totalBudget - totalCosts;
	const profitMarginPercent = totalBudget > 0 ? ((profitMargin / totalBudget) * 100).toFixed(1) : 0;
	
	// Payment tracking
	const depositReceived = Number(project.depositReceived || 0);
	const milestonePayments = Number(project.milestonePayments || 0);
	const finalPayment = Number(project.finalPayment || 0);
	const totalReceived = depositReceived + milestonePayments + finalPayment;
	const outstandingBalance = totalBudget - totalReceived;
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Financials</h3>
				<div class="section-actions">
					<button class="btn" id="addExpenseBtn">+ Add Expense</button>
					<button class="btn" id="addTimeEntryBtn">+ Log Time</button>
				</div>
			</div>
			
			<!-- Budget Overview Cards -->
			<div class="financials-overview">
				<div class="finance-card">
					<div class="finance-card-header">
						<h4>Total Budget</h4>
					</div>
					<div class="finance-card-value">${formatCurrency(totalBudget)}</div>
					<div class="finance-card-detail">
						Labor: ${formatCurrency(hourlyRate * estimatedHours)}<br>
						Tools: ${formatCurrency(toolCostsBudget)}<br>
						Outsourcing: ${formatCurrency(outsourcingBudget)}
					</div>
				</div>
				
				<div class="finance-card">
					<div class="finance-card-header">
						<h4>Costs Incurred</h4>
					</div>
					<div class="finance-card-value">${formatCurrency(totalCosts)}</div>
					<div class="finance-card-detail">
						Labor: ${formatCurrency(laborCost)} (${hoursUsed}h / ${estimatedHours}h)<br>
						Expenses: ${formatCurrency(totalExpenses)}
					</div>
				</div>
				
				<div class="finance-card">
					<div class="finance-card-header">
						<h4>Remaining Budget</h4>
					</div>
					<div class="finance-card-value ${remainingBudget < 0 ? 'negative' : ''}">${formatCurrency(remainingBudget)}</div>
					<div class="finance-card-detail">
						${remainingBudget < 0 ? '⚠️ Over budget' : '✓ On track'}
					</div>
				</div>
				
				<div class="finance-card">
					<div class="finance-card-header">
						<h4>Profit Margin</h4>
					</div>
					<div class="finance-card-value ${profitMarginPercent < 0 ? 'negative' : ''}">${profitMarginPercent}%</div>
					<div class="finance-card-detail">
						${formatCurrency(profitMargin)}
					</div>
				</div>
			</div>
			
			<!-- Payment Tracking -->
			<div class="financials-section">
				<h4>Payment Tracking</h4>
				<div class="payment-grid">
					<div class="payment-item">
						<label>Deposit Received</label>
						<div class="payment-value">
							<input type="number" id="depositReceived" value="${depositReceived}" min="0" step="0.01" class="payment-input">
							<span class="currency">DKK</span>
						</div>
					</div>
					<div class="payment-item">
						<label>Milestone Payments</label>
						<div class="payment-value">
							<input type="number" id="milestonePayments" value="${milestonePayments}" min="0" step="0.01" class="payment-input">
							<span class="currency">DKK</span>
						</div>
					</div>
					<div class="payment-item">
						<label>Final Payment</label>
						<div class="payment-value">
							<input type="number" id="finalPayment" value="${finalPayment}" min="0" step="0.01" class="payment-input">
							<span class="currency">DKK</span>
						</div>
					</div>
					<div class="payment-item total">
						<label>Total Received</label>
						<div class="payment-value large">${formatCurrency(totalReceived)}</div>
					</div>
					<div class="payment-item outstanding">
						<label>Outstanding Balance</label>
						<div class="payment-value large ${outstandingBalance > 0 ? 'warning' : ''}">${formatCurrency(outstandingBalance)}</div>
					</div>
				</div>
				<button class="btn primary" id="savePaymentsBtn" style="margin-top: 16px;">Save Payments</button>
			</div>
			
			<!-- Time Tracking -->
			<div class="financials-section">
				<h4>Time Tracking</h4>
				<div class="time-tracking-summary">
					<div class="time-progress">
						<div class="time-progress-bar">
							<div class="time-progress-fill" style="width: ${estimatedHours > 0 ? Math.min((hoursUsed / estimatedHours) * 100, 100) : 0}%"></div>
						</div>
						<div class="time-stats">
							<span>${hoursUsed}h used</span>
							<span>of ${estimatedHours}h estimated</span>
							<span class="${hoursUsed > estimatedHours ? 'warning' : ''}">${estimatedHours > 0 ? ((hoursUsed / estimatedHours) * 100).toFixed(1) : 0}%</span>
						</div>
					</div>
					<div class="time-actions">
						<button class="btn" id="updateHoursBtn">Update Hours Used</button>
					</div>
				</div>
			</div>
			
			<!-- Budget Breakdown Table -->
			<div class="financials-section">
				<h4>Budget Breakdown</h4>
				<table class="financials-table">
					<thead>
						<tr>
							<th>Category</th>
							<th>Budget</th>
							<th>Actual</th>
							<th>Remaining</th>
							<th>Status</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>Labor (${hoursUsed}h / ${estimatedHours}h)</td>
							<td>${formatCurrency(hourlyRate * estimatedHours)}</td>
							<td>${formatCurrency(laborCost)}</td>
							<td>${formatCurrency((hourlyRate * estimatedHours) - laborCost)}</td>
							<td><span class="chip ${hoursUsed > estimatedHours ? 'danger' : 'ok'}">${hoursUsed > estimatedHours ? 'Over' : 'On Track'}</span></td>
						</tr>
						<tr>
							<td>Tool Costs</td>
							<td>${formatCurrency(toolCostsBudget)}</td>
							<td>${formatCurrency(toolCostsActual)}</td>
							<td>${formatCurrency(toolCostsBudget - toolCostsActual)}</td>
							<td><span class="chip ${toolCostsActual > toolCostsBudget ? 'danger' : 'ok'}">${toolCostsActual > toolCostsBudget ? 'Over' : 'On Track'}</span></td>
						</tr>
						<tr>
							<td>Outsourcing</td>
							<td>${formatCurrency(outsourcingBudget)}</td>
							<td>${formatCurrency(outsourcingCostsActual)}</td>
							<td>${formatCurrency(outsourcingBudget - outsourcingCostsActual)}</td>
							<td><span class="chip ${outsourcingCostsActual > outsourcingBudget ? 'danger' : 'ok'}">${outsourcingCostsActual > outsourcingBudget ? 'Over' : 'On Track'}</span></td>
						</tr>
						<tr class="total-row">
							<td><strong>Total</strong></td>
							<td><strong>${formatCurrency(totalBudget)}</strong></td>
							<td><strong>${formatCurrency(totalCosts)}</strong></td>
							<td><strong class="${remainingBudget < 0 ? 'negative' : ''}">${formatCurrency(remainingBudget)}</strong></td>
							<td><span class="chip ${remainingBudget < 0 ? 'danger' : 'ok'}">${remainingBudget < 0 ? 'Over Budget' : 'On Budget'}</span></td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	`;
	
	// Event listeners
	setupFinancialsListeners(project);
}

function setupFinancialsListeners(project) {
	// Save payments
	document.getElementById('savePaymentsBtn')?.addEventListener('click', async () => {
		const deposit = Number(document.getElementById('depositReceived').value) || 0;
		const milestones = Number(document.getElementById('milestonePayments').value) || 0;
		const final = Number(document.getElementById('finalPayment').value) || 0;
		
		try {
			await updateProject(project.id, {
				depositReceived: deposit,
				milestonePayments: milestones,
				finalPayment: final
			});
			currentProjectCache = null;
			const updated = await getCurrentProject();
			renderFinancials(updated);
			alert('Payments saved successfully!');
		} catch (error) {
			console.error('Error saving payments:', error);
			alert('Failed to save payments: ' + (error.message || 'Unknown error'));
		}
	});
	
	// Update hours used
	document.getElementById('updateHoursBtn')?.addEventListener('click', async () => {
		const hours = prompt('Enter total hours used:', project.hoursUsed || 0);
		if (hours === null) return;
		
		const hoursNum = Number(hours);
		if (isNaN(hoursNum) || hoursNum < 0) {
			alert('Please enter a valid number');
			return;
		}
		
		try {
			await updateProject(project.id, { hoursUsed: hoursNum });
			currentProjectCache = null;
			const updated = await getCurrentProject();
			renderFinancials(updated);
			alert('Hours updated successfully!');
		} catch (error) {
			console.error('Error updating hours:', error);
			alert('Failed to update hours: ' + (error.message || 'Unknown error'));
		}
	});
	
	// Add expense (placeholder - will implement)
	document.getElementById('addExpenseBtn')?.addEventListener('click', () => {
		alert('Expense tracking coming soon! For now, you can manually update tool costs and outsourcing budgets in the project settings.');
	});
	
	// Add time entry (placeholder - will implement)
	document.getElementById('addTimeEntryBtn')?.addEventListener('click', () => {
		alert('Time entry logging coming soon! For now, use "Update Hours Used" to manually set total hours.');
	});
}

async function render() {
	setActiveNav();
	const path = getRoute();
	
	// Check if this is a public route (doesn't require project)
	if (isPublicRoute(path)) {
		const renderer = routes[path];
		if (renderer) {
			// Public routes don't need a project
			await renderer(null);
		}
		return;
	}
	
	// Regular routes require a project
	const current = await getCurrentProject();
	if (!current) {
		appRoot.innerHTML = `
			<section class="panel empty-state">
				<div class="empty-kicker">No project selected</div>
				<div class="empty-title">Get started by creating a new project</div>
				<div class="empty-actions">
					<button class="btn primary" id="emptyCreateProject">Add New Project</button>
				</div>
			</section>
		`;
		const btn = document.getElementById("emptyCreateProject");
		btn?.addEventListener("click", () => openModal(false, null));
		return;
	}

	const renderer = routes[path];
	if (renderer) {
		renderer(current);
	}
}

// Default contract template (based on user's example)
const DEFAULT_CONTRACT_TEMPLATE = `VISUALWISE X COLIBO

Web Design and Development Contract

This Contract is made effective as of {{Contract date}}, with the expected deadline of {{End date}} ({{Project duration}} weeks), by and between Visualwise, CVR 45096009 (Developer) and {{Company name}}, {{Company registration number}} (Client). 

The Client and the Developer sign the Contract electronically or physically to ensure the mutual agreement and binding commitment to the terms and conditions outlined herein, acknowledging their respective obligations and responsibilities for the successful completion of the project.

1. Definitions

Agreement: The entire content of this document.

Client Content: All materials, information, photography, writings, and other creative content (including copywriting, images, and illustrations) required for the preparation of the Deliverables, which must be provided and entered into the website by the Client. If the Client requires assistance with content entry, this will be considered additional work and will be billed at the Developer's standard hourly rate of {{Standard rate}}.

Deliverables: The services and work product specified in the Scope of Work to be delivered by the Developer to the Client, in the form and media specified in this Agreement.

2. Scope of Work

2.1. Primary Deliverables:

The Developer agrees to provide the following Deliverables to the Client:

Website (Web Development services)

Website development, based on a web design provided by the Client, in the form of a pre-made template (theme), for the following pages:

{{Project scope}}

2.2. Additional Services

{{Additional services}}

Content Entry: The Client is responsible for entering all content (e.g., text, images, illustrations) into the website. If the Client requests the Developer to enter content, this will be billed separately at the Developer's standard hourly rate of {{Standard rate}}.

2.3. Project Allocation

The project scope is fixated at {{Project hours}} hours, covering all the deliverables and tasks listed above. If additional hours are required due to changes, revisions, or tasks outside the agreed scope, these will be billed at the standard rate of {{Standard rate}} per hour. The Developer will notify the Client in advance if additional hours are needed, and written approval must be obtained before proceeding with such work.

3. Payment Terms

3.1 Total Compensation

{{Total amount}}, excluding taxes.

3.2 Payment Schedule

50% ({{Half of total amount}}) prior to project commencement, {{Payment 1 Date}}

The remaining 50% ({{Half of total amount}}) would be payable by {{Payment 2 Date}}

3.3 Revisions

Includes up to 1-2 revisions in each phase, based on client feedback. Revisions can differ in complexity, therefore the Developer will let the Client know if revisions are possible within the project scope. Additional revisions, and revisions which are time consuming, will be billed at a standard rate of {{Standard rate}} per hour.

3.4 Project Phases

Client interview (The Client explains the project brief, the Developer explains the execution)

Technical setup call 

Client provides access to domain name and hosting, as well as makes payments for the necessary 3rd party services.

Website structure and design phase

In this phase we will use the premade template (theme) chosen by the Client, and create a structure that would later contain the website content. The Developer will use the premade sections and components, adjust the colors and layouts. After the structure (with or without the content) will be laid out and confirmed, and the design and colour choices are confirmed, we then move to the next phase.

Web development phase 

This is the phase where the Developer develops the website. Design system is prepared, and website components (navigation bar, buttons, cards, etc.) are created and/or adjusted. Technical tasks, such as the website infrastructure and functionality also are developed in this phase. 

Additionally, this is the phase where the Developer guides the Client to enter copywriting, images, and other content provided by the Client. If the Client requires the Developer to enter content, this work will be considered outside the scope of the project and billed at the standard hourly rate of {{Standard rate}}. Placeholder text will be used for any content not provided by the Client.

Responsive design phase 

Breakpoints for Tablet and Mobile phone screens are created, and the design is adjusted, based on the UI principles.

Website Localization phase

Translations are added by the Client.

Website launch

Each phase upon completion must be approved by the Client (verbally or in writing - email or other communications channel) before moving to the next phase. 

If the Client does not approve a phase, the rejection has to come in written form in email with a specific and actionable Feedback. In case the feedback requires a substantial amount of changes to be made, the Developer will state if these changes can be made within the Scope of work. In case they will require additional time resources, the Developer will let the Client know of the additional workload.

To maintain the project timeline and ensure progress, the Client is requested to review and approve each phase within 3 working days. If no feedback is provided within this timeframe, the Developer will contact the Client for clarification. In the absence of a response within an additional 2 working days, the Developer may proceed based on the assumption that the current phase is approved. Any changes requested after this point may be considered additional work and billed at the Developer's standard hourly rate of {{Standard rate}}. This ensures both parties can move forward in a collaborative and timely manner.

The Developer can choose to work on multiple phases in parallel to increase efficiency.

3.6 Project Hours Limitation

This project is based on an estimated allocation of {{Project hours}} as outlined in the project scope. Should the project exceed the allocated hours due to additional requests, revisions, or changes outside the agreed-upon scope of work, the Client will be billed at the Developer's standard hourly rate of {{Standard rate}} for the additional time spent. If the total hours spent on the project are less than the agreed amount, the remaining hours may be applied to future adjustments or enhancements requested by the Client within 1 month of project completion. The Developer will notify the Client in advance if additional hours are required, and written approval must be obtained before incurring such charges.

3.5 Final Deliverables

The full access of the Deliverables (Website) will be delivered in a digital form (sharing the login name and password) after the last payment has been made. The deliverables are passed from Developer to the Client at the moment the email with the login credentials are shared. There are no other digital or physical files to be shared.

3.5 Post-development 

After the project has been finalized, the client can choose if he would like to receive maintenance and/or support services, to keep the website up to date and/or content updated, in any form he prefers. The Developer currently (as of {{Current date}}, with a price guarantee for the next 3 months) provides these options:

Work upon request - 1000 DKK per hour. Based on the availability of the Developer and needs of the Client.

Package 1 "The Essentials"- Fixed monthly fee of 1500 DKK, includes:

Continuous website maintenance (fixing errors and keeping the website stable)

Speed testing and optimization, and asset optimization (image compression)

Consulting on best practices. 

Maximum of 2 hours work per month.

Package 2 "The Growth" - Fixed monthly fee of 3000 DKK, includes:

Everything from "the Essentials" package

Website conversion rate optimization tips (Microsoft Clarity analysis)

Development tasks (improving components, sections, layouts, or creating new assets, and other development-related tasks)

Maximum of 5 hours work per month.

Package 3 "Development as a Service" - Fixed monthly fee of 7500 DKK

Everything from "the Growth" package

Continuous design and development tasks, by request, developed within 48 hours (if not specified differently by the Developer based on the availability). This could be a development for a new website page, landing page, development of a new section or component, adding integrations, or other web development or web design work.

Maximum of 14 hours work per month.

Packages or work upon request can be purchased at any given time in written form. No lock-in periods required, and plans can be canceled at any time. Hours of work included in the payment plan but not used are not compensated or transferred to the next month.

4. Client Obligations

4.1 Feedback

The Client must provide feedback within 1-3 working days.

4.2 Content Supply

Client is responsible for supplying necessary content and materials, such as images, photography, and copywriting. Client is also responsible for all proofreading.

4.3 Hosting and Domain

The Client must pay for website hosting on Framer CMS and the domain name. The Client must provide login credentials for Framer CMS, One.com (or equivalent domain name host), and any other hosting accounts.

4.4 Third-Party Payments

The Client must handle payments for third-party services, maintain valid credit card information, set up automatic payments, and ensure payments are not delayed. Developer is not responsible for any service disruptions caused by the Client's failure to manage third-party payments.

4.5 Phase Approval and Payment

If the Client approves each phase of the design process but later decides not to proceed with the final payment or deliverables, the Client is still responsible for paying for the work completed up to that point.

4.6 Project Timeline Extension

The expected project deadline may be adjusted if delays occur due to circumstances beyond the Developer's control, including but not limited to the Client's indecision, late approvals, failure to provide necessary materials, or unforeseen complexities during development. In such cases:

Contract Continuation: The contract remains active until the project is completed, regardless of whether the initial deadline is met. The Client may not terminate the contract unilaterally due to missed deadlines caused by their own delays or other unforeseen factors.

Developer Accountability: If delays are caused by the Developer due to unforeseen complexities or other factors, the Developer will communicate these issues promptly and adjust the timeline accordingly, striving to complete the project efficiently.

Client Delays and Consequences: If delays result from the Client's inability to make timely decisions, approvals, or provide necessary materials:

The Developer reserves the right to proceed with the project based on placeholder content, assumptions, or previous approvals to avoid further delays.

Any additional time spent resolving issues caused by Client delays will be billed at the Developer's standard hourly rate of {{Standard rate}}/hour.

Deadline Extension: The deadline will automatically extend to accommodate delays caused by the Client or unforeseen circumstances. However, the Developer retains the right to reprioritize other projects if delays disrupt the initial project timeline.

4.7 Content Responsibilities

The Client is solely responsible for creating, proofreading, and entering all necessary content (including text, images, and illustrations) into the website. The Developer will provide guidance during the project phases to support the Client in completing this task. Should the Client require the Developer to enter content, this will be billed as additional work at the standard hourly rate of {{Standard rate}}.

5. Special Conditions

5.1 Intellectual Property

The Developer retains the right to showcase the completed project, including the final design and publicly accessible elements (such as the final website), in their portfolio and to use it as a case study for promotional purposes, such as presentations or on their website. For any other uses, such as publishing drafts, intermediary stages, or including the work in broader advertising campaigns, the Developer must obtain the Client's prior written approval. The Client may set specific conditions for such use, which must be mutually agreed upon in writing.

5.2 Usage Restrictions

Deliverables cannot be used by the Client for reselling (e.g. selling the website as a template on a marketplace, etc.). This does not mean that the Client is restricted from making profit by using the website as an asset (e.g. lead generation, etc.).

5.3 Confidentiality

Service prices must remain confidential.

5.4 Termination Rights

The Developer retains the right to terminate the contract and withhold the final Deliverables if payments are not made.

6. Standard Legal Clauses

6.1 Liability

The Developer's liability for any claims arising out of this contract, whether in contract, tort, or otherwise, is limited to the total amount of fees paid by the Client under this contract. Under no circumstances will the Developer be liable for any indirect, incidental, consequential, or special damages, including loss of profits or revenue, even if the Developer has been advised of the possibility of such damages.

6.2 Force Majeure

Neither party shall be liable for any failure or delay in performing their obligations under this contract if such failure or delay is due to circumstances beyond their reasonable control, including but not limited to acts of God, war, terrorism, government actions, natural disasters, strikes, or other labor disputes, or failure of utilities or the internet. The affected party must notify the other party as soon as reasonably possible and make efforts to resume performance as soon as practicable.

6.3 Termination

Either party may terminate this contract by providing 30 days' written notice to the other party. In the event of termination, the Client shall pay the Developer for all work completed up to the date of termination. The Developer reserves the right to terminate this contract immediately if the Client fails to make payments as agreed, or if the Client breaches any other significant term of this contract. Upon termination, the Developer shall deliver to the Client any work completed to that point, and both parties shall return any confidential information and materials belonging to the other party.

By signing below, both parties agree to the terms outlined in this Agreement.

Developer: {{Developer name}} ({{Developer company}})

Signature:

Client: {{Client name}} ({{Client company}})

Signature:`;

// Placeholder renderers (Step 1)
function renderPlaceholder(title) {
	return function () {
		appRoot.innerHTML = `
			<section class="panel section">
				<h3>${title}</h3>
				<p class="muted">This page is coming soon.</p>
			</section>
		`;
	};
}

// Default estimate items based on your example
const DEFAULT_ESTIMATE_ITEMS = [
	{ description: "Project management, meeting sessions, feedback rounds, planning, reporting", hours: 12 },
	{ description: "Technical setup and preparation work", hours: 6 },
	{ description: "Auditing the theme (fixing and improving structure, SEO settings, etc.)", hours: 4 },
	{ description: "Customizing existing sections and components", hours: 8 },
	{ description: "Developing custom sections and functions", hours: 10 },
	{ description: "Establishing the website design system & brand identity upgrade", hours: 8 },
	{ description: "Developing and structuring the main website (English or Danish)", hours: 20 },
	{ description: "CMS customization and development", hours: 6 },
	{ description: "Setting up functional elements", hours: 4 },
	{ description: "Website responsiveness (Large desktop, Tablet and Mobile viewports)", hours: 11 },
	{ description: "Localization setup (Danish/English, Norwegian, German)", hours: 6 },
	{ description: "Individual localization work (CMS, local versions for pages, functional elements)", hours: 11 },
	{ description: "Interconnecting the links structure for main and localized versions", hours: 4 },
	{ description: "Cleaning up the template for performance", hours: 2 },
	{ description: "Testing, launch preparation, and Technical support", hours: 6 },
	{ description: "Tutorials and training", hours: 2 }
];

async function renderEstimate(project) {
	// Load estimate line items from database
	let estimateItems = await getEstimateLineItems(project.id);
	
	// If no items exist, use defaults
	if (estimateItems.length === 0) {
		estimateItems = DEFAULT_ESTIMATE_ITEMS.map((item, index) => ({
			id: `temp-${index}`,
			description: item.description,
			quantity: 1,
			unit_price: project.hourlyRate || 0,
			total_price: (item.hours || 0) * (project.hourlyRate || 0),
			sort_order: index,
			category: 'Tasks'
		}));
		// Convert hours to unit_price for display
		estimateItems = estimateItems.map(item => ({
			...item,
			hours: item.total_price / (project.hourlyRate || 1),
			unit_price: project.hourlyRate || 0
		}));
	} else {
		// Convert database format to display format
		// Database stores: unit_price (hourly rate), total_price (cost), quantity (usually 1)
		// We need to calculate hours: total_price / unit_price
		estimateItems = estimateItems.map(item => ({
			...item,
			hours: item.unit_price > 0 ? item.total_price / item.unit_price : 0
		}));
	}
	
	const hourlyRate = Number(project.hourlyRate || 0);
	const totalHours = estimateItems.reduce((sum, item) => {
		const hours = item.hours || (item.total_price && item.unit_price ? item.total_price / item.unit_price : 0);
		return sum + hours;
	}, 0);
	const totalCost = estimateItems.reduce((sum, item) => {
		const cost = item.total_price || (item.hours ? item.hours * hourlyRate : 0);
		return sum + Number(cost);
	}, 0);
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Estimate</h3>
				<div class="section-actions">
					<button class="btn" id="addEstimateRowBtn">+ Add Row</button>
					<button class="btn" id="exportEstimatePdfBtn">Export PDF</button>
					<button class="btn primary" id="saveEstimateBtn">Save</button>
				</div>
			</div>
			<div class="estimate-info-bar">
				<div class="estimate-info-item">
					<span class="info-label">Company:</span>
					<span class="info-value">${escapeHtml(project.companyName)}</span>
				</div>
				<div class="estimate-info-item">
					<span class="info-label">Hourly Rate:</span>
					<span class="info-value" contenteditable="true" id="estimateHourlyRate">${hourlyRate}</span>
				</div>
			</div>
			<div class="estimate-table-wrapper">
				<table class="estimate-items-table" id="estimateTable">
					<thead>
						<tr>
							<th style="width: 60px;">#</th>
							<th>Tasks</th>
							<th style="width: 120px;">Original (Hours)</th>
							<th style="width: 60px;"></th>
						</tr>
					</thead>
					<tbody id="estimateTableBody">
						${estimateItems.map((item, index) => `
							<tr data-item-id="${item.id || `temp-${index}`}">
								<td class="row-number">${index + 1}</td>
								<td>
									<input type="text" class="estimate-task-input" value="${escapeAttr(item.description || '')}" 
										data-field="description" placeholder="Task description">
								</td>
								<td>
									<input type="number" class="estimate-hours-input" value="${item.hours || 0}" 
										data-field="hours" min="0" step="0.5" placeholder="0">
								</td>
								<td class="row-actions">
									<button class="icon-btn delete-row-btn" title="Delete row">×</button>
								</td>
							</tr>
						`).join('')}
						<tr class="total-row">
							<td></td>
							<td><strong>Total estimated project time</strong></td>
							<td><strong id="totalHours">${totalHours.toFixed(1)}</strong></td>
							<td></td>
						</tr>
						<tr class="total-row cost-row">
							<td></td>
							<td><strong>Total costs in DKK</strong></td>
							<td><strong id="totalCost">${formatCurrency(totalCost)}</strong></td>
							<td></td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	`;
	
	// Event listeners
	setupEstimateTableListeners(project, hourlyRate);
}

function setupEstimateTableListeners(project, hourlyRate) {
	const tableBody = document.getElementById('estimateTableBody');
	const hourlyRateEl = document.getElementById('estimateHourlyRate');
	
	// Update totals when hours change
	function updateTotals() {
		const rows = tableBody.querySelectorAll('tr:not(.total-row)');
		let totalHours = 0;
		
		rows.forEach(row => {
			const hoursInput = row.querySelector('.estimate-hours-input');
			if (hoursInput) {
				const hours = Number(hoursInput.value) || 0;
				totalHours += hours;
			}
		});
		
		const currentRate = Number(hourlyRateEl.textContent) || hourlyRate;
		const totalCost = totalHours * currentRate;
		
		document.getElementById('totalHours').textContent = totalHours.toFixed(1);
		document.getElementById('totalCost').textContent = formatCurrency(totalCost);
	}
	
	// Listen to hours input changes
	tableBody.addEventListener('input', (e) => {
		if (e.target.classList.contains('estimate-hours-input')) {
			updateTotals();
		}
	});
	
	// Listen to hourly rate changes
	hourlyRateEl.addEventListener('blur', () => {
		updateTotals();
	});
	
	// Add new row
	document.getElementById('addEstimateRowBtn')?.addEventListener('click', () => {
		const rowCount = tableBody.querySelectorAll('tr:not(.total-row)').length;
		const newRow = document.createElement('tr');
		newRow.setAttribute('data-item-id', `temp-${Date.now()}`);
		newRow.innerHTML = `
			<td class="row-number">${rowCount + 1}</td>
			<td>
				<input type="text" class="estimate-task-input" value="" 
					data-field="description" placeholder="Task description">
			</td>
			<td>
				<input type="number" class="estimate-hours-input" value="0" 
					data-field="hours" min="0" step="0.5" placeholder="0">
			</td>
			<td class="row-actions">
				<button class="icon-btn delete-row-btn" title="Delete row">×</button>
			</td>
		`;
		const totalRows = tableBody.querySelectorAll('.total-row');
		tableBody.insertBefore(newRow, totalRows[0]);
		updateRowNumbers();
	});
	
	// Delete row
	tableBody.addEventListener('click', (e) => {
		if (e.target.classList.contains('delete-row-btn')) {
			const row = e.target.closest('tr');
			if (row && !row.classList.contains('total-row')) {
				row.remove();
				updateRowNumbers();
				updateTotals();
			}
		}
	});
	
	// Update row numbers
	function updateRowNumbers() {
		const rows = tableBody.querySelectorAll('tr:not(.total-row)');
		rows.forEach((row, index) => {
			row.querySelector('.row-number').textContent = index + 1;
		});
	}
	
	// Save estimate
	document.getElementById('saveEstimateBtn')?.addEventListener('click', async () => {
		const rows = tableBody.querySelectorAll('tr:not(.total-row)');
		const items = [];
		
		rows.forEach((row, index) => {
			const description = row.querySelector('.estimate-task-input')?.value.trim();
			const hours = Number(row.querySelector('.estimate-hours-input')?.value) || 0;
			const currentRate = Number(hourlyRateEl.textContent) || hourlyRate;
			
			if (description) {
				items.push({
					category: 'Tasks',
					description: description,
					quantity: 1,
					unitPrice: currentRate,
					totalPrice: hours * currentRate,
					sortOrder: index
				});
			}
		});
		
		try {
			await saveEstimateLineItems(project.id, items);
			
			// Update project hourly rate if changed
			const newRate = Number(hourlyRateEl.textContent);
			if (newRate !== hourlyRate) {
				await updateProject(project.id, { hourlyRate: newRate });
			}
			
			// Update estimated hours
			const totalHours = items.reduce((sum, item) => sum + (item.totalPrice / item.unitPrice), 0);
			await updateProject(project.id, { estimatedHours: totalHours });
			
			currentProjectCache = null;
			alert('Estimate saved successfully!');
			const updated = await getCurrentProject();
			renderEstimate(updated);
		} catch (error) {
			console.error('Error saving estimate:', error);
			alert('Failed to save estimate: ' + (error.message || 'Unknown error'));
		}
	});
	
	// Export PDF
	document.getElementById('exportEstimatePdfBtn')?.addEventListener('click', () => {
		exportEstimateToPDF(project, tableBody, hourlyRateEl);
	});
	
	updateTotals();
}

function exportEstimateToPDF(project, tableBody, hourlyRateEl) {
	// For now, create a simple HTML export that can be printed to PDF
	// You can enhance this with jsPDF later
	const rows = tableBody.querySelectorAll('tr:not(.total-row)');
	const items = [];
	
	rows.forEach(row => {
		const description = row.querySelector('.estimate-task-input')?.value.trim();
		const hours = Number(row.querySelector('.estimate-hours-input')?.value) || 0;
		if (description) items.push({ description, hours });
	});
	
	const totalHours = items.reduce((sum, item) => sum + item.hours, 0);
	const currentRate = Number(hourlyRateEl.textContent) || project.hourlyRate;
	const totalCost = totalHours * currentRate;
	
	const html = `
		<!DOCTYPE html>
		<html>
		<head>
			<title>Estimate - ${escapeHtml(project.companyName)}</title>
			<style>
				body { font-family: Arial, sans-serif; padding: 40px; }
				h1 { margin-bottom: 30px; }
				table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
				th, td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
				th { background: #f5f5f5; font-weight: bold; }
				.total-row { font-weight: bold; background: #f9f9f9; }
				.total-row td { border-top: 2px solid #333; }
			</style>
		</head>
		<body>
			<h1>Estimate - ${escapeHtml(project.companyName)}</h1>
			<p><strong>Project Scope:</strong> ${escapeHtml(project.projectScope)}</p>
			<p><strong>Hourly Rate:</strong> ${formatCurrency(currentRate)}</p>
			<table>
				<thead>
					<tr>
						<th>Tasks</th>
						<th>Original (Hours)</th>
					</tr>
				</thead>
				<tbody>
					${items.map(item => `
						<tr>
							<td>${escapeHtml(item.description)}</td>
							<td>${item.hours.toFixed(1)}</td>
						</tr>
					`).join('')}
					<tr class="total-row">
						<td><strong>Total estimated project time</strong></td>
						<td><strong>${totalHours.toFixed(1)}</strong></td>
					</tr>
					<tr class="total-row">
						<td><strong>Total costs in DKK</strong></td>
						<td><strong>${formatCurrency(totalCost)}</strong></td>
					</tr>
				</tbody>
			</table>
		</body>
		</html>
	`;
	
	const blob = new Blob([html], { type: 'text/html' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = `estimate-${project.companyName}-${new Date().toISOString().split('T')[0]}.html`;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
	
	// Open in new window for printing
	window.open(url, '_blank');
}

function escapeHtml(s) {
	return String(s ?? "")
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#039;");
}
function escapeAttr(s) {
	return String(s ?? "").replaceAll('"', "&quot;");
}
function formatCurrency(n) {
	const num = Number(n || 0);
	return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(num);
}

// ===== Tasks (Step 4) =====
function dateFromISO(iso) {
	const [y, m, d] = String(iso || "").split("-").map(Number);
	return new Date(y || 1970, (m || 1) - 1, d || 1);
}
function startOfWeek(d) {
	const date = new Date(d);
	const day = date.getDay(); // 0 Sun - 6 Sat
	const diff = (day + 6) % 7; // make Monday start
	date.setDate(date.getDate() - diff);
	date.setHours(0,0,0,0);
	return date;
}
function addDays(d, n) {
	const x = new Date(d);
	x.setDate(x.getDate() + n);
	return x;
}
function formatRange(a, b) {
	const fmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
	const aStr = fmt.format(a);
	const bStr = fmt.format(b);
	return `${aStr} - ${bStr}`;
}
function computeWeeks(project) {
	let start = dateFromISO(project.startDate);
	let end = dateFromISO(project.endDate);
	if (!(start instanceof Date) || isNaN(start)) start = new Date();
	if (!(end instanceof Date) || isNaN(end) || end < start) end = addDays(start, 28);
	const first = startOfWeek(start);
	const weeks = [];
	let cursor = new Date(first);
	let guard = 0;
	while (cursor <= end && guard < 52) {
		const weekStart = new Date(cursor);
		const weekEnd = addDays(weekStart, 6);
		weeks.push({ start: weekStart, end: weekEnd, label: `Week ${weeks.length + 1} (${formatRange(weekStart, weekEnd)})` });
		cursor = addDays(cursor, 7);
		guard++;
	}
	if (weeks.length === 0) {
		const ws = startOfWeek(new Date());
		weeks.push({ start: ws, end: addDays(ws, 6), label: `Week 1 (${formatRange(ws, addDays(ws, 6))})` });
	}
	return weeks.slice(0, 12);
}
// Default project phases and tasks
const DEFAULT_PROJECT_PHASES = [
	{
		name: "Qualification, Proposal & Deal Closing Phase",
		tasks: [
			{ title: "Session Initial consultation to understand the client's project goals and needs.", type: "Session", completed: false },
			{ title: "Pre-qualification to determine budget, timeline, and project fit.", type: "", completed: false, toBeMade: true },
			{ title: "Identify key stakeholders and decision-makers, split roles.", type: "", completed: false },
			{ title: "Present portfolio or relevant examples to build credibility.", type: "", completed: false, toBeMade: true },
			{ title: "Email Send a proposal with detailed scope, deliverables, and estimated timeline.", type: "Email", completed: false, toBeMade: true },
			{ title: "Address client feedback and revise the proposal if needed.", type: "", completed: false },
			{ title: "Negotiate terms and close the deal.", type: "", completed: false },
			{ title: "Create the contract.", type: "", completed: false },
			{ title: "Create Invoice (50%)", type: "", completed: false },
			{ title: "Email Sign the contract and send the initial invoice.", type: "Email", completed: false }
		]
	},
	{
		name: "Onboarding, Discovery & Content Collection Phase",
		tasks: [
			{ title: "Send a welcome email and introduction to the project workflow.", type: "Email", completed: false, toBeMade: true },
			{ title: "Share access to collaboration tools (Google Docs, Notion, etc.).", type: "", completed: false, toBeMade: true },
			{ title: "Conduct a kickoff meeting to align expectations and timelines.", type: "", completed: false },
			{ title: "Show presentation of the process, where to find files, etc.", type: "", completed: false, toBeMade: true },
			{ title: "Session Together with the client go through questionnaires (rebranding, sitemap, copy needs, visuals, etc.).", type: "Session", completed: false },
			{ title: "Email Share next steps and confirm approval to proceed.", type: "Email", completed: false, toBeMade: true }
		]
	},
	{
		name: "Website Structure Phase",
		tasks: [
			{ title: "Collect client assets: branding guidelines, copy, images, videos, etc.", type: "", completed: false },
			{ title: "Finalize sitemap and structure based on - Existing website, questionnaire and session responses.", type: "", completed: false }
		]
	},
	{
		name: "Pre-Design phase",
		tasks: [
			{ title: "Template checkup - see what we have, decide which will be the starting point, find inspo on Behance and other places.", type: "", completed: false },
			{ title: "Create a design & style direction Presentation / Moodboard (Figma) - To SELL our vision and explain WHY a specific design is chosen.", type: "", completed: false },
			{ title: "Session Present the design/style direction we offer, and get confirmation (can be emailed too).", type: "Session", completed: false }
		]
	},
	{
		name: "Design Phase",
		tasks: [
			{ title: "Izveidot Figma template faila kopiju", type: "", completed: false },
			{ title: "Izveidot Framer template faila kopiju", type: "", completed: false },
			{ title: "Create Homepage Design Version 1", type: "", completed: false },
			{ title: "Sketch out the wireframe/structure", type: "", completed: false },
			{ title: "Design version 1 of the Homepage (with alternative versions if needed)", type: "", completed: false },
			{ title: "Design Navigation", type: "", completed: false },
			{ title: "Design Footer", type: "", completed: false },
			{ title: "Create a Brand identity overview (existing or with improvements) - colours, typography, logo", type: "", completed: false },
			{ title: "Session Meeting or Email - Branding and Homepage design confirmation", type: "Session", completed: false },
			{ title: "Review the initial design with the client and gather feedback - whenever needed, in batches or one by one, based on the progress", type: "", completed: false },
			{ title: "If not confirmed, update the design or design system.", type: "", completed: false },
			{ title: "Update branding design system (style guides, component hierarchy).", type: "", completed: false },
			{ title: "Save styles in the design system (Figma local styles)", type: "", completed: false },
			{ title: "After confirmation - Continue designing other pages in Figma", type: "", completed: false },
			{ title: "Session Get the final client approval on all designs.", type: "Session", completed: false }
		]
	},
	{
		name: "Development Phase",
		tasks: [
			{ title: "Set up the development environment (Framer project and CMS).", type: "", completed: false },
			{ title: "Import templates (and/or sections) used for building the site", type: "", completed: false },
			{ title: "Use previously defined colors and fonts, save them as local styles", type: "", completed: false },
			{ title: "Create the the first Homepage demo", type: "", completed: false },
			{ title: "Develop Navigation", type: "", completed: false },
			{ title: "Develop Footer", type: "", completed: false },
			{ title: "During the development, create Components", type: "", completed: false },
			{ title: "Make Components for Sections", type: "", completed: false },
			{ title: "Share the demo with customer - get the feedback", type: "", completed: false },
			{ title: "Continue designing other pages (About, Contact, etc.)", type: "", completed: false },
			{ title: "Create CMS collections", type: "", completed: false },
			{ title: "Add client-provided or placeholder content to CMS", type: "", completed: false },
			{ title: "Create the CMS Overview page", type: "", completed: false },
			{ title: "Create the CMS Individual (Index) page", type: "", completed: false },
			{ title: "Integrate forms", type: "", completed: false },
			{ title: "Develop custom functionality (e.g., animations, dynamic filters).", type: "", completed: false },
			{ title: "Ensure mobile responsiveness and browser compatibility.", type: "", completed: false },
			{ title: "Perform internal testing and fix any early bugs.", type: "", completed: false }
		]
	},
	{
		name: "QA & Launch Phase",
		tasks: [
			{ title: "Conduct full functionality tests (forms, buttons, navigation).", type: "", completed: false },
			{ title: "Perform cross-browser and device testing for responsiveness.", type: "", completed: false },
			{ title: "Check for SEO readiness (meta tags, alt text, and performance scores).", type: "", completed: false },
			{ title: "Conduct accessibility checks (WCAG compliance if applicable).", type: "", completed: false },
			{ title: "Client review and approval of the final site.", type: "", completed: false },
			{ title: "Prepare for DNS, hosting, and domain connection.", type: "", completed: false },
			{ title: "Perform a final pre-launch checklist (verify all links, forms, content).", type: "", completed: false },
			{ title: "Publish the website and verify live performance.", type: "", completed: false },
			{ title: "Post-launch verification (test key features post-deployment).", type: "", completed: false }
		]
	},
	{
		name: "Post-Launch Support & Maintenance Phase",
		tasks: [
			{ title: "Monitor site performance (loading speed, analytics, uptime).", type: "", completed: false },
			{ title: "Provide bug fixes and address post-launch feedback.", type: "", completed: false },
			{ title: "Set up regular backups and security updates.", type: "", completed: false },
			{ title: "Provide client training (e.g., how to use the CMS).", type: "", completed: false },
			{ title: "Share a maintenance plan proposal (if applicable).", type: "", completed: false },
			{ title: "Provide content updates and feature enhancements as requested.", type: "", completed: false },
			{ title: "Document key performance metrics (SEO reports, user engagement).", type: "", completed: false },
			{ title: "Encourage client feedback and offer additional services (e.g., marketing support).", type: "", completed: false }
		]
	}
];

async function ensureProjectTasks(project) {
	if (Array.isArray(project.tasks) && project.tasks.length) return project;
	
	/** @type {Task[]} */
	const tasks = [];
	
	// Generate tasks from default phases
	DEFAULT_PROJECT_PHASES.forEach(phase => {
		phase.tasks.forEach(task => {
			tasks.push({
				id: uid(),
				title: task.title,
				category: phase.name, // Use category as phase
				state: task.completed ? "done" : "planned",
				week: 0, // Not used in phase-based view
				taskType: task.type || "", // Store task type
				toBeMade: task.toBeMade || false // Store "to be made" flag
			});
		});
	});
	
	project.tasks = tasks;
	// Save to Supabase
	try {
		await saveTasks(project.id, tasks);
	} catch (error) {
		console.error('Error saving tasks:', error);
	}
	return project;
}
async function saveTasksToDB(projectId, tasks) {
	try {
		await saveTasks(projectId, tasks);
		currentProjectCache = null; // Clear cache
	} catch (error) {
		console.error('Error saving tasks:', error);
		throw error;
	}
}
async function renderTasks(project) {
	project = await ensureProjectTasks({ ...project });
	const tasks = project.tasks || [];
	
	// Group tasks by phase (category)
	const tasksByPhase = {};
	tasks.forEach(task => {
		const phase = task.category || "Uncategorized";
		if (!tasksByPhase[phase]) {
			tasksByPhase[phase] = [];
		}
		tasksByPhase[phase].push(task);
	});
	
	// Calculate phase progress
	const phases = Object.keys(tasksByPhase).map(phaseName => {
		const phaseTasks = tasksByPhase[phaseName];
		const completed = phaseTasks.filter(t => t.state === "done").length;
		const total = phaseTasks.length;
		const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
		return {
			name: phaseName,
			tasks: phaseTasks,
			completed,
			total,
			progress
		};
	});
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Tasks</h3>
				<div class="section-actions">
					<button class="btn" id="addTaskBtn">Add Task</button>
				</div>
			</div>
			<div class="tasks-phases-container">
				${phases.map(phase => `
					<div class="task-phase" data-phase="${escapeAttr(phase.name)}">
						<div class="phase-header">
							<h4 class="phase-title">${escapeHtml(phase.name)}</h4>
							<div class="phase-progress">
								<span class="phase-progress-text">${phase.completed}/${phase.total} completed</span>
								<div class="phase-progress-bar">
									<div class="phase-progress-fill" style="width: ${phase.progress}%"></div>
								</div>
							</div>
						</div>
						<div class="phase-tasks">
							${phase.tasks.map(task => taskItemHtml(task)).join("")}
						</div>
					</div>
				`).join("")}
			</div>
		</section>
	`;
	
	// Checkbox click handlers
	appRoot.querySelectorAll(".task-checkbox").forEach(checkbox => {
		checkbox.addEventListener("change", async (e) => {
			const taskId = checkbox.getAttribute("data-task-id");
			const list = project.tasks || [];
			const task = list.find(t => t.id === taskId);
			if (!task) return;
			
			task.state = checkbox.checked ? "done" : "planned";
			await saveTasksToDB(project.id, list);
			const updated = await getCurrentProject();
			renderTasks(updated);
		});
	});
	
	// Task item click to edit
	appRoot.querySelectorAll(".task-item").forEach(item => {
		item.addEventListener("click", (e) => {
			// Don't trigger if clicking checkbox
			if (e.target.closest(".task-checkbox")) return;
			const taskId = item.getAttribute("data-task-id");
			// TODO: Open edit modal
		});
	});
	
	document.getElementById("addTaskBtn")?.addEventListener("click", () => {
		openTaskModal(project, phases);
	});
}

function taskItemHtml(task) {
	const isCompleted = task.state === "done";
	const taskType = String(task.taskType || "").trim();
	const toBeMade = task.toBeMade || false;
	
	return `
		<div class="task-item ${isCompleted ? 'task-completed' : ''}" data-task-id="${task.id}">
			<label class="task-checkbox-wrapper">
				<input type="checkbox" class="task-checkbox" data-task-id="${task.id}" ${isCompleted ? 'checked' : ''}>
				<span class="task-checkbox-custom"></span>
			</label>
			<div class="task-content">
				<div class="task-title-row">
					<span class="task-title">${escapeHtml(task.title)}</span>
					${taskType ? `<span class="task-type-badge task-type-${escapeAttr(taskType.toLowerCase())}">${escapeHtml(taskType)}</span>` : ''}
					${toBeMade ? `<span class="task-badge task-tobemade">To be made</span>` : ''}
				</div>
			</div>
		</div>
	`;
}

function openTaskModal(project, phases) {
	const modal = document.createElement('div');
	modal.className = 'modal';
	modal.setAttribute('aria-hidden', 'false');
	modal.setAttribute('role', 'dialog');
	modal.setAttribute('aria-modal', 'true');
	
	// Get unique phase names
	const phaseNames = phases ? phases.map(p => p.name) : [...new Set((project.tasks || []).map(t => t.category).filter(Boolean))];
	
	modal.innerHTML = `
		<div class="modal-backdrop" data-close-task-modal></div>
		<div class="modal-content" role="document">
			<header class="modal-header">
				<h2>Add New Task</h2>
				<button class="icon-btn" id="closeTaskModal" aria-label="Close">✕</button>
			</header>
			<div class="modal-body">
				<form id="taskForm">
					<label>
						<span>Task Title</span>
						<input type="text" id="taskTitle" required placeholder="Enter task title...">
					</label>
					<label>
						<span>Phase</span>
						<select id="taskPhase" required>
							${phaseNames.map(name => `<option value="${escapeAttr(name)}">${escapeHtml(name)}</option>`).join('')}
							<option value="__new__">+ Create New Phase</option>
						</select>
					</label>
					<label id="newPhaseLabel" style="display: none;">
						<span>New Phase Name</span>
						<input type="text" id="newPhaseName" placeholder="Enter phase name...">
					</label>
					<label>
						<span>Task Type (optional)</span>
						<select id="taskType">
							<option value="">None</option>
							<option value="Session">Session</option>
							<option value="Email">Email</option>
						</select>
					</label>
					<label>
						<span>
							<input type="checkbox" id="taskToBeMade" style="width: auto; margin-right: 8px;">
							Mark as "To be made"
						</span>
					</label>
					<div class="form-actions">
						<button type="button" class="btn" id="cancelTaskBtn">Cancel</button>
						<button type="submit" class="btn primary">Add Task</button>
					</div>
				</form>
			</div>
		</div>
	`;
	
	document.body.appendChild(modal);
	
	const closeModal = () => {
		document.body.removeChild(modal);
	};
	
	modal.querySelector('[data-close-task-modal]')?.addEventListener('click', closeModal);
	modal.querySelector('#closeTaskModal')?.addEventListener('click', closeModal);
	modal.querySelector('#cancelTaskBtn')?.addEventListener('click', closeModal);
	
	// Show/hide new phase input
	modal.querySelector('#taskPhase')?.addEventListener('change', (e) => {
		const newPhaseLabel = modal.querySelector('#newPhaseLabel');
		if (e.target.value === '__new__') {
			newPhaseLabel.style.display = 'block';
		} else {
			newPhaseLabel.style.display = 'none';
		}
	});
	
	modal.querySelector('#taskForm')?.addEventListener('submit', async (e) => {
		e.preventDefault();
		const title = document.getElementById('taskTitle').value.trim();
		const phaseSelect = document.getElementById('taskPhase');
		const phaseValue = phaseSelect.value;
		const newPhaseName = document.getElementById('newPhaseName').value.trim();
		const taskType = document.getElementById('taskType').value;
		const toBeMade = document.getElementById('taskToBeMade').checked;
		
		if (!title) return;
		
		// Determine phase name
		let phaseName = phaseValue;
		if (phaseValue === '__new__') {
			if (!newPhaseName) {
				alert('Please enter a phase name');
				return;
			}
			phaseName = newPhaseName;
		}
		
		const list = project.tasks || [];
		list.push({ 
			id: uid(), 
			title: title, 
			category: phaseName, // Use category as phase
			state: "planned", 
			week: 0, // Not used in phase view
			taskType: taskType || "",
			toBeMade: toBeMade
		});
		
		try {
			await saveTasksToDB(project.id, list);
			const updated = await getCurrentProject();
			closeModal();
			renderTasks(updated);
		} catch (error) {
			console.error('Error adding task:', error);
			alert('Failed to add task: ' + (error.message || 'Unknown error'));
		}
	});
}

function taskCardHtml(t) {
	return `
		<div class="task-card state-${t.state}" data-id="${t.id}">
			<div class="task-title">${escapeHtml(t.title)}</div>
			<div class="task-meta">
				<span class="chip">${escapeHtml(t.category)}</span>
				<span class="chip ${t.state}">${stateLabel(t.state)}</span>
			</div>
		</div>
	`;
}
function nextState(s) {
	return s === "planned" ? "in_progress" : s === "in_progress" ? "done" : "planned";
}
function stateLabel(s) {
	if (s === "planned") return "Planned";
	if (s === "in_progress") return "In Progress";
	return "Done";
}

// ===== Status (Step 5) =====
function pct(n, d) {
	if (!d) return 0;
	return Math.round((n / d) * 100);
}
function computeTaskStats(project) {
	const tasks = Array.isArray(project.tasks) ? project.tasks : [];
	const totals = {
		total: tasks.length,
		planned: tasks.filter(t => t.state === "planned").length,
		in_progress: tasks.filter(t => t.state === "in_progress").length,
		done: tasks.filter(t => t.state === "done").length
	};
	const byCategory = {};
	for (const t of tasks) {
		const key = t.category || "General";
		if (!byCategory[key]) byCategory[key] = { total: 0, done: 0, in_progress: 0, planned: 0 };
		byCategory[key].total++;
		byCategory[key][t.state]++;
	}
	return { totals, byCategory };
}
function formatDaysBetween(a, b) {
	const ms = Math.max(0, (dateFromISO(b) - dateFromISO(a)));
	const d = Math.ceil(ms / (1000 * 60 * 60 * 24));
	return d;
}
async function renderStatus(project) {
	// ensure tasks exist to compute progress
	project = await ensureProjectTasks({ ...project });
	const { totals, byCategory } = computeTaskStats(project);
	const overallPct = pct(totals.done, totals.total);
	const budgetTotal = Number(project.hourlyRate || 0) * Number(project.estimatedHours || 0);
	const durationDays = formatDaysBetween(project.startDate, project.endDate);
	const weeks = computeWeeks(project).length;

	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Status</h3>
			</div>

			<div class="stats-grid">
				<div class="stat-card">
					<div class="stat-label">Overall Progress</div>
					<div class="stat-value">${overallPct}%</div>
					<div class="progress"><div class="progress-bar" style="width:${overallPct}%;"></div></div>
					<div class="stat-sub">${totals.done}/${totals.total} tasks done</div>
				</div>
				<div class="stat-card">
					<div class="stat-label">Total Tasks</div>
					<div class="stat-value">${totals.total}</div>
					<div class="stat-sub">
						<span class="chip planned">Planned: ${totals.planned}</span>
						<span class="chip in_progress">In Progress: ${totals.in_progress}</span>
						<span class="chip done">Done: ${totals.done}</span>
					</div>
				</div>
				<div class="stat-card">
					<div class="stat-label">Budget</div>
					<div class="stat-value">${formatCurrency(budgetTotal)}</div>
					<div class="stat-sub">Rate ${formatCurrency(project.hourlyRate)} × ${Number(project.estimatedHours || 0).toLocaleString()}h</div>
				</div>
				<div class="stat-card">
					<div class="stat-label">Timeline</div>
					<div class="stat-value">${weeks} weeks</div>
					<div class="stat-sub">${durationDays} days (${escapeHtml(project.startDate)} → ${escapeHtml(project.endDate)})</div>
				</div>
			</div>

			<div class="section" style="padding-left:0;padding-right:0;">
				<h3 style="padding-left:18px;padding-right:18px;">Phase Progress</h3>
				<div class="phases">
					${Object.keys(byCategory).map(cat => {
						const s = byCategory[cat];
						const p = pct(s.done, s.total);
						return `
							<div class="phase">
								<div class="phase-head">
									<div class="phase-title">${escapeHtml(cat)}</div>
									<div class="phase-meta">${s.done}/${s.total} done</div>
								</div>
								<div class="progress"><div class="progress-bar" style="width:${p}%"></div></div>
							</div>
						`;
					}).join("")}
				</div>
			</div>
		</section>
	`;
}

// Export/Import
async function exportProjects() {
	try {
		const projects = await getProjects();
		const currentId = getCurrentProjectId();
		const data = {
			version: "1.0",
			exportDate: new Date().toISOString(),
			currentProjectId: currentId,
			projects: projects
		};
		const json = JSON.stringify(data, null, 2);
		const blob = new Blob([json], { type: "application/json" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `projects-export-${new Date().toISOString().split("T")[0]}.json`;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	} catch (error) {
		console.error('Error exporting projects:', error);
		alert('Failed to export projects: ' + (error.message || 'Unknown error'));
	}
}

function importProjects() {
	importFileInput.click();
}

async function handleImportFile(e) {
	const file = e.target.files?.[0];
	if (!file) return;
	const reader = new FileReader();
	reader.onload = async (event) => {
		try {
			const data = JSON.parse(event.target.result);
			if (!data.projects || !Array.isArray(data.projects)) {
				alert("Invalid import file format. Expected a JSON file with a 'projects' array.");
				return;
			}
			const imported = data.projects;
			
			// Import each project
			for (const imp of imported) {
				try {
					// Check if project exists
					const existing = await getProject(imp.id);
					if (existing) {
						// Update existing project
						await updateProject(imp.id, {
							companyName: imp.companyName,
							projectScope: imp.projectScope,
							hourlyRate: imp.hourlyRate,
							estimatedHours: imp.estimatedHours,
							projectBrief: imp.projectBrief,
							startDate: imp.startDate,
							endDate: imp.endDate,
							contractTemplate: imp.contractTemplate
						});
						// Update tasks, assets, sitemap if they exist
						if (imp.tasks) await saveTasks(imp.id, imp.tasks);
						if (imp.assets) await saveAssets(imp.id, imp.assets);
						if (imp.sitemap) await saveSitemap(imp.id, imp.sitemap);
					} else {
						// Create new project
						const newProject = await createProject({
							companyName: imp.companyName,
							projectScope: imp.projectScope,
							hourlyRate: imp.hourlyRate,
							estimatedHours: imp.estimatedHours,
							projectBrief: imp.projectBrief,
							startDate: imp.startDate,
							endDate: imp.endDate,
							contractTemplate: imp.contractTemplate
						});
						// Note: We can't preserve the original ID, so tasks/assets/sitemap will be linked to new ID
						if (imp.tasks) await saveTasks(newProject.id, imp.tasks);
						if (imp.assets) await saveAssets(newProject.id, imp.assets);
						if (imp.sitemap) await saveSitemap(newProject.id, imp.sitemap);
					}
				} catch (error) {
					console.error(`Error importing project ${imp.id}:`, error);
				}
			}
			
			// Restore current project if provided
			if (data.currentProjectId) {
				const exists = await getProject(data.currentProjectId);
				if (exists) {
					setCurrentProjectId(data.currentProjectId);
				}
			}
			
			currentProjectCache = null; // Clear cache
			await renderProjectOptions();
			await render();
			alert(`Successfully imported ${imported.length} project(s).`);
		} catch (err) {
			console.error('Error importing projects:', err);
			alert("Failed to import projects: " + (err.message || "Invalid JSON file."));
		}
	};
	reader.readAsText(file);
	// Reset input so same file can be imported again
	e.target.value = "";
}

// Event wiring
window.addEventListener("hashchange", render);
exportBtn.addEventListener("click", exportProjects);
importBtn.addEventListener("click", importProjects);
importFileInput.addEventListener("change", handleImportFile);
addProjectBtn.addEventListener("click", () => openModal(false, null));
closeProjectModal.addEventListener("click", closeModal);
cancelProjectBtn.addEventListener("click", closeModal);
projectModal.addEventListener("click", (e) => {
	if (e.target && (e.target).hasAttribute && (e.target).hasAttribute("data-close-modal")) {
		closeModal();
	}
});

// Scope template change handler
document.getElementById("scopeTemplate")?.addEventListener("change", (e) => {
	loadScopeTemplate(e.target.value);
});

// Add scope item buttons
document.getElementById("addScopePageBtn")?.addEventListener("click", () => addScopeItem('page'));
document.getElementById("addScopeFunctionBtn")?.addEventListener("click", () => addScopeItem('function'));
document.getElementById("addScopeServiceBtn")?.addEventListener("click", () => addScopeItem('service'));

projectSelect.addEventListener("change", (e) => {
	const id = e.target.value || null;
	setCurrentProjectId(id);
	render();
});

projectForm.addEventListener("submit", async (e) => {
	e.preventDefault();
	const scopeTemplate = document.getElementById("scopeTemplate")?.value || '';
	const hourlyRate = Number(hourlyRateEl.value);
	
		const payload = {
			companyName: companyNameEl.value.trim(),
			projectScope: projectScopeEl.value.trim(),
			hourlyRate: hourlyRate,
			estimatedHours: Number(estimatedHoursEl.value) || 0, // Will be calculated from estimate items
			projectBrief: projectBriefEl.value.trim(),
			startDate: startDateEl.value,
			endDate: endDateEl.value,
			scopeTemplate: scopeTemplate || null,
			scopeSelections: scopeItems // Save edited scope items
		};
	
	if (!payload.companyName || !payload.projectScope || !payload.startDate || !payload.endDate) {
		return;
	}

	try {
		let project;
		if (editProjectId) {
			project = await updateProject(editProjectId, payload);
			setCurrentProjectId(editProjectId);
		} else {
			project = await createProject(payload);
			setCurrentProjectId(project.id);
		}
		
		// Generate estimate items from edited scope items
		if (scopeItems.pages.length > 0 || scopeItems.functions.length > 0 || scopeItems.additionalServices.length > 0) {
			// Use edited scope items
			const estimateItems = [];
			let sortOrder = 0;
			
			// Add pages
			scopeItems.pages.forEach(page => {
				if (page.name && page.name.trim()) {
					estimateItems.push({
						category: 'Pages',
						description: page.name.trim(),
						quantity: 1,
						unitPrice: hourlyRate,
						totalPrice: (page.hours || 0) * hourlyRate,
						sortOrder: sortOrder++
					});
				}
			});
			
			// Add functions
			scopeItems.functions.forEach(func => {
				if (func.name && func.name.trim()) {
					estimateItems.push({
						category: 'Functions',
						description: func.name.trim(),
						quantity: 1,
						unitPrice: hourlyRate,
						totalPrice: (func.hours || 0) * hourlyRate,
						sortOrder: sortOrder++
					});
				}
			});
			
			// Add additional services
			scopeItems.additionalServices.forEach(service => {
				if (service.name && service.name.trim()) {
					estimateItems.push({
						category: 'Additional Services',
						description: service.name.trim(),
						quantity: 1,
						unitPrice: hourlyRate,
						totalPrice: (service.hours || 0) * hourlyRate,
						sortOrder: sortOrder++
					});
				}
			});
			
			if (estimateItems.length > 0) {
				await saveEstimateLineItems(project.id, estimateItems);
				const totalHours = estimateItems.reduce((sum, item) => sum + (item.totalPrice / item.unitPrice), 0);
				await updateProject(project.id, { estimatedHours: totalHours });
			}
		} else if (scopeTemplate === 'project-starter' || (scopeTemplate && scopeTemplate !== 'custom')) {
			// Template selected but no items edited - use defaults for project-starter
			const defaultItems = DEFAULT_ESTIMATE_ITEMS.map((item, index) => ({
				category: 'Tasks',
				description: item.description,
				quantity: 1,
				unitPrice: hourlyRate,
				totalPrice: (item.hours || 0) * hourlyRate,
				sortOrder: index
			}));
			
			await saveEstimateLineItems(project.id, defaultItems);
			const totalHours = defaultItems.reduce((sum, item) => sum + (item.totalPrice / item.unitPrice), 0);
			await updateProject(project.id, { estimatedHours: totalHours });
		} else if (scopeTemplate === 'custom' || !scopeTemplate) {
			// For custom or no template, use default estimate items
			const defaultItems = DEFAULT_ESTIMATE_ITEMS.map((item, index) => ({
				category: 'Tasks',
				description: item.description,
				quantity: 1,
				unitPrice: hourlyRate,
				totalPrice: (item.hours || 0) * hourlyRate,
				sortOrder: index
			}));
			
			await saveEstimateLineItems(project.id, defaultItems);
			const totalHours = defaultItems.reduce((sum, item) => sum + (item.totalPrice / item.unitPrice), 0);
			await updateProject(project.id, { estimatedHours: totalHours });
		}
		
		currentProjectCache = null; // Clear cache
		await renderProjectOptions();
		closeModal();
		await render();
	} catch (error) {
		console.error('Error saving project:', error);
		alert('Failed to save project: ' + (error.message || 'Unknown error'));
	}
});

// Auth UI elements
const userInfo = document.getElementById("userInfo");
const authButtons = document.getElementById("authButtons");
const userEmail = document.getElementById("userEmail");
const userRoleEl = document.getElementById("userRole");
const loginBtn = document.getElementById("loginBtn");
const signupBtn = document.getElementById("signupBtn");
const logoutBtn = document.getElementById("logoutBtn");
const authModal = document.getElementById("authModal");
const authModalTitle = document.getElementById("authModalTitle");
const authForm = document.getElementById("authForm");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const submitAuthBtn = document.getElementById("submitAuthBtn");
const authSwitchBtn = document.getElementById("authSwitchBtn");
const authSwitchText = document.getElementById("authSwitchText");
const authError = document.getElementById("authError");
const closeAuthModal = document.getElementById("closeAuthModal");
const cancelAuthBtn = document.getElementById("cancelAuthBtn");

let isSignupMode = false;

// Auth UI handlers
function showAuthError(message) {
	authError.textContent = message;
	authError.style.display = "block";
}

function hideAuthError() {
	authError.style.display = "none";
}

function openAuthModal(signup = false) {
	isSignupMode = signup;
	authModal.setAttribute("aria-hidden", "false");
	authModalTitle.textContent = signup ? "Sign Up" : "Login";
	submitAuthBtn.textContent = signup ? "Sign Up" : "Login";
	authSwitchText.textContent = signup ? "Already have an account?" : "Don't have an account?";
	authSwitchBtn.textContent = signup ? "Login" : "Sign up";
	hideAuthError();
	authForm.reset();
}

function closeAuthModalFunc() {
	authModal.setAttribute("aria-hidden", "true");
	hideAuthError();
	authForm.reset();
}

loginBtn?.addEventListener("click", () => openAuthModal(false));
signupBtn?.addEventListener("click", () => openAuthModal(true));
closeAuthModal?.addEventListener("click", closeAuthModalFunc);
cancelAuthBtn?.addEventListener("click", closeAuthModalFunc);
authModal?.addEventListener("click", (e) => {
	if (e.target && (e.target).hasAttribute && (e.target).hasAttribute("data-close-auth-modal")) {
		closeAuthModalFunc();
	}
});

authSwitchBtn?.addEventListener("click", () => {
	openAuthModal(!isSignupMode);
});

authForm?.addEventListener("submit", async (e) => {
	e.preventDefault();
	hideAuthError();
	
	const email = authEmail.value.trim();
	const password = authPassword.value;
	
	if (!email || !password) {
		showAuthError("Please fill in all fields");
		return;
	}
	
	try {
		if (isSignupMode) {
			await signUp(email, password);
			showAuthError("Sign up successful! Please check your email to verify your account.");
			setTimeout(() => {
				closeAuthModalFunc();
			}, 2000);
		} else {
			await signIn(email, password);
			closeAuthModalFunc();
		}
	} catch (error) {
		showAuthError(error.message || "Authentication failed");
	}
});

logoutBtn?.addEventListener("click", async () => {
	try {
		await signOut();
		currentProjectCache = null;
		setCurrentProjectId(null);
		await renderProjectOptions();
		await render();
	} catch (error) {
		console.error('Error signing out:', error);
	}
});

// Update UI based on auth state
function updateNavigation(role) {
	const isAdmin = role === "admin";
	const navLinks = document.querySelectorAll('[data-route]');
	
	navLinks.forEach(link => {
		const linkRole = link.getAttribute('data-role');
		if (linkRole === 'admin') {
			// Force override inline styles for admin links
			if (isAdmin) {
				link.style.display = 'inline-block';
			} else {
				link.style.display = 'none';
			}
		} else if (linkRole === 'both') {
			link.style.display = 'inline-block';
		}
	});
}

function setupThemeToggle() {
	const themeToggleBtn = document.getElementById('themeToggleBtn');
	const themeIcon = document.getElementById('themeIcon');
	
	if (!themeToggleBtn || !themeIcon) return;
	
	const updateThemeIcon = () => {
		const theme = getTheme();
		themeIcon.innerHTML = theme.mode === 'light' ? Icons.moon : Icons.sun;
		themeIcon.className = 'icon';
	};
	
	// Initial update
	updateThemeIcon();
	
	// Update icon when theme changes
	const observer = new MutationObserver(() => {
		updateThemeIcon();
	});
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-theme']
	});
	
	themeToggleBtn.addEventListener('click', () => {
		toggleTheme();
		updateThemeIcon();
	});
}

function updateAuthUI(user, role) {
	if (user) {
		userInfo.style.display = "flex";
		authButtons.style.display = "none";
		userEmail.textContent = user.email;
		userRoleEl.textContent = role || "client";
		userRoleEl.className = `user-role ${role || "client"}`;
		
		// Show theme toggle for all authenticated users
		const themeToggleBtn = document.getElementById('themeToggleBtn');
		if (themeToggleBtn) themeToggleBtn.style.display = "inline-flex";
		
		// Update navigation based on role
		updateNavigation(role);
		
		// Show/hide admin-only features
		const isAdminUser = role === "admin";
		addProjectBtn.style.display = isAdminUser ? "inline-block" : "none";
		exportBtn.style.display = isAdminUser ? "inline-block" : "none";
		importBtn.style.display = isAdminUser ? "inline-block" : "none";
	} else {
		userInfo.style.display = "none";
		authButtons.style.display = "flex";
		const themeToggleBtn = document.getElementById('themeToggleBtn');
		if (themeToggleBtn) themeToggleBtn.style.display = "none";
		addProjectBtn.style.display = "none";
		exportBtn.style.display = "none";
		importBtn.style.display = "none";
		updateNavigation(null);
	}
}

// Init
async function init() {
	// Initialize theme
	initTheme();
	setupThemeToggle();
	
	// Initialize auth
	const { user, role } = await initAuth();
	updateAuthUI(user, role);
	
	// Listen to auth changes
	onAuthStateChange(({ user, role }) => {
		updateAuthUI(user, role);
		if (user) {
			renderProjectOptions();
			render();
		} else {
			appRoot.innerHTML = `
				<section class="panel empty-state">
					<div class="empty-kicker">Please log in</div>
					<div class="empty-title">Sign in to access your projects</div>
					<div class="empty-actions">
						<button class="btn primary" id="emptyLoginBtn">Login</button>
					</div>
				</section>
			`;
			const btn = document.getElementById("emptyLoginBtn");
			btn?.addEventListener("click", () => openAuthModal(false));
		}
	});
	
	// Check if current route is public
	const currentPath = getRoute();
	if (isPublicRoute(currentPath)) {
		// Public routes don't require authentication
		await render();
		return;
	}
	
	// Only load projects if user is logged in
	if (user) {
		await renderProjectOptions();
		if (!location.hash) location.hash = "#/estimate";
		await render();
	} else {
		appRoot.innerHTML = `
			<section class="panel empty-state">
				<div class="empty-kicker">Please log in</div>
				<div class="empty-title">Sign in to access your projects</div>
				<div class="empty-actions">
					<button class="btn primary" id="emptyLoginBtn">Login</button>
				</div>
			</section>
		`;
		const btn = document.getElementById("emptyLoginBtn");
		btn?.addEventListener("click", () => openAuthModal(false));
	}
}

// Settings page (no project needed)
function renderSettings(project) {
	const theme = getTheme();
	const defaultTheme = getDefaultTheme(theme.mode);
	const fonts = [
		{ name: 'System Default', value: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial' },
		{ name: 'Inter', value: '"Inter", ui-sans-serif, system-ui, sans-serif' },
		{ name: 'Roboto', value: '"Roboto", ui-sans-serif, sans-serif' },
		{ name: 'Open Sans', value: '"Open Sans", ui-sans-serif, sans-serif' },
		{ name: 'Lato', value: '"Lato", ui-sans-serif, sans-serif' },
		{ name: 'Montserrat', value: '"Montserrat", ui-sans-serif, sans-serif' },
		{ name: 'Poppins', value: '"Poppins", ui-sans-serif, sans-serif' },
		{ name: 'Playfair Display', value: '"Playfair Display", serif' },
		{ name: 'Merriweather', value: '"Merriweather", serif' },
		{ name: 'Monospace', value: '"Courier New", "Monaco", monospace' }
	];
	
	appRoot.innerHTML = `
		<section class="panel section">
			<div class="section-header">
				<h3 style="margin:0;">Settings</h3>
			</div>
			
			<div class="settings-container">
				<!-- Theme Mode Toggle -->
				<div class="settings-section">
					<h4>Theme Mode</h4>
					<div class="settings-item">
						<label class="settings-label">Color Mode</label>
						<div class="theme-mode-toggle">
							<button class="btn ${theme.mode === 'light' ? 'primary' : ''}" id="lightModeBtn">
								${renderIcon('sun', 'icon')} Light
							</button>
							<button class="btn ${theme.mode === 'dark' ? 'primary' : ''}" id="darkModeBtn">
								${renderIcon('moon', 'icon')} Dark
							</button>
						</div>
					</div>
				</div>
				
				<!-- Color Customization -->
				<div class="settings-section">
					<h4>Color Customization</h4>
					<div class="settings-grid">
						<div class="settings-item">
							<label class="settings-label">Background Color</label>
							<div class="color-input-group">
								<input type="color" id="bgColor" value="${theme.background || defaultTheme.background}" class="color-picker">
								<input type="text" id="bgColorText" value="${theme.background || defaultTheme.background}" class="color-text-input" placeholder="${defaultTheme.background}">
							</div>
						</div>
						
						<div class="settings-item">
							<label class="settings-label">Text Color</label>
							<div class="color-input-group">
								<input type="color" id="textColor" value="${theme.text || defaultTheme.text}" class="color-picker">
								<input type="text" id="textColorText" value="${theme.text || defaultTheme.text}" class="color-text-input" placeholder="${defaultTheme.text}">
							</div>
						</div>
						
						<div class="settings-item">
							<label class="settings-label">Accent Color 1 (Primary)</label>
							<div class="color-input-group">
								<input type="color" id="accent1Color" value="${theme.accent1 || defaultTheme.accent1}" class="color-picker">
								<input type="text" id="accent1ColorText" value="${theme.accent1 || defaultTheme.accent1}" class="color-text-input" placeholder="${defaultTheme.accent1}">
							</div>
						</div>
						
						<div class="settings-item">
							<label class="settings-label">Accent Color 2 (Secondary)</label>
							<div class="color-input-group">
								<input type="color" id="accent2Color" value="${theme.accent2 || defaultTheme.accent2}" class="color-picker">
								<input type="text" id="accent2ColorText" value="${theme.accent2 || defaultTheme.accent2}" class="color-text-input" placeholder="${defaultTheme.accent2}">
							</div>
						</div>
						
						<div class="settings-item">
							<label class="settings-label">Panel Overlay Color</label>
							<small class="settings-hint" style="display: block; margin-bottom: 4px; color: var(--muted);">Used for sections and panels</small>
							<div class="color-input-group">
								<input type="color" id="overlayPanelColor" value="${theme.overlayPanel || defaultTheme.overlayPanel}" class="color-picker">
								<input type="text" id="overlayPanelColorText" value="${theme.overlayPanel || defaultTheme.overlayPanel}" class="color-text-input" placeholder="${defaultTheme.overlayPanel}">
							</div>
						</div>
						
						<div class="settings-item">
							<label class="settings-label">Modal Overlay Color</label>
							<small class="settings-hint" style="display: block; margin-bottom: 4px; color: var(--muted);">Used for modals, topbar, and elevated elements</small>
							<div class="color-input-group">
								<input type="color" id="overlayElevColor" value="${theme.overlayElev || defaultTheme.overlayElev}" class="color-picker">
								<input type="text" id="overlayElevColorText" value="${theme.overlayElev || defaultTheme.overlayElev}" class="color-text-input" placeholder="${defaultTheme.overlayElev}">
							</div>
						</div>
					</div>
				</div>
				
				<!-- Font Customization -->
				<div class="settings-section">
					<h4>Typography</h4>
					<div class="settings-item">
						<label class="settings-label">Font Family</label>
						<select id="fontFamily" class="settings-select">
							${fonts.map(font => `
								<option value="${escapeAttr(font.value)}" ${theme.fontFamily === font.value ? 'selected' : ''}>${escapeHtml(font.name)}</option>
							`).join('')}
						</select>
						<small class="settings-hint">Note: Custom fonts need to be loaded separately (e.g., via Google Fonts)</small>
					</div>
				</div>
				
				<!-- Logo Customization -->
				<div class="settings-section">
					<h4>Branding</h4>
					<div class="settings-item">
						<label class="settings-label">Logo for Dark Mode</label>
						<div class="logo-upload-area">
							<div id="logoDarkPreview" class="logo-preview">
								${theme.logoDark ? `<img src="${escapeAttr(theme.logoDark)}" alt="Logo Dark" style="max-height: 60px; max-width: 200px;">` : (theme.logo ? `<img src="${escapeAttr(theme.logo)}" alt="Logo" style="max-height: 60px; max-width: 200px;">` : '<span class="logo-placeholder">No logo</span>')}
							</div>
							<div class="logo-actions">
								<input type="file" id="logoDarkFileInput" accept="image/*" style="display: none;">
								<button class="btn" id="uploadLogoDarkBtn">Upload Dark Logo</button>
								${(theme.logoDark || theme.logo) ? `<button class="btn" id="removeLogoDarkBtn">Remove</button>` : ''}
							</div>
							<small class="settings-hint">Upload an image file (PNG, JPG, SVG) or enter a URL</small>
							<input type="text" id="logoDarkUrlInput" class="settings-input" placeholder="Or enter logo URL..." value="${theme.logoDark && !theme.logoDark.startsWith('data:') ? escapeAttr(theme.logoDark) : ''}">
						</div>
					</div>
					
					<div class="settings-item">
						<label class="settings-label">Logo for Light Mode</label>
						<div class="logo-upload-area">
							<div id="logoLightPreview" class="logo-preview">
								${theme.logoLight ? `<img src="${escapeAttr(theme.logoLight)}" alt="Logo Light" style="max-height: 60px; max-width: 200px;">` : (theme.logo ? `<img src="${escapeAttr(theme.logo)}" alt="Logo" style="max-height: 60px; max-width: 200px;">` : '<span class="logo-placeholder">No logo</span>')}
							</div>
							<div class="logo-actions">
								<input type="file" id="logoLightFileInput" accept="image/*" style="display: none;">
								<button class="btn" id="uploadLogoLightBtn">Upload Light Logo</button>
								${(theme.logoLight || theme.logo) ? `<button class="btn" id="removeLogoLightBtn">Remove</button>` : ''}
							</div>
							<small class="settings-hint">Upload an image file (PNG, JPG, SVG) or enter a URL</small>
							<input type="text" id="logoLightUrlInput" class="settings-input" placeholder="Or enter logo URL..." value="${theme.logoLight && !theme.logoLight.startsWith('data:') ? escapeAttr(theme.logoLight) : ''}">
						</div>
					</div>
				</div>
				
				<!-- Actions -->
				<div class="settings-actions">
					<button class="btn" id="resetThemeBtn">Reset to Default</button>
					<button class="btn primary" id="saveThemeBtn">Save Settings</button>
				</div>
			</div>
		</section>
	`;
	
	setupSettingsListeners();
}

function setupSettingsListeners() {
	const theme = getTheme();
	const defaultTheme = getDefaultTheme(theme.mode);
	
	// Theme mode buttons
	document.getElementById('lightModeBtn')?.addEventListener('click', () => {
		const currentDefaults = getDefaultTheme(theme.mode);
		const lightDefaults = getDefaultTheme('light');
		
		// Check if colors are customized
		const isCustomized = 
			theme.background !== currentDefaults.background ||
			theme.text !== currentDefaults.text ||
			theme.accent1 !== currentDefaults.accent1 ||
			theme.accent2 !== currentDefaults.accent2 ||
			theme.overlayPanel !== currentDefaults.overlayPanel ||
			theme.overlayElev !== currentDefaults.overlayElev;
		
		// If not customized, use light defaults; otherwise keep custom colors
		const newTheme = isCustomized 
			? { ...theme, mode: 'light' }
			: { ...lightDefaults };
		
		saveTheme(newTheme);
		renderSettings(null);
	});
	
	document.getElementById('darkModeBtn')?.addEventListener('click', () => {
		const currentDefaults = getDefaultTheme(theme.mode);
		const darkDefaults = getDefaultTheme('dark');
		
		// Check if colors are customized
		const isCustomized = 
			theme.background !== currentDefaults.background ||
			theme.text !== currentDefaults.text ||
			theme.accent1 !== currentDefaults.accent1 ||
			theme.accent2 !== currentDefaults.accent2 ||
			theme.overlayPanel !== currentDefaults.overlayPanel ||
			theme.overlayElev !== currentDefaults.overlayElev;
		
		// If not customized, use dark defaults; otherwise keep custom colors
		const newTheme = isCustomized 
			? { ...theme, mode: 'dark' }
			: { ...darkDefaults };
		
		saveTheme(newTheme);
		renderSettings(null);
	});
	
	// Color pickers - sync with text inputs
	const colorInputs = [
		{ picker: 'bgColor', text: 'bgColorText', key: 'background' },
		{ picker: 'textColor', text: 'textColorText', key: 'text' },
		{ picker: 'accent1Color', text: 'accent1ColorText', key: 'accent1' },
		{ picker: 'accent2Color', text: 'accent2ColorText', key: 'accent2' },
		{ picker: 'overlayPanelColor', text: 'overlayPanelColorText', key: 'overlayPanel' },
		{ picker: 'overlayElevColor', text: 'overlayElevColorText', key: 'overlayElev' }
	];
	
	colorInputs.forEach(({ picker, text, key }) => {
		const pickerEl = document.getElementById(picker);
		const textEl = document.getElementById(text);
		
		// Update text input when color picker changes
		pickerEl?.addEventListener('input', (e) => {
			textEl.value = e.target.value;
			// Apply theme change in real-time
			applyThemeChange(key, e.target.value);
		});
		
		// Update color picker when text input changes
		textEl?.addEventListener('input', (e) => {
			const value = e.target.value.trim();
			if (/^#[0-9A-Fa-f]{6}$/.test(value)) {
				pickerEl.value = value;
				// Apply theme change in real-time
				applyThemeChange(key, value);
			}
		});
	});
	
	// Real-time theme preview function
	let previewTimeout = null;
	function applyThemeChange(key, value) {
		// Debounce preview updates for better performance
		clearTimeout(previewTimeout);
		previewTimeout = setTimeout(() => {
		// Read all current input values for accurate preview
		const bgColorEl = document.getElementById('bgColor');
		const textColorEl = document.getElementById('textColor');
		const accent1El = document.getElementById('accent1Color');
		const accent2El = document.getElementById('accent2Color');
		const overlayPanelEl = document.getElementById('overlayPanelColor');
		const overlayElevEl = document.getElementById('overlayElevColor');
		const fontFamilyEl = document.getElementById('fontFamily');
		
		const currentTheme = getTheme();
		const currentDefaults = getDefaultTheme(currentTheme.mode);
		
		// Build preview theme from current input values
		const previewTheme = {
			mode: currentTheme.mode,
			background: (key === 'background' ? value : (bgColorEl?.value || currentTheme.background || currentDefaults.background)),
			text: (key === 'text' ? value : (textColorEl?.value || currentTheme.text || currentDefaults.text)),
			accent1: (key === 'accent1' ? value : (accent1El?.value || currentTheme.accent1 || currentDefaults.accent1)),
			accent2: (key === 'accent2' ? value : (accent2El?.value || currentTheme.accent2 || currentDefaults.accent2)),
			overlayPanel: (key === 'overlayPanel' ? value : (overlayPanelEl?.value || currentTheme.overlayPanel || currentDefaults.overlayPanel)),
			overlayElev: (key === 'overlayElev' ? value : (overlayElevEl?.value || currentTheme.overlayElev || currentDefaults.overlayElev)),
			fontFamily: fontFamilyEl?.value || currentTheme.fontFamily || currentDefaults.fontFamily,
			logo: currentTheme.logo || '',
			logoDark: currentTheme.logoDark || '',
			logoLight: currentTheme.logoLight || ''
		};
			// Apply theme without saving (preview only)
			applyTheme(previewTheme);
		}, 50);
	}
	
	// Font family
	document.getElementById('fontFamily')?.addEventListener('change', (e) => {
		// Preview only, save on Save button
	});
	
	// Dark Logo upload
	document.getElementById('uploadLogoDarkBtn')?.addEventListener('click', () => {
		document.getElementById('logoDarkFileInput')?.click();
	});
	
	document.getElementById('logoDarkFileInput')?.addEventListener('change', (e) => {
		const file = e.target.files[0];
		if (file) {
			const reader = new FileReader();
			reader.onload = (event) => {
				const logoPreview = document.getElementById('logoDarkPreview');
				if (logoPreview) {
					logoPreview.innerHTML = `<img src="${event.target.result}" alt="Logo Dark" style="max-height: 60px; max-width: 200px;">`;
				}
			};
			reader.readAsDataURL(file);
		}
	});
	
	document.getElementById('removeLogoDarkBtn')?.addEventListener('click', () => {
		const logoPreview = document.getElementById('logoDarkPreview');
		if (logoPreview) {
			logoPreview.innerHTML = '<span class="logo-placeholder">No logo</span>';
		}
		document.getElementById('logoDarkUrlInput').value = '';
	});
	
	// Dark Logo URL input
	document.getElementById('logoDarkUrlInput')?.addEventListener('input', (e) => {
		const url = e.target.value.trim();
		const logoPreview = document.getElementById('logoDarkPreview');
		if (url && (url.startsWith('http') || url.startsWith('data:'))) {
			logoPreview.innerHTML = `<img src="${escapeAttr(url)}" alt="Logo Dark" style="max-height: 60px; max-width: 200px;" onerror="this.parentElement.innerHTML='<span class=\\'logo-placeholder\\'>Invalid URL</span>'">`;
		} else if (!url) {
			logoPreview.innerHTML = '<span class="logo-placeholder">No logo</span>';
		}
	});
	
	// Light Logo upload
	document.getElementById('uploadLogoLightBtn')?.addEventListener('click', () => {
		document.getElementById('logoLightFileInput')?.click();
	});
	
	document.getElementById('logoLightFileInput')?.addEventListener('change', (e) => {
		const file = e.target.files[0];
		if (file) {
			const reader = new FileReader();
			reader.onload = (event) => {
				const logoPreview = document.getElementById('logoLightPreview');
				if (logoPreview) {
					logoPreview.innerHTML = `<img src="${event.target.result}" alt="Logo Light" style="max-height: 60px; max-width: 200px;">`;
				}
			};
			reader.readAsDataURL(file);
		}
	});
	
	document.getElementById('removeLogoLightBtn')?.addEventListener('click', () => {
		const logoPreview = document.getElementById('logoLightPreview');
		if (logoPreview) {
			logoPreview.innerHTML = '<span class="logo-placeholder">No logo</span>';
		}
		document.getElementById('logoLightUrlInput').value = '';
	});
	
	// Light Logo URL input
	document.getElementById('logoLightUrlInput')?.addEventListener('input', (e) => {
		const url = e.target.value.trim();
		const logoPreview = document.getElementById('logoLightPreview');
		if (url && (url.startsWith('http') || url.startsWith('data:'))) {
			logoPreview.innerHTML = `<img src="${escapeAttr(url)}" alt="Logo Light" style="max-height: 60px; max-width: 200px;" onerror="this.parentElement.innerHTML='<span class=\\'logo-placeholder\\'>Invalid URL</span>'">`;
		} else if (!url) {
			logoPreview.innerHTML = '<span class="logo-placeholder">No logo</span>';
		}
	});
	
	// Save settings
	document.getElementById('saveThemeBtn')?.addEventListener('click', () => {
		// Clear any pending preview updates
		clearTimeout(previewTimeout);
		
		const newTheme = {
			mode: theme.mode,
			background: document.getElementById('bgColor').value,
			text: document.getElementById('textColor').value,
			accent1: document.getElementById('accent1Color').value,
			accent2: document.getElementById('accent2Color').value,
			overlayPanel: document.getElementById('overlayPanelColor').value,
			overlayElev: document.getElementById('overlayElevColor').value,
			fontFamily: document.getElementById('fontFamily').value,
			logo: '',
			logoDark: '',
			logoLight: ''
		};
		
		// Get dark logo from preview or URL input
		const logoDarkPreview = document.getElementById('logoDarkPreview');
		const logoDarkImg = logoDarkPreview?.querySelector('img');
		if (logoDarkImg) {
			newTheme.logoDark = logoDarkImg.src;
		} else {
			const logoDarkUrl = document.getElementById('logoDarkUrlInput').value.trim();
			if (logoDarkUrl) newTheme.logoDark = logoDarkUrl;
		}
		
		// Get light logo from preview or URL input
		const logoLightPreview = document.getElementById('logoLightPreview');
		const logoLightImg = logoLightPreview?.querySelector('img');
		if (logoLightImg) {
			newTheme.logoLight = logoLightImg.src;
		} else {
			const logoLightUrl = document.getElementById('logoLightUrlInput').value.trim();
			if (logoLightUrl) newTheme.logoLight = logoLightUrl;
		}
		
		// Legacy: if no mode-specific logos, use general logo
		if (!newTheme.logoDark && !newTheme.logoLight) {
			// Keep existing general logo if it exists
			newTheme.logo = theme.logo || '';
		}
		
		saveTheme(newTheme);
		alert('Settings saved successfully!');
		renderSettings(null);
	});
	
	// Reset to default
	document.getElementById('resetThemeBtn')?.addEventListener('click', () => {
		if (confirm('Reset all settings to default? This cannot be undone.')) {
			localStorage.removeItem('ps_theme_settings');
			const currentMode = theme.mode || 'dark';
			const defaultTheme = getDefaultTheme(currentMode);
			saveTheme(defaultTheme);
			renderSettings(null);
		}
	});
}

init();


