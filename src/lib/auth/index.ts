// Auth adapter types and implementations
export type User = {
  id: string;
  email: string;
  name?: string;
  imageUrl?: string;
};

export type Session = {
  isLoaded: boolean;
  isSignedIn: boolean;
  user: User | null;
};

export type GetAccessTokenOptions = {
  forceRefresh?: boolean;
};import React from "react";

export interface AuthAdapter {
  useSession: () => Session;
  useGetAccessToken: () => (options?: GetAccessTokenOptions) => Promise<string | null>;
  useSignOut: () => () => Promise<void>;
  UserMenu?: React.FC;
}
export { AUTH_ENABLED, resolveAuthMode, resolvedAuthMode, type AuthMode } from "./mode";

// Export adapter implementations
import { StubAuthAdapter } from "./stub-adapter";
import { CustomAuthAdapter } from "./custom-auth-adapter";
export { StubAuthAdapter, CustomAuthAdapter };
export { AuthProvider, useAuthAdapter, useAuthUserMenu } from "./auth-provider";