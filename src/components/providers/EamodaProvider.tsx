'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { CartItem, EamodaDatabase, User } from '@/domain/entities/types';
import { createGoianinhaSeed } from '@/infrastructure/seed/goianinhaSeed';
import { projectStateForUser } from '@/application/policies/stateProjection';

const CART_STORAGE_KEY = 'eamoda_cart_v1';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface EamodaContextValue {
  state: EamodaDatabase;
  activeUser: User | null;
  activeStoreId: string | null;
  demoSwitcherEnabled: boolean;
  storageMode: 'neon' | 'memory';
  setActiveUserId: (userId: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshState: () => Promise<void>;
  dispatchAction: <T = unknown>(
    action: string,
    payload?: unknown,
    successMessage?: string,
    idempotencyKey?: string
  ) => Promise<T | null>;
  uploadMedia: (file: File) => Promise<{ tipo: 'FOTO' | 'VIDEO'; url: string } | null>;
  cart: CartItem[];
  addToCart: (
    item: CartItem,
    replaceIfDifferentStore?: boolean
  ) => { conflictStoreName?: string; ok: boolean };
  updateCartQuantity: (variacaoId: string, quantidade: number) => void;
  clearCart: () => void;
  toasts: ToastMessage[];
  notify: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  resetDemoData: () => Promise<void>;
}

const EamodaContext = createContext<EamodaContextValue | null>(null);

const INITIAL_SSR_SEED = createGoianinhaSeed();
const INITIAL_SSR_PUBLIC_STATE = projectStateForUser(INITIAL_SSR_SEED, null);

export function EamodaProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<EamodaDatabase>(INITIAL_SSR_PUBLIC_STATE);
  const [activeUser, setActiveUser] = useState<User | null>(null);
  const [demoSwitcherEnabled, setDemoSwitcherEnabled] = useState<boolean>(
    process.env.NEXT_PUBLIC_ALLOW_DEMO_SWITCHER !== 'false'
  );
  const [storageMode, setStorageMode] = useState<'neon' | 'memory'>('memory');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast]
  );

  const refreshState = useCallback(async () => {
    try {
      const res = await fetch('/api/eamoda/state', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        state: EamodaDatabase;
        user: User | null;
        storageMode: 'neon' | 'memory';
        demoSwitcherEnabled: boolean;
      };
      setState(json.state);
      setActiveUser(json.user);
      setStorageMode(json.storageMode);
      setDemoSwitcherEnabled(json.demoSwitcherEnabled);
    } catch {
      // Ignore transient network polling failure on 4G
    }
  }, []);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void refreshState();
      try {
        const savedCart = window.localStorage.getItem(CART_STORAGE_KEY);
        if (savedCart) {
          const parsed = JSON.parse(savedCart) as CartItem[];
          if (Array.isArray(parsed)) setCart(parsed);
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);

    const intervalId = window.setInterval(() => {
      void refreshState();
    }, 15_000);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [refreshState]);

  const setActiveUserId = useCallback(
    async (userId: string) => {
      try {
        const res = await fetch('/api/auth/demo-switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId }),
        });
        if (!res.ok) {
          const json = (await res.json()) as { error?: string };
          notify({
            tone: 'error',
            title: 'Alternância indisponível',
            description: json.error ?? 'Faça login normalmente.',
          });
          return;
        }
        await refreshState();
      } catch {
        notify({
          tone: 'error',
          title: 'Erro de conexão',
          description: 'Não foi possível alternar o perfil.',
        });
      }
    },
    [notify, refreshState]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      await refreshState();
      notify({ tone: 'info', title: 'Sessão encerrada' });
    } catch {
      // Ignore
    }
  }, [notify, refreshState]);

  const dispatchAction = useCallback(
    async <T = unknown,>(
      action: string,
      payload?: unknown,
      successMessage?: string,
      idempotencyKey?: string
    ): Promise<T | null> => {
      try {
        const res = await fetch('/api/eamoda/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, payload, idempotencyKey }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          result?: T;
          state?: EamodaDatabase;
          error?: string;
          code?: string;
        };

        if (!res.ok || !json.ok) {
          notify({
            tone: 'error',
            title:
              json.code === 'RACE_CONFLICT'
                ? 'Conflito de concorrência'
                : json.code === 'FORBIDDEN'
                  ? 'Acesso bloqueado (RBAC)'
                  : 'Não foi possível concluir',
            description: json.error ?? 'Verifique os dados e tente novamente.',
          });
          await refreshState();
          return null;
        }

        if (json.state) {
          setState(json.state);
        }
        if (successMessage) {
          notify({ tone: 'success', title: successMessage });
        }
        return (json.result as T) ?? null;
      } catch {
        notify({
          tone: 'error',
          title: 'Erro de rede',
          description: 'Verifique sua conexão móvel e tente novamente.',
        });
        return null;
      }
    },
    [notify, refreshState]
  );

  const uploadMedia = useCallback(
    async (file: File): Promise<{ tipo: 'FOTO' | 'VIDEO'; url: string } | null> => {
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch('/api/upload', {
          method: 'POST',
          body: form,
        });
        const json = (await res.json()) as {
          ok?: boolean;
          tipo?: 'FOTO' | 'VIDEO';
          url?: string;
          error?: string;
        };
        if (!res.ok || !json.ok || !json.url || !json.tipo) {
          notify({
            tone: 'error',
            title: 'Falha no upload',
            description: json.error ?? 'Arquivo rejeitado pelo servidor.',
          });
          return null;
        }
        return { tipo: json.tipo, url: json.url };
      } catch {
        notify({
          tone: 'error',
          title: 'Erro de conexão no upload',
        });
        return null;
      }
    },
    [notify]
  );

  const persistCart = useCallback((nextCart: CartItem[]) => {
    setCart(nextCart);
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(nextCart));
    } catch {
      // Ignore
    }
  }, []);

  const activeStoreId = useMemo(() => {
    if (!activeUser) return null;
    const member = state.storeMembers.find(
      (m) => m.usuarioId === activeUser.id && m.ativo
    );
    return member?.lojaId ?? null;
  }, [state.storeMembers, activeUser]);

  const addToCart = useCallback(
    (item: CartItem, replaceIfDifferentStore = false) => {
      const currentStoreId = cart[0]?.lojaId;
      if (currentStoreId && currentStoreId !== item.lojaId && !replaceIfDifferentStore) {
        const currentStore = state.stores.find((s) => s.id === currentStoreId);
        return {
          ok: false,
          conflictStoreName: currentStore?.nomeFantasia ?? 'outra loja',
        };
      }

      const baseCart = replaceIfDifferentStore ? [] : cart;
      const existingIndex = baseCart.findIndex(
        (c) => c.variacaoId === item.variacaoId
      );

      const variant = state.variants.find((v) => v.id === item.variacaoId);
      const maxAvailable = variant?.estoqueDisponivel ?? 0;

      if (existingIndex >= 0) {
        const existing = baseCart[existingIndex]!;
        const nextQty = Math.min(maxAvailable, existing.quantidade + item.quantidade);
        const updated = baseCart.map((c, idx) =>
          idx === existingIndex ? { ...c, quantidade: nextQty } : c
        );
        persistCart(updated);
      } else {
        const nextQty = Math.min(maxAvailable, item.quantidade);
        if (nextQty <= 0) {
          notify({
            tone: 'error',
            title: 'Variação esgotada',
            description: 'Não há unidades disponíveis no momento.',
          });
          return { ok: false };
        }
        persistCart([...baseCart, { ...item, quantidade: nextQty }]);
      }

      notify({
        tone: 'success',
        title: 'Peça adicionada à sacola',
      });
      return { ok: true };
    },
    [cart, state.stores, state.variants, persistCart, notify]
  );

  const updateCartQuantity = useCallback(
    (variacaoId: string, quantidade: number) => {
      if (quantidade <= 0) {
        persistCart(cart.filter((c) => c.variacaoId !== variacaoId));
        return;
      }
      const variant = state.variants.find((v) => v.id === variacaoId);
      const capped = variant
        ? Math.min(quantidade, variant.estoqueDisponivel)
        : quantidade;

      if (capped <= 0) {
        persistCart(cart.filter((c) => c.variacaoId !== variacaoId));
        return;
      }
      persistCart(
        cart.map((c) =>
          c.variacaoId === variacaoId ? { ...c, quantidade: capped } : c
        )
      );
    },
    [cart, state.variants, persistCart]
  );

  const clearCart = useCallback(() => {
    persistCart([]);
  }, [persistCart]);

  const resetDemoData = useCallback(async () => {
    await dispatchAction(
      'resetSeed',
      {},
      'Base de Goianinha restaurada no servidor.'
    );
    persistCart([]);
  }, [dispatchAction, persistCart]);

  const value: EamodaContextValue = {
    state,
    activeUser,
    activeStoreId,
    demoSwitcherEnabled,
    storageMode,
    setActiveUserId,
    logout,
    refreshState,
    dispatchAction,
    uploadMedia,
    cart,
    addToCart,
    updateCartQuantity,
    clearCart,
    toasts,
    notify,
    dismissToast,
    resetDemoData,
  };

  return <EamodaContext.Provider value={value}>{children}</EamodaContext.Provider>;
}

export function useEamoda(): EamodaContextValue {
  const ctx = useContext(EamodaContext);
  if (!ctx) {
    throw new Error('useEamoda deve ser usado dentro de EamodaProvider.');
  }
  return ctx;
}
