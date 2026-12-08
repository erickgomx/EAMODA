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
import { DomainError } from '@/domain/errors/DomainError';
import { getEamodaContainer } from '@/infrastructure/container';
import type { EamodaApplication } from '@/application/use-cases/EamodaApplication';

const CART_STORAGE_KEY = 'eamoda_cart_v1';
const ACTIVE_USER_STORAGE_KEY = 'eamoda_active_user_v1';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface EamodaContextValue {
  state: EamodaDatabase;
  app: EamodaApplication;
  activeUser: User;
  activeStoreId: string | null;
  setActiveUserId: (userId: string) => void;
  cart: CartItem[];
  addToCart: (item: CartItem, replaceIfDifferentStore?: boolean) => { conflictStoreName?: string; ok: boolean };
  updateCartQuantity: (variacaoId: string, quantidade: number) => void;
  clearCart: () => void;
  toasts: ToastMessage[];
  notify: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  runAction: <T>(fn: () => T, successMessage?: string) => T | null;
  resetDemoData: () => void;
}

const EamodaContext = createContext<EamodaContextValue | null>(null);

export function EamodaProvider({ children }: { children: React.ReactNode }) {
  const { repo, app } = useMemo(() => getEamodaContainer(), []);
  const [state, setState] = useState<EamodaDatabase>(() => repo.getState());
  const [activeUserId, setActiveUserIdState] = useState<string>('usr_cliente_marina');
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

  useEffect(() => {
    const unsubscribe = app.subscribe((next) => {
      setState(next);
    });

    repo.hydrateBrowserStorage();
    app.sweepExpiredReservations();

    // Hydrate client-only UI preferences asynchronously after initial SSR-matched mount
    const hydrationTimer = window.setTimeout(() => {
      try {
        const savedUser = window.localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
        if (savedUser) {
          setActiveUserIdState(savedUser);
        }
        const savedCart = window.localStorage.getItem(CART_STORAGE_KEY);
        if (savedCart) {
          const parsed = JSON.parse(savedCart) as CartItem[];
          if (Array.isArray(parsed)) setCart(parsed);
        }
      } catch {
        // Ignore storage access errors
      }
    }, 0);

    const intervalId = window.setInterval(() => {
      app.sweepExpiredReservations();
    }, 15_000);

    return () => {
      unsubscribe();
      window.clearTimeout(hydrationTimer);
      window.clearInterval(intervalId);
    };
  }, [repo, app]);

  const setActiveUserId = useCallback((userId: string) => {
    setActiveUserIdState(userId);
    try {
      window.localStorage.setItem(ACTIVE_USER_STORAGE_KEY, userId);
    } catch {
      // Ignore
    }
  }, []);

  const persistCart = useCallback((nextCart: CartItem[]) => {
    setCart(nextCart);
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(nextCart));
    } catch {
      // Ignore
    }
  }, []);

  const activeUser = useMemo(() => {
    return (
      state.users.find((u) => u.id === activeUserId) ??
      state.users[0]!
    );
  }, [state.users, activeUserId]);

  const activeStoreId = useMemo(() => {
    const member = state.storeMembers.find(
      (m) => m.usuarioId === activeUser.id && m.ativo
    );
    return member?.lojaId ?? null;
  }, [state.storeMembers, activeUser.id]);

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

  const runAction = useCallback(
    <T,>(fn: () => T, successMessage?: string): T | null => {
      try {
        const result = fn();
        if (successMessage) {
          notify({ tone: 'success', title: successMessage });
        }
        return result;
      } catch (err) {
        if (err instanceof DomainError) {
          notify({
            tone: 'error',
            title:
              err.code === 'RACE_CONFLICT'
                ? 'Conflito de concorrência'
                : err.code === 'FORBIDDEN'
                  ? 'Acesso bloqueado (RBAC)'
                  : 'Não foi possível concluir',
            description: err.message,
          });
        } else {
          notify({
            tone: 'error',
            title: 'Erro inesperado',
            description: err instanceof Error ? err.message : 'Tente novamente.',
          });
        }
        return null;
      }
    },
    [notify]
  );

  const resetDemoData = useCallback(() => {
    app.resetSeed();
    persistCart([]);
    notify({
      tone: 'info',
      title: 'Base Goianinha restaurada',
      description: 'Dados iniciais de estoque, pedidos e corridas recarregados.',
    });
  }, [app, persistCart, notify]);

  const value: EamodaContextValue = {
    state,
    app,
    activeUser,
    activeStoreId,
    setActiveUserId,
    cart,
    addToCart,
    updateCartQuantity,
    clearCart,
    toasts,
    notify,
    dismissToast,
    runAction,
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
