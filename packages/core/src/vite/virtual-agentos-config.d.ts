declare module 'virtual:agentos-config' {
  /** Runtime subset of resolved `agentos.config.ts` (auth + branding + tenancy + builtins). */
  export const config: {
    auth: {
      allowSignUp: boolean;
      allowPasswordReset: boolean;
      afterSignInPath: string;
    };
    branding: {
      appName: string;
      logoUrl?: string;
      faviconUrl?: string;
      fontSans?: string;
      fontHeading?: string;
    };
    tenancy: {
      orgs: 'single' | 'multi';
      orgSwitching: boolean;
      orgAdminCan: Array<
        'members' | 'integrations' | 'storage' | 'retention' | 'sso' | 'roles'
      >;
    };
    builtins: Record<string, Record<string, unknown>>;
  };
}
