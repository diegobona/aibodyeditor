import { Link } from '@tanstack/react-router'
import { Coins, Loader2, RotateCw } from 'lucide-react'
import type { useBodyEditAccount } from '@libs/react-shared/hooks/use-body-edit-account'
import { useTranslation } from '@/hooks/use-translation'

type Wallet = Pick<ReturnType<typeof useBodyEditAccount>, 'account' | 'loading' | 'error' | 'refresh'>

export function HeaderCreditBalance({ wallet, compact = false, onNavigate }: {
  wallet: Wallet
  compact?: boolean
  onNavigate?: () => void
}) {
  const { t, locale, langParam } = useTranslation()
  const copy = t.header.credits
  const badgeClass = 'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-primary/20 bg-primary/5 px-2.5 text-sm font-medium tabular-nums text-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

  if (wallet.error) {
    return <button type="button" data-testid="header-credit-retry" title={copy.retry}
      aria-label={copy.retry} onClick={() => { void wallet.refresh() }}
      className={`${badgeClass} hover:bg-primary/10`}>
      <RotateCw className="size-4" aria-hidden="true" />
      <span className={compact ? 'sr-only' : undefined}>{copy.retry}</span>
    </button>
  }

  if (!wallet.account) {
    return <span data-testid="header-credit-loading" role="status" aria-label={copy.loading}
      aria-busy="true" className={badgeClass}>
      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      <span className={compact ? 'sr-only' : undefined}>{copy.loading}</span>
    </span>
  }

  const amount = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(wallet.account.balance)
  const balanceLabel = copy.balance.replace('{credits}', amount)
  return <Link to="/{-$lang}" params={{ lang: langParam }} hash="pricing" onClick={onNavigate}
    data-testid="header-credit-balance" title={copy.buy}
    aria-label={`${copy.label}: ${balanceLabel}. ${copy.buy}`} aria-busy={wallet.loading}
    className={`${badgeClass} hover:bg-primary/10`}>
    <Coins className="size-4" aria-hidden="true" />
    <span aria-live="polite" aria-atomic="true">{compact ? amount : balanceLabel}</span>
  </Link>
}
