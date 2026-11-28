import { useState } from "react";
import {
  SocialButton,
  type SocialProvider,
} from "@libs/react-shared/ui/social-button";
import { cn } from "@libs/ui/utils/cn";
import { authClientReact } from "@libs/auth/authClient";
import { safeAuthReturnTo } from "@libs/auth/redirect";
import { useTranslation } from "@/hooks/use-translation";
import { localizedPath } from "@/lib/i18n-path";
import { config } from "@config";
import { toast } from "sonner";

interface SocialAuthProps extends React.HTMLAttributes<HTMLDivElement> {
  providers?: SocialProvider[];
}

// WeChat / phone (China-only) login pages were removed for the US/EU audience.
const defaultProviders: SocialProvider[] = [
  ...(config.auth.socialProviders.google.enabled ? ["google" as const] : []),
  ...(config.auth.socialProviders.github.enabled ? ["github" as const] : []),
];

export function SocialAuth({
  className,
  providers = defaultProviders,
  ...props
}: SocialAuthProps) {
  const { t, locale } = useTranslation();
  const enabledProviders = providers.filter((provider) => defaultProviders.includes(provider));
  const [loadingProvider, setLoadingProvider] = useState<SocialProvider | null>(
    null
  );

  const handleProviderClick = async (provider: SocialProvider) => {
    if (loadingProvider) return;

    const params = new URLSearchParams(window.location.search);
    const returnTo = params.get("returnTo");

    setLoadingProvider(provider);

    try {
      const callbackURL = new URL(
        safeAuthReturnTo(returnTo, window.location.origin, localizedPath("/", locale)),
        window.location.origin,
      ).href;
      const { error } = await authClientReact.signIn.social({
        provider,
        callbackURL,
      });

      if (error) {
        const message = error.code
          ? t.auth.authErrors[error.code as keyof typeof t.auth.authErrors]
          : undefined;
        toast.error(message || t.common.unexpectedError);
      }
    } catch {
      toast.error(t.common.unexpectedError);
    } finally {
      setLoadingProvider(null);
    }
  };

  if (!config.auth.socialLoginEnabled || enabledProviders.length === 0) return null;

  return (
    <div className={cn("grid gap-3", enabledProviders.length > 1 ? "grid-cols-2" : "grid-cols-1", className)} {...props}>
      {enabledProviders.map((provider) => (
        <SocialButton
          key={provider}
          type="button"
          className="h-11"
          provider={provider}
          onClick={() => handleProviderClick(provider)}
          loading={loadingProvider === provider}
          disabled={loadingProvider !== null && loadingProvider !== provider}
        />
      ))}
    </div>
  );
}
