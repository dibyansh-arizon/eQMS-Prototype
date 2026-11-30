// ---------------------------------------------------------------------------
// Demo users, roles and departments (fictitious personas for demonstration).
// Roles are configurable; a user may hold several roles in a live system.
// ---------------------------------------------------------------------------
export const ROLES = {
  initiator: { label: 'Initiator', group: 'Initiators' },
  dept_head: { label: 'Department Head', group: 'Department Heads' },
  employee: { label: 'Action Owner / Investigator', group: 'Action Owners' },
  qa_designee: { label: 'QA Designee / Lead Auditor', group: 'Quality Assurance' },
  qa_head: { label: 'QA Head', group: 'Quality Assurance' },
  ra_head: { label: 'Head of Regulatory Affairs', group: 'Department Heads' },
  management: { label: 'Management', group: 'Management & System' },
  admin: { label: 'System Administrator', group: 'Management & System' },
  auditor: { label: 'Read-only Inspector', group: 'Management & System' },
};

// Departments that take part in the workflows (including parallel impact assessment)
export const DEPARTMENTS = [
  'Production',
  'Quality Control',
  'Quality Assurance',
  'Engineering',
  'Validation',
  'Warehouse',
  'Packaging',
  'Regulatory Affairs',
  'EHS',
  'Training',
  'Information Technology',
];

export const USERS = [
  { id: 'u_ananya', name: 'Ananya Sharma', roleId: 'initiator', dept: 'Production', title: 'Production Executive' },
  { id: 'u_pooja', name: 'Pooja Menon', roleId: 'initiator', dept: 'Quality Control', title: 'QC Analyst' },
  { id: 'u_vikram', name: 'Vikram Rao', roleId: 'dept_head', dept: 'Production', title: 'Head of Production' },
  { id: 'u_meenal', name: 'Meenal Shah', roleId: 'dept_head', dept: 'Quality Control', title: 'Head of Quality Control' },
  { id: 'u_rajesh', name: 'Rajesh Kulkarni', roleId: 'dept_head', dept: 'Engineering', title: 'Head of Engineering' },
  { id: 'u_saurabh', name: 'Dr. Saurabh Joshi', roleId: 'dept_head', dept: 'Validation', title: 'Head of Validation' },
  { id: 'u_suresh', name: 'Suresh Pillai', roleId: 'dept_head', dept: 'Warehouse', title: 'Head of Warehouse' },
  { id: 'u_farhan', name: 'Farhan Qureshi', roleId: 'dept_head', dept: 'Packaging', title: 'Head of Packaging' },
  { id: 'u_kavita', name: 'Kavita Reddy', roleId: 'dept_head', dept: 'EHS', title: 'Head of EHS' },
  { id: 'u_anjali', name: 'Anjali Deshmukh', roleId: 'dept_head', dept: 'Training', title: 'Head of Training' },
  { id: 'u_vivek', name: 'Vivek Menon', roleId: 'dept_head', dept: 'Information Technology', title: 'Head of IT' },
  { id: 'u_meera', name: 'Meera Iyer', roleId: 'ra_head', dept: 'Regulatory Affairs', title: 'Head of Regulatory Affairs' },
  { id: 'u_karan', name: 'Karan Patel', roleId: 'employee', dept: 'Production', title: 'Production Supervisor' },
  { id: 'u_arjun', name: 'Arjun Nair', roleId: 'employee', dept: 'Production', title: 'Senior Executive' },
  { id: 'u_nikhil', name: 'Nikhil Verma', roleId: 'employee', dept: 'Engineering', title: 'Maintenance Engineer' },
  { id: 'u_deepa', name: 'Deepa Kulkarni', roleId: 'employee', dept: 'Validation', title: 'Validation Executive' },
  { id: 'u_rahul', name: 'Rahul Gupta', roleId: 'employee', dept: 'Warehouse', title: 'Warehouse Executive' },
  { id: 'u_sonal', name: 'Sonal Desai', roleId: 'employee', dept: 'Regulatory Affairs', title: 'Regulatory Executive' },
  { id: 'u_priya', name: 'Priya Nair', roleId: 'qa_designee', dept: 'Quality Assurance', title: 'QA Designee & Lead Auditor' },
  { id: 'u_neha', name: 'Dr. Neha Kapoor', roleId: 'qa_head', dept: 'Quality Assurance', title: 'Head of Quality Assurance' },
  { id: 'u_karuna', name: 'Karuna Rao', roleId: 'management', dept: 'Management', title: 'Site Head' },
  { id: 'u_rohit', name: 'Rohit Sinha', roleId: 'admin', dept: 'Information Technology', title: 'System Administrator' },
  { id: 'u_amit', name: 'Amit Khanna', roleId: 'auditor', dept: 'Quality Assurance', title: 'Inspector (read-only)' },
];

// Head of each department: Department Head review, impact assessment, extension review
export const DEPT_HEAD = {
  Production: 'u_vikram',
  'Quality Control': 'u_meenal',
  'Quality Assurance': 'u_neha',
  Engineering: 'u_rajesh',
  Validation: 'u_saurabh',
  Warehouse: 'u_suresh',
  Packaging: 'u_farhan',
  'Regulatory Affairs': 'u_meera',
  EHS: 'u_kavita',
  Training: 'u_anjali',
  'Information Technology': 'u_vivek',
};

export const userById = (id) => USERS.find((u) => u.id === id);
export const usersByRole = (roleId) => USERS.filter((u) => u.roleId === roleId);
export const roleLabel = (u) => (u ? ROLES[u.roleId]?.label || u.roleId : '');
export const EMPLOYEES = USERS.filter((u) => !['admin', 'auditor', 'management'].includes(u.roleId));
export const QA_USERS = USERS.filter((u) => ['qa_head', 'qa_designee'].includes(u.roleId));
export const HEAD_IDS = Object.values(DEPT_HEAD);
