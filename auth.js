import { supabase } from './supabase.js';

let currentUser = null;
let userRole = null;

// Get current user
export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

// Get user profile with role
export async function getUserProfile(userId) {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', userId)
    .single();
  
  if (error) {
    console.error('Error fetching user profile:', error);
    return null;
  }
  
  return data;
}

// Check if user is admin
export async function isAdmin() {
  if (!currentUser) {
    currentUser = await getCurrentUser();
  }
  if (!currentUser) return false;
  
  if (!userRole) {
    const profile = await getUserProfile(currentUser.id);
    userRole = profile?.role || 'client';
  }
  
  return userRole === 'admin';
}

// Sign up
export async function signUp(email, password) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
  });
  
  if (error) {
    throw error;
  }
  
  // Profile is auto-created by trigger
  return data;
}

// Sign in
export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  
  if (error) {
    throw error;
  }
  
  // Refresh user profile
  if (data.user) {
    currentUser = data.user;
    const profile = await getUserProfile(data.user.id);
    userRole = profile?.role || 'client';
  }
  
  return data;
}

// Sign out
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw error;
  }
  currentUser = null;
  userRole = null;
}

// Initialize auth state
export async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  
  if (session?.user) {
    currentUser = session.user;
    const profile = await getUserProfile(session.user.id);
    userRole = profile?.role || 'client';
    return { user: session.user, role: userRole };
  }
  
  return { user: null, role: null };
}

// Listen to auth changes
export function onAuthStateChange(callback) {
  return supabase.auth.onAuthStateChange(async (event, session) => {
    if (session?.user) {
      currentUser = session.user;
      const profile = await getUserProfile(session.user.id);
      userRole = profile?.role || 'client';
      callback({ user: session.user, role: userRole, event });
    } else {
      currentUser = null;
      userRole = null;
      callback({ user: null, role: null, event });
    }
  });
}

// Get current user role (cached)
export function getCurrentUserRole() {
  return userRole;
}

// Get current user (cached)
export function getCachedUser() {
  return currentUser;
}

