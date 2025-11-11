// Theme Management System
const THEME_STORAGE_KEY = 'ps_theme_settings';

// Default themes for light and dark modes
const DEFAULT_THEMES = {
	dark: {
		mode: 'dark',
		background: '#0b0f1a',
		text: '#e6e8ee',
		accent1: '#3b82f6',
		accent2: '#2563eb',
		overlayPanel: '#121828', // Panel/section overlay
		overlayElev: '#151c2f', // Elevated/modal overlay
		fontFamily: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial',
		logo: '',
		logoDark: '',
		logoLight: ''
	},
	light: {
		mode: 'light',
		background: '#ffffff',
		text: '#1f2937',
		accent1: '#3b82f6',
		accent2: '#2563eb',
		overlayPanel: '#f8f9fa', // Panel/section overlay
		overlayElev: '#f1f3f5', // Elevated/modal overlay
		fontFamily: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial',
		logo: '',
		logoDark: '',
		logoLight: ''
	}
};

// Legacy default (for backward compatibility)
const DEFAULT_THEME = DEFAULT_THEMES.dark;

// Get theme from localStorage
export function getTheme() {
	try {
		const stored = localStorage.getItem(THEME_STORAGE_KEY);
		if (stored) {
			const parsed = JSON.parse(stored);
			const mode = parsed.mode || 'dark';
			// Merge with appropriate default theme for the mode
			return { ...DEFAULT_THEMES[mode], ...parsed };
		}
	} catch (e) {
		console.error('Error loading theme:', e);
	}
	return { ...DEFAULT_THEMES.dark };
}

// Get default theme for a specific mode
export function getDefaultTheme(mode) {
	return { ...DEFAULT_THEMES[mode] || DEFAULT_THEMES.dark };
}

// Save theme to localStorage
export function saveTheme(theme) {
	try {
		localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme));
		applyTheme(theme);
	} catch (e) {
		console.error('Error saving theme:', e);
	}
}

// Apply theme to document (can be called without saving)
export function applyTheme(theme) {
	const root = document.documentElement;
	
	// Apply mode
	root.setAttribute('data-theme', theme.mode);
	
	// Calculate colors based on mode
	const isLight = theme.mode === 'light';
	
	// Background colors - use theme.background directly, don't calculate from text
	const bg = theme.background || (isLight ? '#ffffff' : '#0b0f1a');
	
	// Overlay colors - use custom if provided, otherwise calculate from background
	const panel = theme.overlayPanel || (isLight ? adjustBrightness(bg, -0.03) : adjustBrightness(bg, 0.15));
	const elev = theme.overlayElev || (isLight ? adjustBrightness(bg, -0.05) : adjustBrightness(bg, 0.2));
	
	// Text colors - use theme.text directly, independent of background
	const text = theme.text || (isLight ? '#1f2937' : '#e6e8ee');
	const muted = isLight ? adjustBrightness(text, -0.4) : adjustBrightness(text, -0.3);
	
	// Border - calculated from background, not text
	const border = isLight ? adjustBrightness(bg, -0.15) : adjustBrightness(bg, 0.3);
	
	// Accent colors
	const accent1 = theme.accent1 || '#3b82f6';
	const accent2 = theme.accent2 || '#2563eb';
	
	// Apply CSS variables
	root.style.setProperty('--bg', bg);
	root.style.setProperty('--panel', panel);
	root.style.setProperty('--elev', elev);
	root.style.setProperty('--text', text);
	root.style.setProperty('--muted', muted);
	root.style.setProperty('--primary', accent1);
	root.style.setProperty('--primary-600', accent2);
	root.style.setProperty('--border', border);
	root.style.setProperty('--font-family', theme.fontFamily || DEFAULT_THEME.fontFamily);
	
	// Apply background gradient
	if (isLight) {
		document.body.style.background = `linear-gradient(180deg, ${bg}, ${adjustBrightness(bg, -0.01)} 60%, ${bg})`;
	} else {
		document.body.style.background = `linear-gradient(180deg, ${bg}, ${adjustBrightness(bg, 0.05)} 60%, ${bg})`;
	}
	
	// Apply logo based on mode (prefer mode-specific logo, fallback to general logo)
	const logoEl = document.getElementById('appLogo');
	if (logoEl) {
		const modeLogo = isLight ? theme.logoLight : theme.logoDark;
		const logoToUse = modeLogo || theme.logo;
		
		if (logoToUse) {
			if (logoToUse.startsWith('data:') || logoToUse.startsWith('http')) {
				logoEl.innerHTML = `<img src="${logoToUse}" alt="Logo" style="height: 32px;">`;
			} else {
				logoEl.textContent = logoToUse;
			}
		} else if (!logoEl.innerHTML.trim()) {
			// Default logo icon
			logoEl.innerHTML = `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>`;
		}
	}
}

// Helper to adjust color brightness
function adjustBrightness(hex, percent) {
	const num = parseInt(hex.replace('#', ''), 16);
	const amt = Math.round(2.55 * percent * 100);
	const R = (num >> 16) + amt;
	const G = (num >> 8 & 0x00FF) + amt;
	const B = (num & 0x0000FF) + amt;
	return '#' + (0x1000000 + (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 +
		(G < 255 ? G < 1 ? 0 : G : 255) * 0x100 +
		(B < 255 ? B < 1 ? 0 : B : 255)).toString(16).slice(1);
}

// Toggle light/dark mode
export function toggleTheme() {
	const current = getTheme();
	const newMode = current.mode === 'light' ? 'dark' : 'light';
	
	// Check if colors are customized (different from defaults)
	const currentDefaults = DEFAULT_THEMES[current.mode];
	const newDefaults = DEFAULT_THEMES[newMode];
	
	const isCustomized = 
		current.background !== currentDefaults.background ||
		current.text !== currentDefaults.text ||
		current.accent1 !== currentDefaults.accent1 ||
		current.accent2 !== currentDefaults.accent2 ||
		current.overlayPanel !== currentDefaults.overlayPanel ||
		current.overlayElev !== currentDefaults.overlayElev;
	
	// If not customized, use defaults for new mode
	// If customized, keep custom colors but switch mode
	const newTheme = isCustomized 
		? { ...current, mode: newMode }
		: { ...newDefaults };
	
	saveTheme(newTheme);
	return newTheme;
}

// Initialize theme on load
export function initTheme() {
	const theme = getTheme();
	applyTheme(theme);
	return theme;
}

