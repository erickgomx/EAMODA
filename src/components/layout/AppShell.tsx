'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  DeliveryTruck,
  HomeSimple,
  NavArrowDown,
  Settings,
  Shop,
  ShoppingBag,
  Xmark,
} from 'iconoir-react';
import { useEamoda } from '@/components/providers/EamodaProvider';
import type { UserRole } from '@/domain/entities/types';

const DEMO_USERS: Array<{ id: string; label: string; sub: string; role: UserRole }> = [
  { id: 'usr_cliente_marina', label: 'Cliente', sub: 'Marina Azevedo', role: 'CLIENTE' },
  { id: 'usr_gestora_camila', label: 'Lojista Gestor', sub: 'Camila · Sol & Linho', role: 'LOJISTA_GESTOR' },
  { id: 'usr_vendedor_lucas', label: 'Vendedor Balcão', sub: 'Lucas · Sol & Linho', role: 'VENDEDOR_BALCAO' },
  { id: 'usr_gestor_rafael', label: 'Lojista 2', sub: 'Rafael · Casa Nordestina', role: 'LOJISTA_GESTOR' },
  { id: 'usr_moto_junior', label: 'Mototáxi 1', sub: 'Júnior Motos', role: 'MOTOTAXI_PARCEIRO' },
  { id: 'usr_moto_tiago', label: 'Mototáxi 2', sub: 'Tiago Express', role: 'MOTOTAXI_PARCEIRO' },
  { id: 'usr_admin_earec', label: 'Gestão', sub: 'Administração', role: 'ADMIN_EAREC' },
];

const ROLE_SHORT_LABEL: Record<UserRole, string> = {
  CLIENTE: 'Cliente',
  LOJISTA_GESTOR: 'Gestor',
  VENDEDOR_BALCAO: 'Balcão',
  MOTOTAXI_PARCEIRO: 'Mototáxi',
  ADMIN_EAREC: 'Gestão',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    activeUser,
    demoSwitcherEnabled,
    setActiveUserId,
    logout,
    cart,
    toasts,
    dismissToast,
    resetDemoData,
  } = useEamoda();
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const cartCount = cart.reduce((acc, i) => acc + i.quantidade, 0);

  const navItems = [
    {
      href: '/',
      label: 'Vitrine',
      icon: HomeSimple,
      match: (p: string) => p === '/' || p.startsWith('/produto') || p.startsWith('/lojas'),
    },
    {
      href: '/sacola',
      label: `Sacola${cartCount > 0 ? ` (${cartCount})` : ''}`,
      mobileLabel: 'Sacola',
      icon: ShoppingBag,
      match: (p: string) => p.startsWith('/sacola') || p.startsWith('/pedido'),
    },
    {
      href: '/lojista',
      label: 'Loja',
      icon: Shop,
      match: (p: string) => p.startsWith('/lojista'),
    },
    {
      href: '/mototaxi',
      label: 'Mototáxi',
      icon: DeliveryTruck,
      match: (p: string) => p.startsWith('/mototaxi'),
    },
    {
      href: '/admin',
      label: 'Gestão',
      icon: Settings,
      match: (p: string) => p.startsWith('/admin'),
    },
  ];

  return (
    <div className="min-h-screen bg-ink pb-20 md:pb-0">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-ink/90 backdrop-blur-md">
        <div className="mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <div className="flex items-baseline gap-3">
            <Link href="/" className="inline-flex items-baseline gap-1.5">
              <span className="font-serif text-[22px] font-normal tracking-tight text-ivory">
                EAMODA
              </span>
              <span className="h-[5px] w-[5px] rounded-full bg-accent" />
            </Link>
            <span className="hidden text-[12px] text-muted sm:inline">
              Goianinha, RN
            </span>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-6 md:flex" aria-label="Navegação principal">
            {navItems.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`border-b py-1 text-[13px] font-medium transition-colors ${
                    active
                      ? 'border-accent text-ivory'
                      : 'border-transparent text-muted hover:text-ivory'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/credenciamento"
              className={`border-b py-1 text-[13px] font-medium transition-colors ${
                pathname.startsWith('/credenciamento')
                  ? 'border-accent text-ivory'
                  : 'border-transparent text-muted hover:text-ivory'
              }`}
            >
              Credenciamento
            </Link>
          </nav>

          {/* Session / Demo Switcher */}
          {demoSwitcherEnabled ? (
            <div className="relative flex items-center">
              <button
                type="button"
                onClick={() => setSwitcherOpen((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1.5 text-[12px] text-muted transition-colors hover:text-ivory"
                aria-expanded={switcherOpen}
              >
                <span>
                  Perfil:{' '}
                  <span className="text-ivory">
                    {activeUser ? ROLE_SHORT_LABEL[activeUser.perfil] : 'Visitante'}
                  </span>
                </span>
                <NavArrowDown width={14} height={14} strokeWidth={1.3} />
              </button>

              {switcherOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setSwitcherOpen(false)}
                  />
                  <div className="absolute top-12 right-0 z-50 w-72 border border-line bg-surface">
                    <div className="border-b border-line px-4 py-2.5 text-[11px] uppercase tracking-[0.16em] text-muted">
                      Sessão de demonstração
                    </div>

                    <div className="divide-y divide-line">
                      {DEMO_USERS.map((u) => {
                        const selected = activeUser?.id === u.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              void setActiveUserId(u.id);
                              setSwitcherOpen(false);
                            }}
                            className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-ink"
                          >
                            <div>
                              <p className="text-[13px] font-medium text-ivory">{u.label}</p>
                              <p className="text-[11px] text-muted">{u.sub}</p>
                            </div>
                            {selected && (
                              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-col border-t border-line">
                      <Link
                        href="/entrar"
                        onClick={() => setSwitcherOpen(false)}
                        className="border-b border-line px-4 py-2.5 text-[12px] text-ivory transition-colors hover:bg-ink"
                      >
                        Entrar com senha
                      </Link>
                      <Link
                        href="/credenciamento"
                        onClick={() => setSwitcherOpen(false)}
                        className="border-b border-line px-4 py-2.5 text-[12px] text-ivory transition-colors hover:bg-ink"
                      >
                        Solicitar credenciamento
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          void resetDemoData();
                          setSwitcherOpen(false);
                        }}
                        className="px-4 py-2.5 text-left text-[12px] text-muted transition-colors hover:text-ivory"
                      >
                        Restaurar dados de demonstração
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-4 text-[12px]">
              {activeUser ? (
                <>
                  <span className="hidden text-muted sm:inline">
                    {activeUser.nome}
                  </span>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="min-h-11 text-muted underline decoration-line underline-offset-4 hover:text-ivory"
                  >
                    Sair
                  </button>
                </>
              ) : (
                <Link
                  href="/entrar"
                  className="min-h-11 inline-flex items-center text-ivory underline decoration-line underline-offset-4 hover:decoration-ivory"
                >
                  Entrar
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-5 py-8 md:px-8">{children}</main>

      {/* Footer */}
      <footer className="mx-auto mt-16 max-w-6xl px-5 md:px-8">
        <div className="flex flex-col justify-between gap-4 border-t border-line py-8 text-[12px] text-muted sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-4">
            <span>EAMODA · Polo comercial de Goianinha, RN</span>
            <Link href="/termos" className="hover:text-ivory">
              Termos
            </Link>
            <Link href="/privacidade" className="hover:text-ivory">
              Privacidade
            </Link>
            <Link href="/entrar" className="hover:text-ivory">
              Entrar
            </Link>
          </div>
          <p>Curadoria audiovisual EAREC</p>
        </div>
      </footer>

      {/* Toasts */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed right-5 bottom-20 left-5 z-50 flex flex-col gap-2 md:left-auto md:bottom-6 md:w-96"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-start justify-between gap-3 border border-line border-l-2 bg-surface p-3.5 ${
                toast.tone === 'error' ? 'border-l-accent' : 'border-l-ivory'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-ivory">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-[12px] text-muted">{toast.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-1 text-muted transition-colors hover:text-ivory"
                aria-label="Fechar aviso"
              >
                <Xmark width={14} height={14} strokeWidth={1.3} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navegação móvel"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-ink/95 backdrop-blur-md md:hidden"
      >
        {navItems.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex min-h-[54px] flex-col items-center justify-center gap-1 border-t text-[10.5px] font-medium transition-colors ${
                active
                  ? 'border-accent text-ivory'
                  : 'border-transparent text-muted'
              }`}
            >
              <Icon width={20} height={20} strokeWidth={1.3} />
              <span className="truncate">{item.mobileLabel ?? item.label}</span>
              {item.href === '/sacola' && cartCount > 0 && (
                <span className="absolute top-1.5 right-3 flex h-4 min-w-4 items-center justify-center rounded-full bg-ivory px-1 text-[10px] font-semibold text-ink tabular-nums">
                  {cartCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
