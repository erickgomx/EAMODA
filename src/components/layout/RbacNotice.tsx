'use client';

import { useEamoda } from '@/components/providers/EamodaProvider';
import { Button, ButtonLink, Kicker } from '@/components/ui/primitives';
import type { UserRole } from '@/domain/entities/types';

interface RbacNoticeProps {
  title: string;
  description: string;
  suggestedUserId: string;
  suggestedLabel: string;
  allowedRoles?: UserRole[];
}

export function RbacNotice({
  title,
  description,
  suggestedUserId,
  suggestedLabel,
}: RbacNoticeProps) {
  const { activeUser, demoSwitcherEnabled, setActiveUserId } = useEamoda();

  return (
    <div className="mx-auto max-w-lg border border-line bg-surface p-8">
      <Kicker>Acesso restrito</Kicker>
      <h1 className="mt-2 font-serif text-2xl font-normal tracking-tight text-ivory">
        {title}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">{description}</p>
      <p className="mt-3 text-[12px] text-muted">
        Sessão atual: {activeUser ? `${activeUser.nome} (${activeUser.perfil})` : 'Visitante'}
      </p>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        {demoSwitcherEnabled ? (
          <Button
            variant="primary"
            onClick={() => void setActiveUserId(suggestedUserId)}
          >
            Entrar como {suggestedLabel}
          </Button>
        ) : (
          <ButtonLink href="/entrar" variant="primary">
            Fazer login
          </ButtonLink>
        )}
        <ButtonLink href="/" variant="secondary">
          Voltar à vitrine
        </ButtonLink>
      </div>
    </div>
  );
}
