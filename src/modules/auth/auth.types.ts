export type UserRole = 'customer' | 'staff' | 'owner' | 'admin';

export interface AuthUser {
  userId: string;
  tenant_id: string;
  role: UserRole;
  must_change_password?: boolean;
}
