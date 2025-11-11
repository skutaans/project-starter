# App Enhancement Implementation Plan

## Overview
This document outlines the implementation plan for the enhanced two-role dashboard system.

## Phase 1: Database & Core Infrastructure ✅ (In Progress)

### 1.1 Database Schema Updates
- [x] Create migration file `003_enhanced_features.sql`
- [x] Add new project fields (client_email, status, budgets, etc.)
- [x] Create client_onboarding table
- [x] Create project_milestones table
- [x] Create project_phases table
- [x] Create expenses table
- [x] Create time_entries table
- [x] Add visibility field to assets
- [x] Create client_access_tokens table
- [x] Update db.js transform functions

### 1.2 Run Migration
- [ ] Run `003_enhanced_features.sql` in Supabase SQL Editor

## Phase 2: Role-Based Navigation & UI

### 2.1 Navigation Updates
- [ ] Update `index.html` navigation to be role-aware
- [ ] Create `updateNavigation()` function in `main.js`
- [ ] Show/hide nav items based on role
- [ ] Add "Overview" as first nav item (both roles)
- [ ] Add "Financials" nav item (admin only)

### 2.2 Role Detection
- [ ] Ensure `getCurrentUserRole()` works correctly
- [ ] Update `updateAuthUI()` to handle navigation

## Phase 3: Overview Page (Priority 1)

### 3.1 Admin Overview
- [ ] Create `renderOverview()` function
- [ ] Display project name, client name, dates
- [ ] Show current phase indicator
- [ ] Overall progress bar
- [ ] Quick stats (hours, budget)
- [ ] Recent activity feed
- [ ] Next milestone countdown
- [ ] Quick links to pending items

### 3.2 Client Overview
- [ ] Same base layout
- [ ] Friendly phase descriptions
- [ ] Visual timeline indicator
- [ ] Recent updates/notifications
- [ ] Contact admin button
- [ ] Deliverables preview

## Phase 4: Enhanced Project Form

### 4.1 Form Fields
- [ ] Add client_email field
- [ ] Add project_status dropdown
- [ ] Add payment_terms textarea
- [ ] Add tool_costs_budget field
- [ ] Add outsourcing_budget field
- [ ] Update form submission handler

## Phase 5: Financials Page (Admin Only)

### 5.1 Budget Breakdown
- [ ] Create `renderFinancials()` function
- [ ] Display hourly rate, hours allocated vs used
- [ ] Labor cost calculation
- [ ] Tool costs section
- [ ] Outsourcing costs section
- [ ] Total budget display
- [ ] Profit margin calculator

### 5.2 Expense Tracker
- [ ] Add/edit expense line items
- [ ] Receipt/invoice upload links
- [ ] Expense type filtering

### 5.3 Payment Tracking
- [ ] Deposit received field
- [ ] Milestone payments tracker
- [ ] Final payment tracker
- [ ] Outstanding balance calculation

### 5.4 Time Tracking
- [ ] Time entry log table
- [ ] Manual entry form
- [ ] Link to tasks

## Phase 6: Enhanced Estimate Page

### 6.1 PDF Export
- [ ] Add "Export as PDF" button
- [ ] Use jsPDF or similar library
- [ ] Format professional estimate document
- [ ] Include all project details

### 6.2 Additional Features
- [ ] "Sent to Client" checkbox with date
- [ ] Version history (optional)

## Phase 7: Enhanced Timeline

### 7.1 Visual Improvements
- [ ] Better Gantt-style visualization
- [ ] Overlapping phases display
- [ ] Current date indicator
- [ ] Milestone markers

### 7.2 Admin Edit Capabilities
- [ ] Drag-to-edit phase dates
- [ ] Add/remove milestones
- [ ] Add notes to dates

### 7.3 Client View
- [ ] Read-only display
- [ ] Hover descriptions
- [ ] Current phase indicator

## Phase 8: Enhanced Status Page

### 8.1 Phase Progress Cards
- [ ] Visual indicators (Not Started/In Progress/Complete)
- [ ] Progress percentage per phase
- [ ] Key deliverables list

### 8.2 Project Health
- [ ] On Track/At Risk/Delayed badge
- [ ] Days until next milestone
- [ ] Completion summary

### 8.3 Admin Features
- [ ] Manual phase status update
- [ ] Internal notes (hidden from client)
- [ ] Mark deliverables ready for review

## Phase 9: Enhanced Assets Page

### 9.1 Visibility Controls
- [ ] Add visibility toggle to asset modal
- [ ] Filter assets by visibility in client view
- [ ] Update saveAssets to include visibility

### 9.2 Client View
- [ ] Show only visible assets
- [ ] Hide admin controls

## Phase 10: Client Onboarding

### 10.1 Onboarding Form
- [ ] Create onboarding modal/form
- [ ] All required fields
- [ ] Save to client_onboarding table
- [ ] Link to project

### 10.2 Admin Workflow
- [ ] "Send Onboarding Form" button
- [ ] Generate client access link
- [ ] Email integration (future)

## Phase 11: Magic Link System

### 11.1 Token Generation
- [ ] Create `generateClientAccessToken()` function
- [ ] Store token in database
- [ ] Generate unique URL

### 11.2 Client Access
- [ ] Token validation route
- [ ] Client view without login
- [ ] Limited access based on token

## Implementation Order

1. **Run database migration** (Phase 1.2)
2. **Role-based navigation** (Phase 2)
3. **Overview page** (Phase 3) - Most visible feature
4. **Enhanced project form** (Phase 4) - Needed for new fields
5. **Financials page** (Phase 5) - Admin priority
6. **Asset visibility** (Phase 9) - Quick win
7. **Enhanced Timeline** (Phase 7)
8. **Enhanced Status** (Phase 8)
9. **Enhanced Estimate PDF** (Phase 6)
10. **Client onboarding** (Phase 10)
11. **Magic links** (Phase 11)

## Notes

- Start with high-impact, low-complexity features first
- Test each phase before moving to next
- Keep backward compatibility with existing data
- Use existing UI patterns where possible

