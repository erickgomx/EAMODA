'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useEamoda } from '@/components/providers/EamodaProvider';
import { Button, Input, Kicker, Label } from '@/components/ui/primitives';

export default function EntrarPage() {
  const router = useRouter();
  const { demoSwitcherEnabled, refreshState, notify } = useEamoda();
  const [whatsapp, setWhatsapp] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsapp, password }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        user?: { perfil: string; nome: string };
      };

      if (!res.ok || !json.user) {
        notify({
          tone: 'error',
          title: 'Falha no acesso',
          description: json.error ?? 'Verifique WhatsApp e senha.',
        });
        return;
      }

      await refreshState();
      notify({
        tone: 'success',
        title: `Bem-vindo, ${json.user.nome}`,
      });

      const params = new URLSearchParams(window.location.search);
      const next = params.get('next');
      if (next && next.startsWith('/')) {
        router.push(next);
      } else if (json.user.perfil === 'ADMIN_EAREC') {
        router.push('/admin');
      } else if (
        json.user.perfil === 'LOJISTA_GESTOR' ||
        json.user.perfil === 'VENDEDOR_BALCAO'
      ) {
        router.push('/lojista');
      } else if (json.user.perfil === 'MOTOTAXI_PARCEIRO') {
        router.push('/mototaxi');
      } else {
        router.push('/');
      }
    } catch {
      notify({
        tone: 'error',
        title: 'Erro de conexão',
        description: 'Não foi possível validar seu acesso.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-8">
      <div className="space-y-2 border-b border-line pb-5">
        <Kicker>Acesso autenticado</Kicker>
        <h1 className="font-serif text-3xl font-normal text-ivory">Entrar</h1>
        <p className="text-sm text-muted">
          Acesse com o WhatsApp cadastrado na plataforma.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5 border border-line bg-surface p-6">
        <div>
          <Label>WhatsApp (com DDD)</Label>
          <Input
            type="tel"
            required
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="84999112233"
          />
        </div>

        <div>
          <Label>Senha</Label>
          <Input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={submitting}
        >
          {submitting ? 'Verificando...' : 'Entrar'}
        </Button>
      </form>

      {demoSwitcherEnabled && (
        <div className="space-y-2 border border-line p-4 text-[12px] text-muted">
          <p className="font-medium text-ivory">Contas de demonstração</p>
          <p>Senha padrão (configurável em DEMO_DEFAULT_PASSWORD): <span className="text-ivory">Eamoda@2026</span></p>
          <ul className="space-y-1 pt-1 tabular-nums">
            <li>Cliente: 84998123456</li>
            <li>Lojista Gestor (Sol &amp; Linho): 84999112233</li>
            <li>Vendedor Balcão (Sol &amp; Linho): 84999223344</li>
            <li>Mototáxi (Júnior): 84998556677</li>
            <li>Gestão / Curadoria: 84999000111</li>
          </ul>
        </div>
      )}
    </div>
  );
}
