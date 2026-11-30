/**
 * Known Issue: Radix UI Hydration Mismatch
 *
 * DropdownMenu components may cause hydration warnings due to Radix UI
 * generating different IDs on server vs client with React 19.2's useId hook.
 * This is a known upstream issue and does not affect functionality.
 *
 * @see https://github.com/radix-ui/primitives/issues/3700
 */

import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X, Check, Globe, ChevronDown } from "lucide-react";
import { Button } from "@libs/react-shared/ui/button";
import { authClientReact } from "@libs/auth/authClient";
import { useBodyEditAccount } from "@libs/react-shared/hooks/use-body-edit-account";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@libs/react-shared/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@libs/react-shared/ui/avatar";
import { getLocaleLabel, type RoutableLocale } from "@libs/i18n";
import { useTranslation } from "@/hooks/use-translation";
import { localizedPath } from "@/lib/i18n-path";
import { TOOL_PAGES, toolRoute } from "@/lib/tools";
import { HeaderCreditBalance } from "@/components/header-credit-balance";

interface HeaderProps {
  className?: string;
}

const headerToolKeys = ["skinnyFilter", "breastExpansion", "legLengthener"] as const;

function PrimaryLinks({ className, onNavigate, children }: { className: string; onNavigate: () => void; children: ReactNode }) {
  const { t, locale, langParam } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const home = localizedPath("/", locale);
  return <>
    <a href={home} aria-current={pathname === home ? 'page' : undefined} onClick={onNavigate} className={className}>{t.home.nav.home}</a>
    {(["muscleGenerator", "waistSlimmer"] as const).map(key => {
      const to = toolRoute(key)!;
      return <Link key={key} to={to} params={{ lang: langParam }}
        aria-current={pathname === localizedPath(to.replace('/{-$lang}', ''), locale) ? 'page' : undefined}
        onClick={onNavigate} className={className}>{t.home.nav.toolItems[key].name}</Link>;
    })}
    {children}
    <Link to="/{-$lang}/pricing" params={{ lang: langParam }}
      aria-current={pathname === localizedPath('/pricing', locale) ? 'page' : undefined}
      onClick={onNavigate} className={className}>{t.home.nav.pricing}</Link>
  </>;
}

function ToolLinks({ onNavigate }: { onNavigate: () => void }) {
  const { t, langParam } = useTranslation();
  return (
    <ul className="space-y-0.5">
      {headerToolKeys.map((key) => {
        const to = toolRoute(key);
        if (!to) return null;
        const item = t.home.nav.toolItems[key];
        return (
          <li key={key} className="relative rounded-xl px-3 py-2 hover:bg-muted focus-within:bg-muted">
            <Link to={to} params={{ lang: langParam }} onClick={onNavigate}
              className="text-sm font-semibold text-foreground after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring aria-[current=page]:text-primary">
              {item.name}
            </Link>
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{item.description}</p>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Language switcher. Only rendered when more than one locale is routable.
 * Switching is a plain URL change (`/` <-> `/de/`); no cookie is written.
 */
function LanguageMenu() {
  const { locale: currentLocale, locales, changeLocale } = useTranslation();
  if (locales.length < 2) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-10 px-3">
          <Globe className="mr-2 h-4 w-4" />
          <span className="hidden sm:inline">{getLocaleLabel(currentLocale)}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((locale: RoutableLocale) => (
          <DropdownMenuItem key={locale} onClick={() => locale !== currentLocale && changeLocale(locale)}>
            <span>{getLocaleLabel(locale)}</span>
            {currentLocale === locale && <Check className="ml-auto h-4 w-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Try it free" CTA. Home and every tool page carry their own upload widget
 * (`#try`), so there it is an in-page jump — no extra cross-page link with a
 * non-keyword anchor. Elsewhere (dashboard, payment pages) it goes to `/#try`.
 */
function TryFreeCta({ className, onClick }: { className: string; onClick?: () => void }) {
  const { t, locale, langParam } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const contentPaths = ["/", ...TOOL_PAGES.map((tool) => tool.to.replace("/{-$lang}", ""))].map((path) =>
    localizedPath(path, locale),
  );
  const onContentPage = contentPaths.includes(pathname);

  return (
    <Button asChild className={className}>
      {onContentPage ? (
        <a href="#try" onClick={onClick}>
          {t.home.nav.tryFree}
        </a>
      ) : (
        <Link to="/{-$lang}" params={{ lang: langParam }} hash="try" onClick={onClick}>
          {t.home.nav.tryFree}
        </Link>
      )}
    </Button>
  );
}

export default function Header({ className }: HeaderProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDetailsElement>(null);
  const navigate = useNavigate();
  const { t, locale: currentLocale, langParam } = useTranslation();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    setIsMenuOpen(false);
    if (toolsMenuRef.current) toolsMenuRef.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const closeToolsOnOutsideClick = (event: PointerEvent) => {
      const menu = toolsMenuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    };
    document.addEventListener("pointerdown", closeToolsOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeToolsOnOutsideClick);
  }, []);

  const { data: session, isPending } = authClientReact.useSession();
  const user = session?.user;
  const wallet = useBodyEditAccount(user?.id, isPending);

  const handleSignOut = async () => {
    await authClientReact.signOut();
    navigate({ to: "/{-$lang}", params: { lang: langParam } });
  };

  const navLinkClass =
    "whitespace-nowrap text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground";
  const homepage = localizedPath("/", currentLocale);
  const closeMenus = () => {
    setIsMenuOpen(false);
    if (toolsMenuRef.current) toolsMenuRef.current.open = false;
  };

  return (
    <header className={`sticky top-0 z-40 w-full border-b border-border/60 bg-background/85 backdrop-blur-md ${className ?? ""}`}>
      <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-6">
        <div className="flex h-14 items-center justify-between gap-2 sm:gap-4">
          <a
            href={homepage}
            aria-label={t.toolPages.common.homeName}
            className="inline-flex shrink-0 items-center gap-2.5 rounded-lg text-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            <img data-brand-logo src="/body-editor-mark.svg" alt="" aria-hidden="true" width={36} height={36} className="size-9 shrink-0" />
            <span className={`font-sans text-lg font-bold tracking-[-0.035em] sm:text-[19px] ${user ? 'hidden min-[480px]:inline' : ''}`}>{t.toolPages.common.homeName}</span>
          </a>

          {/* Native disclosure keeps every keyword link in the server HTML. */}
          <nav aria-label={t.home.footer.siteNavLabel} className="hidden shrink-0 items-center gap-1 xl:flex">
            <PrimaryLinks onNavigate={closeMenus} className={`${navLinkClass} rounded-full px-3 py-3 hover:bg-muted aria-[current=page]:bg-primary/10`}>
            <details
              ref={toolsMenuRef}
              className="group relative"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary className={`${navLinkClass} flex cursor-pointer list-none items-center gap-2 rounded-full px-3 py-3 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden`}>
                {t.home.nav.moreTools}
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-border bg-card p-2 shadow-lg">
                <ToolLinks onNavigate={closeMenus} />
              </div>
            </details>
            </PrimaryLinks>
          </nav>

          <div className="hidden shrink-0 items-center gap-2 xl:flex">
            <LanguageMenu />
            {user && <a href={localizedPath('/my-works', currentLocale)} className="rounded-full px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">{t.myWorks.title}</a>}
            {user && <HeaderCreditBalance wallet={wallet} onNavigate={() => { if (toolsMenuRef.current) toolsMenuRef.current.open = false; }} />}
            {isPending ? (
              <div className="h-9 w-9 animate-pulse rounded-full bg-muted" />
            ) : user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label={t.home.nav.myAccount} className="flex items-center gap-2 rounded-full p-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Avatar className="h-9 w-9 border border-border">
                      <AvatarImage src={user.image || ""} alt={user.name || user.email || "User"} />
                      <AvatarFallback className="bg-muted text-xs text-muted-foreground">
                        {user.name?.charAt(0) || user.email?.charAt(0) || "U"}
                      </AvatarFallback>
                    </Avatar>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56" align="end">
                  <DropdownMenuLabel>
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium text-foreground">{user.name || "User"}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <a href={localizedPath("/dashboard", currentLocale)}>{t.home.nav.myAccount}</a>
                  </DropdownMenuItem>
                  {user.role === "admin" && (
                    <DropdownMenuItem asChild>
                      <a href={localizedPath("/admin", currentLocale)}>{t.header.userMenu.adminPanel}</a>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive" onClick={handleSignOut}>
                    {t.header.auth.signOut}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button asChild variant="ghost" className="h-11 rounded-full px-4 text-[15px]">
                <Link to="/{-$lang}/signin" params={{ lang: langParam }}>
                  {t.header.auth.signIn}
                </Link>
              </Button>
            )}
            <TryFreeCta className="h-11 rounded-full bg-foreground px-5 text-[15px] text-background hover:bg-foreground/90" />
          </div>

          <div className="flex shrink-0 items-center gap-1 xl:hidden">
            {user && <HeaderCreditBalance wallet={wallet} compact onNavigate={() => setIsMenuOpen(false)} />}
            <Link
              to="/{-$lang}/pricing"
              params={{ lang: langParam }}
              aria-current={pathname === localizedPath('/pricing', currentLocale) ? 'page' : undefined}
              onClick={() => setIsMenuOpen(false)}
              className="rounded-full px-2 py-3 text-sm font-medium text-foreground hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
            >
              {t.home.nav.pricing}
            </Link>
            <button
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-expanded={isMenuOpen}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
            >
              <span className="sr-only">{t.header.mobile.openMenu}</span>
              {isMenuOpen ? <X className="size-6" aria-hidden="true" /> : <Menu className="size-6" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <div className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain border-t border-border bg-background xl:hidden">
          <nav aria-label={t.home.footer.siteNavLabel} className="container flex flex-col gap-1 px-4 py-3">
            <PrimaryLinks onNavigate={closeMenus} className="rounded-xl px-3 py-3 text-base font-medium hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary">
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl px-3 text-base font-semibold hover:bg-muted [&::-webkit-details-marker]:hidden">
                {t.home.nav.moreTools}
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <ToolLinks onNavigate={closeMenus} />
            </details>
            </PrimaryLinks>
          </nav>
          <div className="container flex flex-col gap-2 border-t border-border px-4 py-4">
            {user ? (
              <>
                <a href={localizedPath('/my-works', currentLocale)} className="rounded-xl px-3 py-3 text-base font-medium hover:bg-muted">{t.myWorks.title}</a>
                <a href={localizedPath("/dashboard", currentLocale)} className="rounded-xl px-3 py-3 text-base font-medium hover:bg-muted">
                  {t.home.nav.myAccount}
                </a>
                {user.role === "admin" && (
                  <a href={localizedPath("/admin", currentLocale)} className="rounded-xl px-3 py-3 text-base font-medium hover:bg-muted">
                    {t.header.userMenu.adminPanel}
                  </a>
                )}
                <button type="button" onClick={handleSignOut} className="rounded-xl px-3 py-3 text-left text-base font-medium text-destructive hover:bg-destructive/10">
                  {t.header.auth.signOut}
                </button>
              </>
            ) : (
              <Button asChild variant="outline" className="h-12 rounded-full">
                <Link to="/{-$lang}/signin" params={{ lang: langParam }}>
                  {t.header.auth.signIn}
                </Link>
              </Button>
            )}
            <TryFreeCta
              className="h-12 rounded-full bg-foreground text-background hover:bg-foreground/90"
              onClick={() => setIsMenuOpen(false)}
            />
            <LanguageMenu />
          </div>
        </div>
      )}
    </header>
  );
}
