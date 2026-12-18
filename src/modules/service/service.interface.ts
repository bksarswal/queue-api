export type ServiceStatus = 'active' | 'inactive';

export interface CreateServiceInput {
  name: string;
  duration_mins: number;
  price: number;
}

export interface UpdateServiceInput {
  name?: string;
  duration_mins?: number;
  price?: number;
  status?: ServiceStatus;
}

export interface ListServiceQuery {
  page: number;
  limit: number;
  status?: ServiceStatus;
}
