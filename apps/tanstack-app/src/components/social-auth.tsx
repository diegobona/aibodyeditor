import { useEffect, useRef, useState } from "react";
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
  onSuccess?: () => void | Promise<void>;
}

// WeChat / phone (China-only) login pages were removed for the US/EU audience.
const defaultProviders: SocialProvider[] = [
  ...(config.auth.socialProviders.google.enabled ? ["google" as const] : []),
  // ...(config.auth.socialProviders.github.enabled ? ["github" as const] : []),
];

/** Shared by the standard Google button and the editor's direct sign-in CTA. */
export function useSocialSignIn(onSuccess?: () => void | Promise<void>) {
  const { t, locale } = useTranslation();
  const [loadingProvider, setLoadingProvider] = useState<SocialProvider | null>(
    null
  );
  const popup = useRef<Window | null>(null);
  const poll = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; clearTimeout(poll.current); popup.current?.close(); };
  }, []);

  const handleProviderClick = async (provider: SocialProvider) => {
    if (loadingProvider || !defaultProviders.includes(provider)) return;

    const params = new URLSearchParams(window.location.search);
    const returnTo = params.get("returnTo");

    setLoadingProvider(provider);
    let waitingForPopup = false;

    try {
      // An editor sign-in uses a popup so its selected local files/settings survive OAuth.
      if (onSuccess) {
        popup.current = window.open('about:blank', 'aibodyeditor-google-login', 'popup,width=520,height=700');
        if (!popup.current) throw new Error('POPUP_BLOCKED');
      }
      const callbackURL = new URL(
        safeAuthReturnTo(returnTo, window.location.origin, onSuccess ? window.location.pathname + window.location.search : localizedPath("/", locale)),
        window.location.origin,
      ).href;
      const { data, error } = await authClientReact.signIn.social({
        provider,
        callbackURL,
        ...(onSuccess ? { disableRedirect: true } : {}),
      });

      if (!mounted.current) { popup.current?.close(); return; }

      if (error) {
        const message = error.code
          ? t.auth.authErrors[error.code as keyof typeof t.auth.authErrors]
          : undefined;
        toast.error(message || t.common.unexpectedError);
        popup.current?.close();
      } else if (onSuccess && popup.current) {
        if (!data?.url) throw new Error('MISSING_OAUTH_URL');
        popup.current.location.href = data.url;
        waitingForPopup = true;
        const deadline = Date.now() + 5 * 60_000;
        const check = async () => {
          if (!mounted.current) return;
          try {
            const current = await authClientReact.getSession({ fetchOptions: { cache: 'no-store' } });
            if (!mounted.current) return;
            if (current.data?.user) {
              popup.current?.close();
              setLoadingProvider(null);
              await onSuccess();
              return;
            }
          } catch { /* A temporary connection failure must not discard the editor. */ }
          if (!mounted.current) return;
          if (!popup.current || popup.current.closed || Date.now() >= deadline) {
            popup.current?.close();
            setLoadingProvider(null);
            return;
          }
          poll.current = setTimeout(check, 1000);
        };
        poll.current = setTimeout(check, 500);
      }
    } catch {
      popup.current?.close();
      toast.error(t.common.unexpectedError);
    } finally {
      if (!waitingForPopup && mounted.current) setLoadingProvider(null);
    }
  };

  return { loadingProvider, signIn: handleProviderClick };
}

export function SocialAuth({ className, providers = defaultProviders, onSuccess, ...props }: SocialAuthProps) {
  const enabledProviders = providers.filter((provider) => defaultProviders.includes(provider));
  const { loadingProvider, signIn } = useSocialSignIn(onSuccess);

  if (!config.auth.socialLoginEnabled || enabledProviders.length === 0) return null;

  return (
    <div className={cn("grid gap-3", enabledProviders.length > 1 ? "grid-cols-2" : "grid-cols-1", className)} {...props}>
      {enabledProviders.map((provider) => (
        <SocialButton
          key={provider}
          type="button"
          className="h-11"
          provider={provider}
          onClick={() => signIn(provider)}
          loading={loadingProvider === provider}
          disabled={loadingProvider !== null && loadingProvider !== provider}
        />
      ))}
    </div>
  );
}
