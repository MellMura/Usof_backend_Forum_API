export function isAdmin(currentAdmin) {
  return currentAdmin?.status === 'admin';
}
  
export function canAdmin({ currentAdmin }) {
  return isAdmin(currentAdmin);
}
  
export function canManageContent({ currentAdmin }) {
  return isAdmin(currentAdmin);
}
