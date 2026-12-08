import type { Mototaxi, StoreMember, User, UserRole } from '../entities/types';
import { DomainError } from '../errors/DomainError';

export type Permission =
  | 'BROWSE_CATALOG'
  | 'CREATE_ORDER'
  | 'ADJUST_STOCK'
  | 'MANAGE_RESERVATION'
  | 'MANAGE_STORE_ORDERS'
  | 'DISPATCH_MOTOTAXI'
  | 'MANAGE_STORE_CATALOG'
  | 'VIEW_STORE_FINANCE'
  | 'MANAGE_STORE_PLAN'
  | 'MANAGE_STORE_TEAM'
  | 'EDIT_STORE_PROFILE'
  | 'TOGGLE_COURIER_STATUS'
  | 'ACCEPT_DELIVERY_RIDE'
  | 'UPDATE_DELIVERY_ROUTE'
  | 'APPROVE_ONBOARDING'
  | 'CURATE_MEDIA'
  | 'MANAGE_PLANS_AND_CONFIG';

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  CLIENTE: ['BROWSE_CATALOG', 'CREATE_ORDER'],
  VENDEDOR_BALCAO: [
    'BROWSE_CATALOG',
    'ADJUST_STOCK',
    'MANAGE_RESERVATION',
    'MANAGE_STORE_ORDERS',
    'DISPATCH_MOTOTAXI',
  ],
  LOJISTA_GESTOR: [
    'BROWSE_CATALOG',
    'ADJUST_STOCK',
    'MANAGE_RESERVATION',
    'MANAGE_STORE_ORDERS',
    'DISPATCH_MOTOTAXI',
    'MANAGE_STORE_CATALOG',
    'VIEW_STORE_FINANCE',
    'MANAGE_STORE_PLAN',
    'MANAGE_STORE_TEAM',
    'EDIT_STORE_PROFILE',
  ],
  MOTOTAXI_PARCEIRO: [
    'BROWSE_CATALOG',
    'TOGGLE_COURIER_STATUS',
    'ACCEPT_DELIVERY_RIDE',
    'UPDATE_DELIVERY_ROUTE',
  ],
  ADMIN_EAREC: [
    'BROWSE_CATALOG',
    'APPROVE_ONBOARDING',
    'CURATE_MEDIA',
    'MANAGE_PLANS_AND_CONFIG',
    'MANAGE_STORE_CATALOG',
  ],
};

export function hasPermission(user: User, permission: Permission): boolean {
  if (user.statusConta !== 'ATIVO') {
    return false;
  }
  return ROLE_PERMISSIONS[user.perfil].includes(permission);
}

export function assertPermission(user: User, permission: Permission): void {
  if (!hasPermission(user, permission)) {
    throw new DomainError(
      'FORBIDDEN',
      `Perfil ${user.perfil} não possui permissão para ${permission}.`,
      { userId: user.id, role: user.perfil, permission }
    );
  }
}

export function assertStoreAccess(
  user: User,
  members: readonly StoreMember[],
  lojaId: string,
  options: { requireManager?: boolean } = {}
): void {
  if (user.statusConta !== 'ATIVO') {
    throw new DomainError('FORBIDDEN', 'Conta de usuário inativa ou suspensa.');
  }
  if (user.perfil === 'ADMIN_EAREC') {
    return;
  }
  if (user.perfil !== 'LOJISTA_GESTOR' && user.perfil !== 'VENDEDOR_BALCAO') {
    throw new DomainError(
      'FORBIDDEN',
      'Acesso restrito à equipe credenciada da loja.'
    );
  }
  const membership = members.find(
    (m) => m.lojaId === lojaId && m.usuarioId === user.id && m.ativo
  );
  if (!membership) {
    throw new DomainError(
      'FORBIDDEN',
      'Você não possui vínculo ativo com esta loja.'
    );
  }
  if (options.requireManager && (user.perfil !== 'LOJISTA_GESTOR' || membership.papel !== 'GESTOR')) {
    throw new DomainError(
      'FORBIDDEN',
      'Esta operação é exclusiva do Lojista Gestor.'
    );
  }
}

export function assertCourierAccess(user: User, mototaxi: Mototaxi): void {
  if (user.statusConta !== 'ATIVO' || user.perfil !== 'MOTOTAXI_PARCEIRO') {
    throw new DomainError('FORBIDDEN', 'Acesso restrito a mototáxi parceiro.');
  }
  if (mototaxi.usuarioId !== user.id) {
    throw new DomainError('FORBIDDEN', 'Operação permitida apenas no próprio cadastro de mototáxi.');
  }
  if (mototaxi.statusAprovacao !== 'APROVADO') {
    throw new DomainError(
      'COURIER_NOT_APPROVED',
      'Seu cadastro de mototáxi ainda aguarda aprovação da EAREC.'
    );
  }
}
