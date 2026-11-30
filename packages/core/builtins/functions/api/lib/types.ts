export type FunctionRunStatus =
  | 'queued'
  | 'running'
  | 'waiting'
  | 'sleeping'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'paused';

export type FunctionRun = {
  id: string;
  functionId: string;
  extensionId: string;
  orgId: string;
  userId: string;
  status: FunctionRunStatus;
  eventId: string;
  eventTopic: string;
  eventPayload: unknown;
  idempotencyKey: string;
  fencingEpoch: number;
  leaseOwner?: string;
  leaseUntil?: string;
  error?: string;
  result?: unknown;
  attempts: number;
  createdAt: string;
  updatedAt: string;
};

export type FunctionStep = {
  id: string;
  runId: string;
  stepKey: string;
  result: unknown;
  fencingEpoch: number;
  completedAt: string;
};

export type FunctionWait = {
  id: string;
  runId: string;
  stepKey: string;
  event: string;
  matchPath: string;
  matchValue: unknown;
  timeoutAt: string;
  createdAt: string;
};

/** Registered durable function known to the scheduler. */
export type FunctionDefinition = {
  id: string;
  extensionId: string;
  on: string[];
  match?: { path: string; value?: unknown };
  concurrency?: number;
  idempotencyKey?: string;
  /** Absolute invoke URL (loopback). */
  invokeUrl: string;
};

export type InvokeEvent = {
  id: string;
  topic: string;
  data: unknown;
  userId?: string;
  orgId?: string;
};

export type InvokeRequest = {
  runId: string;
  event: InvokeEvent;
  memo: Record<string, unknown>;
  fencingEpoch: number;
};

export type InvokeWait = {
  event: string;
  matchPath: string;
  matchValue: unknown;
  timeoutAt: string;
};

export type InvokeResponse =
  | {
      status: 'step';
      stepKey: string;
      result: unknown;
      fencingEpoch: number;
    }
  | {
      status: 'waiting';
      stepKey: string;
      wait: InvokeWait;
      fencingEpoch: number;
    }
  | {
      status: 'sleep';
      stepKey: string;
      sleepUntil: string;
      fencingEpoch: number;
    }
  | {
      status: 'complete';
      result?: unknown;
      fencingEpoch: number;
    }
  | {
      status: 'error';
      error: string;
      fencingEpoch: number;
    }
  | {
      status: 'paused';
      fencingEpoch: number;
    };
