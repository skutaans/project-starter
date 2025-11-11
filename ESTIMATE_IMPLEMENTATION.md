# Estimate & Scope Implementation Plan

## Overview
This document outlines the implementation of:
1. Enhanced Admin Project Form with Scope Selection
2. Editable Estimate Table (Airtable-style)
3. PDF Export Functionality
4. Contract Generation from Scope

## Database Changes
- ✅ Created `estimate_line_items` table
- ✅ Added `scope_selections` and `scope_template` to projects table
- ✅ Added database functions for estimate items

## Implementation Steps

### Step 1: Enhanced Project Form
- Add scope template selector (dropdown)
- Add scope selection checkboxes (Pages, Functions, Additional Services)
- Generate estimate line items from selections
- Save scope selections to project

### Step 2: Editable Estimate Table
- Display estimate items in editable grid
- Allow adding/editing/deleting rows
- Auto-calculate totals
- Save changes to database

### Step 3: PDF Export
- Use jsPDF library
- Format professional estimate document
- Include all line items and totals

### Step 4: Contract Generation
- Generate contract text from scope selections
- Include selected pages, functions, and services
- Format as bullet points

## Next Steps
1. Run migration `004_estimate_line_items.sql`
2. Update project form HTML
3. Create estimate table component
4. Add PDF export library
5. Implement contract generation

