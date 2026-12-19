export type StaffStatus = 'available' | 'busy' | 'on_break' | 'inactive';

export type StaffRole = 'owner' | 'staff';

export interface CreateStaffInput {
  name: string;
  role?: StaffRole;
  user_id?: string;
}

export interface UpdateStaffInput {
  name?: string;
  role?: StaffRole;
  status?: StaffStatus;
}

export interface ListStaffQuery {
  page: number;
  limit: number;
  status?: StaffStatus;
}
