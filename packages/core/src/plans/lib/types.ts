/** Plan limits — AI/email/SMS enforced in ticket 125/178; seats/storage in 124. */
export type PlanLimits = {
  seats?: number;
  storageBytes?: number;
  /** Monthly platform AI credit in USD cents (ticket 178). */
  aiSpendCentsPerMonth?: number;
  emailPerMonth?: number;
  smsPerMonth?: number;
};

export type Plan = {
  id: string;
  name: string;
  /** Extension ids included in this plan (customer extensions). */
  extensions: string[];
  limits: PlanLimits;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
};

/** Doc id = orgId. */
export type OrgPlanAssignment = {
  orgId: string;
  planId: string;
  /** Force-include beyond the plan (operator override). */
  enabledExtensions?: string[];
  /** Force-exclude even if in the plan. */
  disabledExtensions?: string[];
  updatedAt: string;
};

export type CreatePlanInput = {
  id?: string;
  name: string;
  extensions?: string[];
  limits?: PlanLimits;
};

export type UpdatePlanInput = {
  name?: string;
  extensions?: string[];
  limits?: PlanLimits;
  archived?: boolean;
};
