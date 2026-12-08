'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function MerchantNav() {
  const pathname = usePathname();

  const links = [
    { href: '/lojista', label: 'Balcão', exact: true },
    { href: '/lojista/catalogo', label: 'Peças', exact: false },
    { href: '/lojista/gestao', label: 'Gestão', exact: false },
  ];

  return (
    <div className="no-scrollbar flex items-center gap-6 overflow-x-auto border-b border-line">
      {links.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`min-h-11 shrink-0 border-b pb-2.5 pt-2 text-[13px] font-medium transition-colors ${
              active
                ? 'border-ivory text-ivory'
                : 'border-transparent text-muted hover:text-ivory'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
